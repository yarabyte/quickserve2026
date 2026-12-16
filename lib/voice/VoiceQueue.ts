/**
 * Priority speech queue for turn-by-turn guidance.
 *
 * Pure TypeScript, engine-agnostic, no React / Expo imports. Time is injected
 * (`QueueClock`) so every rule is unit-testable.
 *
 * Rules
 *  - Order: critical > high > normal > low, FIFO inside one priority.
 *  - TTL: an utterance whose age (now - enqueue time) exceeds `ttlMs` when its
 *    turn comes is dropped, never spoken.
 *  - Dedupe: the same `dedupeKey` is not accepted again while a copy is pending or
 *    speaking, nor within `dedupeCooldownMs` of the moment the last copy started.
 *    A pending copy is replaced when the new one has a strictly higher priority.
 *  - A new `critical` interrupts whatever is being spoken (the interrupted
 *    utterance is discarded, not resumed: it is outdated by definition).
 *    `high`, `normal` and `low` never interrupt.
 *  - Bounded: when `maxQueueLength` pending items exist, the lowest-priority
 *    (then oldest) item is evicted, unless the newcomer is itself the least
 *    important, in which case the newcomer is refused.
 *  - Sequential playback driven by the engine promise. If the primary engine is
 *    unavailable or throws, the same utterance is retried on the fallback engine
 *    and the failure is reported through `onEngineError` (no logging here).
 *  - The queue never wedges: engine errors, a hung `speak()` (watchdog,
 *    `maxSpeakMs`), a hung `stop()` (`stopTimeoutMs`) and throwing callbacks are all
 *    contained.
 */
import {
  EngineUnavailableError,
  EngineUnsupportedError,
  PRIORITY_RANK,
  type SpeechEngine,
  type Utterance,
} from "./types";

export interface QueueClock {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export const systemClock: QueueClock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (handle) =>
    clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export type DropReason =
  | "empty"
  | "duplicate"
  | "stale"
  | "evicted"
  | "queue-full"
  | "replaced"
  | "cancelled"
  | "cleared";

export type DoneStatus = "spoken" | "interrupted" | "failed";

export interface UtteranceDoneEvent {
  utterance: Utterance;
  status: DoneStatus;
  /** Engine that was running when the utterance ended (null if none ever ran). */
  engineId: string | null;
  usedFallback: boolean;
  error?: unknown;
}

export type EngineErrorPhase = "unavailable" | "speak" | "timeout" | "stop";

export interface EngineErrorEvent {
  engineId: string;
  utterance: Utterance;
  error: unknown;
  phase: EngineErrorPhase;
  /** True when the queue is about to retry this utterance on the fallback engine. */
  willFallback: boolean;
  /**
   * True for normal "I can't do this one" situations (EngineUnsupportedError,
   * EngineUnavailableError). False for genuine failures worth logging.
   */
  expected: boolean;
}

export class SpeakTimeoutError extends Error {
  readonly engineId: string;
  constructor(engineId: string, ms: number) {
    super(`Speech engine "${engineId}" did not finish within ${ms} ms`);
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = "SpeakTimeoutError";
    this.engineId = engineId;
  }
}

export type EnqueueResult =
  | { accepted: true }
  | { accepted: false; reason: DropReason };

export interface VoiceQueueOptions {
  primary: SpeechEngine;
  fallback?: SpeechEngine | null;
  clock?: QueueClock;
  /** Default 8000. */
  dedupeCooldownMs?: number;
  /** Max pending (not counting the one being spoken). Default 8. */
  maxQueueLength?: number;
  /** Watchdog for one engine attempt. Default 20000. */
  maxSpeakMs?: number;
  /** Max time to wait for `engine.stop()` while interrupting. Default 1500. */
  stopTimeoutMs?: number;
  /** After an engine reports "unavailable", skip it for this long. Default 30000. */
  unavailableRecheckMs?: number;
  /** Called every time an utterance finishes (spoken, interrupted or failed). */
  onDone?: (event: UtteranceDoneEvent) => void;
  /** Called when an utterance is discarded without being spoken. */
  onDrop?: (utterance: Utterance, reason: DropReason) => void;
  onEngineError?: (event: EngineErrorEvent) => void;
}

interface Item {
  utt: Utterance;
  enqueuedAt: number;
  seq: number;
}

interface Active {
  item: Item;
  token: number;
  engine: SpeechEngine | null;
  usedFallback: boolean;
  watchdog: unknown | null;
}

function safeCall<A extends unknown[]>(
  fn: ((...args: A) => void) | undefined,
  ...args: A
): void {
  if (!fn) return;
  try {
    fn(...args);
  } catch {
    // Observer callbacks must never be able to wedge the queue.
  }
}

export class VoiceQueue {
  private readonly primary: SpeechEngine;
  private readonly fallback: SpeechEngine | null;
  private readonly clock: QueueClock;
  private readonly dedupeCooldownMs: number;
  private readonly maxQueueLength: number;
  private readonly maxSpeakMs: number;
  private readonly stopTimeoutMs: number;
  private readonly unavailableRecheckMs: number;
  private readonly opts: VoiceQueueOptions;

  private pending: Item[] = [];
  private active: Active | null = null;
  private stopping = false;
  private token = 0;
  private seq = 0;
  private readonly lastStartedAt = new Map<string, number>();
  private readonly unavailableUntil = new Map<SpeechEngine, number>();

  constructor(options: VoiceQueueOptions) {
    this.opts = options;
    this.primary = options.primary;
    this.fallback =
      options.fallback && options.fallback !== options.primary
        ? options.fallback
        : null;
    this.clock = options.clock ?? systemClock;
    this.dedupeCooldownMs = options.dedupeCooldownMs ?? 8000;
    this.maxQueueLength = Math.max(1, options.maxQueueLength ?? 8);
    this.maxSpeakMs = options.maxSpeakMs ?? 20000;
    this.stopTimeoutMs = options.stopTimeoutMs ?? 1500;
    this.unavailableRecheckMs = options.unavailableRecheckMs ?? 30000;
  }

  // ------------------------------------------------------------------ public

  get isSpeaking(): boolean {
    return this.active !== null;
  }

  get pendingCount(): number {
    return this.pending.length;
  }

  /** Keys of pending utterances in the order they would be spoken. */
  pendingKeys(): string[] {
    return [...this.pending].sort(compareItems).map((i) => i.utt.key);
  }

  /** Key of the utterance currently being spoken, if any. */
  currentKey(): string | null {
    return this.active?.item.utt.key ?? null;
  }

  enqueue(utt: Utterance): EnqueueResult {
    const now = this.clock.now();

    if (!utt.text || !utt.text.trim()) {
      return this.refuse(utt, "empty");
    }

    const dedupeKey = utt.dedupeKey;
    if (dedupeKey) {
      const last = this.lastStartedAt.get(dedupeKey);
      if (last !== undefined && now - last < this.dedupeCooldownMs) {
        return this.refuse(utt, "duplicate");
      }
      if (this.active?.item.utt.dedupeKey === dedupeKey) {
        return this.refuse(utt, "duplicate");
      }
      const twinIdx = this.pending.findIndex(
        (i) => i.utt.dedupeKey === dedupeKey
      );
      if (twinIdx >= 0) {
        const twin = this.pending[twinIdx];
        if (PRIORITY_RANK[utt.priority] < PRIORITY_RANK[twin.utt.priority]) {
          this.pending.splice(twinIdx, 1);
          safeCall(this.opts.onDrop, twin.utt, "replaced");
        } else {
          return this.refuse(utt, "duplicate");
        }
      }
    }

    if (this.pending.length >= this.maxQueueLength) {
      const victimIdx = this.findEvictionVictim();
      const victim = this.pending[victimIdx];
      if (PRIORITY_RANK[victim.utt.priority] < PRIORITY_RANK[utt.priority]) {
        // Everything queued is more important than the newcomer.
        return this.refuse(utt, "queue-full");
      }
      this.pending.splice(victimIdx, 1);
      safeCall(this.opts.onDrop, victim.utt, "evicted");
    }

    this.pending.push({ utt, enqueuedAt: now, seq: this.seq++ });

    if (utt.priority === "critical" && this.active) {
      void this.interruptActive();
    }
    this.pump();
    return { accepted: true };
  }

  /** Drops every pending utterance and stops the current one. */
  clear(options: { resetDedupe?: boolean } = {}): void {
    const dropped = this.pending;
    this.pending = [];
    for (const item of dropped) safeCall(this.opts.onDrop, item.utt, "cleared");
    if (options.resetDedupe) this.lastStartedAt.clear();
    if (this.active) void this.interruptActive();
  }

  /**
   * Cancels pending utterances whose key starts with `prefix`, and stops the
   * current one if it matches too. Returns how many utterances were cancelled.
   */
  cancelByKeyPrefix(prefix: string): number {
    let count = 0;
    const kept: Item[] = [];
    for (const item of this.pending) {
      if (item.utt.key.startsWith(prefix)) {
        count++;
        safeCall(this.opts.onDrop, item.utt, "cancelled");
      } else {
        kept.push(item);
      }
    }
    this.pending = kept;
    if (this.active && this.active.item.utt.key.startsWith(prefix)) {
      count++;
      void this.interruptActive();
    }
    return count;
  }

  // ---------------------------------------------------------------- internal

  private refuse(utt: Utterance, reason: DropReason): EnqueueResult {
    safeCall(this.opts.onDrop, utt, reason);
    return { accepted: false, reason };
  }

  /** Index of the pending item to evict: lowest priority, then oldest. */
  private findEvictionVictim(): number {
    let idx = 0;
    for (let i = 1; i < this.pending.length; i++) {
      const a = this.pending[i];
      const b = this.pending[idx];
      const ra = PRIORITY_RANK[a.utt.priority];
      const rb = PRIORITY_RANK[b.utt.priority];
      if (ra > rb || (ra === rb && a.seq < b.seq)) idx = i;
    }
    return idx;
  }

  private dropStale(): void {
    const now = this.clock.now();
    const kept: Item[] = [];
    for (const item of this.pending) {
      if (now - item.enqueuedAt > item.utt.ttlMs) {
        safeCall(this.opts.onDrop, item.utt, "stale");
      } else {
        kept.push(item);
      }
    }
    this.pending = kept;
  }

  private takeBest(): Item | null {
    if (this.pending.length === 0) return null;
    let best = 0;
    for (let i = 1; i < this.pending.length; i++) {
      if (compareItems(this.pending[i], this.pending[best]) < 0) best = i;
    }
    return this.pending.splice(best, 1)[0];
  }

  private pump(): void {
    if (this.active || this.stopping) return;
    this.dropStale();
    const next = this.takeBest();
    if (!next) return;
    void this.run(next);
  }

  private async run(item: Item): Promise<void> {
    const active: Active = {
      item,
      token: ++this.token,
      engine: null,
      usedFallback: false,
      watchdog: null,
    };
    this.active = active;

    const dedupeKey = item.utt.dedupeKey;
    if (dedupeKey) {
      const now = this.clock.now();
      this.lastStartedAt.set(dedupeKey, now);
      this.pruneCooldowns(now);
    }

    let status: DoneStatus = "spoken";
    let error: unknown;
    try {
      await this.speakWithFallback(active);
    } catch (e) {
      status = "failed";
      error = e;
    }

    // Interrupted or cleared in the meantime: that path already finalised.
    if (this.active !== active) return;
    this.clearWatchdog(active);
    this.active = null;
    safeCall(this.opts.onDone, {
      utterance: item.utt,
      status,
      engineId: active.engine?.id ?? null,
      usedFallback: active.usedFallback,
      error,
    });
    this.pump();
  }

  private pruneCooldowns(now: number): void {
    for (const [key, at] of this.lastStartedAt) {
      if (now - at >= this.dedupeCooldownMs) this.lastStartedAt.delete(key);
    }
  }

  private isCurrent(active: Active): boolean {
    return this.active === active;
  }

  private async speakWithFallback(active: Active): Promise<void> {
    const utt = active.item.utt;
    const engines: SpeechEngine[] = this.fallback
      ? [this.primary, this.fallback]
      : [this.primary];
    let lastError: unknown = new EngineUnavailableError("none", "no engine");

    for (let i = 0; i < engines.length; i++) {
      const engine = engines[i];
      const hasNext = i < engines.length - 1;
      if (!this.isCurrent(active)) return;
      active.engine = engine;
      active.usedFallback = i > 0;

      const skipUntil = this.unavailableUntil.get(engine);
      if (skipUntil !== undefined && this.clock.now() < skipUntil) {
        lastError = new EngineUnavailableError(engine.id, "skipped (recently unavailable)");
        continue;
      }

      let available = false;
      try {
        available = await engine.isAvailable();
      } catch (error) {
        if (!this.isCurrent(active)) return;
        lastError = error;
        this.reportEngineError(engine, utt, error, "unavailable", hasNext);
        continue;
      }
      if (!this.isCurrent(active)) return;
      if (!available) {
        const error = new EngineUnavailableError(engine.id, "isAvailable() returned false");
        lastError = error;
        this.unavailableUntil.set(engine, this.clock.now() + this.unavailableRecheckMs);
        this.reportEngineError(engine, utt, error, "unavailable", hasNext);
        continue;
      }
      this.unavailableUntil.delete(engine);

      try {
        await this.speakWithWatchdog(active, engine);
        return;
      } catch (error) {
        if (!this.isCurrent(active)) return; // interrupted: errors are noise
        lastError = error;
        const timedOut = error instanceof SpeakTimeoutError;
        // After a timeout the engine may already have produced sound: do not
        // repeat the utterance on another engine.
        this.reportEngineError(
          engine,
          utt,
          error,
          timedOut ? "timeout" : "speak",
          hasNext && !timedOut
        );
        if (timedOut) throw error;
      }
    }
    throw lastError;
  }

  private speakWithWatchdog(active: Active, engine: SpeechEngine): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const settle = (error?: unknown, failed = false) => {
        if (settled) return;
        settled = true;
        this.clearWatchdog(active);
        if (failed) reject(error);
        else resolve();
      };
      active.watchdog = this.clock.setTimeout(() => {
        if (settled) return;
        void this.safeStop(engine, active.item.utt);
        settle(new SpeakTimeoutError(engine.id, this.maxSpeakMs), true);
      }, this.maxSpeakMs);

      // `new Promise(res => res(engine.speak()))` also catches synchronous throws.
      new Promise<void>((res) => res(engine.speak(active.item.utt))).then(
        () => settle(),
        (error) => settle(error, true)
      );
    });
  }

  private clearWatchdog(active: Active): void {
    if (active.watchdog !== null) {
      this.clock.clearTimeout(active.watchdog);
      active.watchdog = null;
    }
  }

  /** Stops the current utterance; the queue resumes once the engine confirmed. */
  private async interruptActive(): Promise<void> {
    const active = this.active;
    if (!active) return;
    this.active = null;
    this.clearWatchdog(active);
    this.stopping = true;
    safeCall(this.opts.onDone, {
      utterance: active.item.utt,
      status: "interrupted",
      engineId: active.engine?.id ?? null,
      usedFallback: active.usedFallback,
    });
    try {
      if (active.engine) await this.safeStop(active.engine, active.item.utt);
    } finally {
      this.stopping = false;
      this.pump();
    }
  }

  /** Never rejects and never takes longer than `stopTimeoutMs`. */
  private safeStop(engine: SpeechEngine, utt: Utterance): Promise<void> {
    return new Promise<void>((resolve) => {
      let done = false;
      let timer: unknown = null;
      const finish = () => {
        if (done) return;
        done = true;
        if (timer !== null) this.clock.clearTimeout(timer);
        resolve();
      };
      timer = this.clock.setTimeout(() => {
        this.reportEngineError(
          engine,
          utt,
          new Error(`stop() did not complete within ${this.stopTimeoutMs} ms`),
          "stop",
          false
        );
        finish();
      }, this.stopTimeoutMs);
      new Promise<void>((res) => res(engine.stop())).then(finish, (error) => {
        this.reportEngineError(engine, utt, error, "stop", false);
        finish();
      });
    });
  }

  private reportEngineError(
    engine: SpeechEngine,
    utt: Utterance,
    error: unknown,
    phase: EngineErrorPhase,
    willFallback: boolean
  ): void {
    safeCall(this.opts.onEngineError, {
      engineId: engine.id,
      utterance: utt,
      error,
      phase,
      willFallback,
      expected:
        error instanceof EngineUnsupportedError ||
        error instanceof EngineUnavailableError,
    });
  }
}

function compareItems(a: Item, b: Item): number {
  return (
    PRIORITY_RANK[a.utt.priority] - PRIORITY_RANK[b.utt.priority] ||
    a.seq - b.seq
  );
}
