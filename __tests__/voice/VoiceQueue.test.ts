import {
  VoiceQueue,
  type DropReason,
  type EngineErrorEvent,
  type QueueClock,
  type UtteranceDoneEvent,
} from "@/lib/voice/VoiceQueue";
import {
  EngineUnsupportedError,
  type SpeechEngine,
  type Utterance,
  type UtterancePriority,
} from "@/lib/voice/types";

class FakeClock implements QueueClock {
  t = 1_000_000;
  private nextId = 1;
  private timers: { id: number; at: number; fn: () => void }[] = [];
  now() {
    return this.t;
  }
  setTimeout(fn: () => void, ms: number) {
    const id = this.nextId++;
    this.timers.push({ id, at: this.t + ms, fn });
    return id;
  }
  clearTimeout(handle: unknown) {
    this.timers = this.timers.filter((x) => x.id !== handle);
  }
  /** Advances time and fires due timers in order. */
  advance(ms: number) {
    const target = this.t + ms;
    for (;;) {
      const due = this.timers
        .filter((x) => x.at <= target)
        .sort((a, b) => a.at - b.at || a.id - b.id)[0];
      if (!due) break;
      this.timers = this.timers.filter((x) => x.id !== due.id);
      this.t = Math.max(this.t, due.at);
      due.fn();
    }
    this.t = target;
  }
}

async function flush() {
  for (let i = 0; i < 40; i++) await Promise.resolve();
}

interface Pending {
  utt: Utterance;
  resolve: () => void;
  reject: (e: unknown) => void;
}

class FakeEngine implements SpeechEngine {
  available = true;
  availabilityThrows = false;
  /** When set, speak() rejects (or throws synchronously when syncThrow) with it. */
  failWith: unknown = null;
  syncThrow = false;
  /** speak() finishes by itself, immediately. */
  autoFinish = false;
  /** stop() never resolves. */
  stopHangs = false;
  /** stop() makes the pending speak() reject instead of resolving. */
  stopRejectsSpeak = false;

  started: string[] = [];
  concurrent = 0;
  maxConcurrent = 0;
  stops = 0;
  pending: Pending[] = [];

  constructor(readonly id: string) {}

  async isAvailable() {
    if (this.availabilityThrows) throw new Error("availability boom");
    return this.available;
  }

  speak(utt: Utterance): Promise<void> {
    this.started.push(utt.key);
    if (this.syncThrow && this.failWith) throw this.failWith;
    if (this.failWith) return Promise.reject(this.failWith);
    if (this.autoFinish) return Promise.resolve();
    this.concurrent++;
    this.maxConcurrent = Math.max(this.maxConcurrent, this.concurrent);
    return new Promise<void>((resolve, reject) => {
      this.pending.push({
        utt,
        resolve: () => {
          this.concurrent--;
          resolve();
        },
        reject: (e) => {
          this.concurrent--;
          reject(e);
        },
      });
    });
  }

  stop(): Promise<void> {
    this.stops++;
    if (this.stopHangs) return new Promise<void>(() => undefined);
    const p = this.pending.splice(0);
    for (const x of p) {
      if (this.stopRejectsSpeak) x.reject(new Error("aborted by stop"));
      else x.resolve();
    }
    return Promise.resolve();
  }

  /** Ends the utterance currently being spoken. */
  async finish(key?: string) {
    const idx = key ? this.pending.findIndex((p) => p.utt.key === key) : 0;
    const [p] = this.pending.splice(idx, 1);
    p.resolve();
    await flush();
  }
}

let seq = 0;
function utt(
  key: string,
  priority: UtterancePriority = "normal",
  extra: Partial<Utterance> = {}
): Utterance {
  seq++;
  return {
    key,
    text: `text ${key}`,
    lang: "fr-FR",
    priority,
    ttlMs: 60_000,
    ...extra,
  };
}

function setup(
  options: {
    fallback?: boolean;
    maxQueueLength?: number;
    dedupeCooldownMs?: number;
    maxSpeakMs?: number;
    stopTimeoutMs?: number;
    unavailableRecheckMs?: number;
  } = {}
) {
  const clock = new FakeClock();
  const primary = new FakeEngine("primary");
  const fallback = options.fallback ? new FakeEngine("fallback") : null;
  const dones: UtteranceDoneEvent[] = [];
  const drops: { key: string; reason: DropReason }[] = [];
  const errors: EngineErrorEvent[] = [];
  const queue = new VoiceQueue({
    primary,
    fallback,
    clock,
    maxQueueLength: options.maxQueueLength,
    dedupeCooldownMs: options.dedupeCooldownMs,
    maxSpeakMs: options.maxSpeakMs,
    stopTimeoutMs: options.stopTimeoutMs,
    unavailableRecheckMs: options.unavailableRecheckMs,
    onDone: (e) => dones.push(e),
    onDrop: (u, reason) => drops.push({ key: u.key, reason }),
    onEngineError: (e) => errors.push(e),
  });
  return { clock, primary, fallback, queue, dones, drops, errors };
}

describe("VoiceQueue ordering", () => {
  it("speaks critical > high > normal > low, FIFO inside a priority", async () => {
    const { queue, primary } = setup();
    queue.enqueue(utt("first", "normal"));
    await flush();
    queue.enqueue(utt("low1", "low"));
    queue.enqueue(utt("normal1", "normal"));
    queue.enqueue(utt("high1", "high"));
    queue.enqueue(utt("normal2", "normal"));
    queue.enqueue(utt("low2", "low"));

    expect(queue.pendingKeys()).toEqual(["high1", "normal1", "normal2", "low1", "low2"]);

    for (let i = 0; i < 6; i++) {
      if (primary.pending.length) await primary.finish();
    }
    expect(primary.started).toEqual([
      "first",
      "high1",
      "normal1",
      "normal2",
      "low1",
      "low2",
    ]);
  });

  it("plays strictly one utterance at a time", async () => {
    const { queue, primary } = setup();
    for (const k of ["a", "b", "c"]) queue.enqueue(utt(k));
    await flush();
    expect(primary.started).toEqual(["a"]);
    await primary.finish();
    await primary.finish();
    await primary.finish();
    expect(primary.started).toEqual(["a", "b", "c"]);
    expect(primary.maxConcurrent).toBe(1);
    expect(queue.isSpeaking).toBe(false);
  });

  it("refuses empty text", () => {
    const { queue, drops } = setup();
    expect(queue.enqueue(utt("e", "normal", { text: "   " }))).toEqual({
      accepted: false,
      reason: "empty",
    });
    expect(drops).toEqual([{ key: "e", reason: "empty" }]);
  });
});

describe("VoiceQueue ttl", () => {
  it("drops an utterance older than its ttl instead of speaking it", async () => {
    const { queue, primary, clock, drops } = setup();
    queue.enqueue(utt("long", "normal"));
    await flush();
    queue.enqueue(utt("stale", "high", { ttlMs: 2000 }));
    queue.enqueue(utt("fresh", "normal", { ttlMs: 60_000 }));
    clock.advance(2500); // we passed the intersection
    await primary.finish();
    await flush();
    expect(primary.started).toEqual(["long", "fresh"]);
    expect(drops).toContainEqual({ key: "stale", reason: "stale" });
  });

  it("speaks an utterance that is still within its ttl", async () => {
    const { queue, primary, clock } = setup();
    queue.enqueue(utt("long"));
    await flush();
    queue.enqueue(utt("ok", "normal", { ttlMs: 5000 }));
    clock.advance(4000);
    await primary.finish();
    expect(primary.started).toEqual(["long", "ok"]);
  });

  it("never expires with ttlMs = Infinity", async () => {
    const { queue, primary, clock } = setup({ maxSpeakMs: Infinity });
    queue.enqueue(utt("long"));
    await flush();
    queue.enqueue(utt("forever", "low", { ttlMs: Infinity }));
    clock.advance(10 * 60_000);
    await primary.finish();
    expect(primary.started).toEqual(["long", "forever"]);
  });
});

describe("VoiceQueue dedupe", () => {
  it("refuses the same dedupeKey within the cooldown, accepts it afterwards", async () => {
    const { queue, primary, clock, drops } = setup();
    expect(queue.enqueue(utt("t1", "normal", { dedupeKey: "turn-3" })).accepted).toBe(true);
    await flush();
    await primary.finish();

    clock.advance(7_000);
    expect(queue.enqueue(utt("t2", "normal", { dedupeKey: "turn-3" }))).toEqual({
      accepted: false,
      reason: "duplicate",
    });
    expect(drops).toContainEqual({ key: "t2", reason: "duplicate" });

    clock.advance(1_500); // 8.5 s after the first one started
    expect(queue.enqueue(utt("t3", "normal", { dedupeKey: "turn-3" })).accepted).toBe(true);
    await flush();
    expect(primary.started).toEqual(["t1", "t3"]);
  });

  it("refuses a duplicate while the first is still pending or speaking", async () => {
    const { queue } = setup();
    queue.enqueue(utt("x"));
    queue.enqueue(utt("p1", "low", { dedupeKey: "k" }));
    expect(queue.enqueue(utt("p2", "low", { dedupeKey: "k" }))).toEqual({
      accepted: false,
      reason: "duplicate",
    });
    expect(queue.pendingCount).toBe(1);
  });

  it("replaces a pending twin when the newcomer has a higher priority", async () => {
    const { queue, drops } = setup();
    queue.enqueue(utt("x"));
    queue.enqueue(utt("old", "low", { dedupeKey: "k" }));
    expect(queue.enqueue(utt("new", "high", { dedupeKey: "k" })).accepted).toBe(true);
    expect(queue.pendingKeys()).toEqual(["new"]);
    expect(drops).toContainEqual({ key: "old", reason: "replaced" });
  });

  it("honours a custom cooldown and never dedupes utterances without a key", async () => {
    const { queue, primary, clock } = setup({ dedupeCooldownMs: 1000 });
    queue.enqueue(utt("a", "normal", { dedupeKey: "k" }));
    await flush();
    await primary.finish();
    clock.advance(1001);
    expect(queue.enqueue(utt("b", "normal", { dedupeKey: "k" })).accepted).toBe(true);
    expect(queue.enqueue(utt("c")).accepted).toBe(true);
    expect(queue.enqueue(utt("c2", "normal", { text: "text c" })).accepted).toBe(true);
  });

  it("does not count an utterance that was dropped as stale against the cooldown", async () => {
    const { queue, primary, clock } = setup();
    queue.enqueue(utt("busy"));
    await flush();
    queue.enqueue(utt("old", "normal", { ttlMs: 100, dedupeKey: "k" }));
    clock.advance(500);
    await primary.finish(); // "old" is dropped here, never spoken
    await flush();
    expect(queue.enqueue(utt("again", "normal", { dedupeKey: "k" })).accepted).toBe(true);
  });
});

describe("VoiceQueue interruption", () => {
  it("a critical utterance interrupts the current one, which is discarded", async () => {
    const { queue, primary, dones } = setup();
    queue.enqueue(utt("n1", "normal"));
    await flush();
    queue.enqueue(utt("n2", "normal"));
    queue.enqueue(utt("crit", "critical"));
    await flush();

    expect(primary.stops).toBe(1);
    expect(primary.started).toEqual(["n1", "crit"]);
    expect(dones.find((d) => d.utterance.key === "n1")?.status).toBe("interrupted");
    expect(queue.currentKey()).toBe("crit");
    expect(queue.pendingKeys()).toEqual(["n2"]);

    await primary.finish();
    await primary.finish();
    expect(primary.started).toEqual(["n1", "crit", "n2"]); // n1 never resumed
  });

  it("a critical utterance also interrupts another critical one", async () => {
    const { queue, primary } = setup();
    queue.enqueue(utt("c1", "critical"));
    await flush();
    queue.enqueue(utt("c2", "critical"));
    await flush();
    expect(primary.started).toEqual(["c1", "c2"]);
    expect(primary.stops).toBe(1);
  });

  it("high, normal and low never interrupt", async () => {
    const { queue, primary } = setup();
    queue.enqueue(utt("n1", "normal"));
    await flush();
    queue.enqueue(utt("h", "high"));
    queue.enqueue(utt("n2", "normal"));
    queue.enqueue(utt("l", "low"));
    await flush();
    expect(primary.stops).toBe(0);
    expect(primary.started).toEqual(["n1"]);
    expect(queue.currentKey()).toBe("n1");
  });

  it("an interrupted utterance whose speak() rejects is not retried on the fallback", async () => {
    const { queue, primary, fallback, errors } = setup({ fallback: true });
    primary.stopRejectsSpeak = true;
    queue.enqueue(utt("n1"));
    await flush();
    queue.enqueue(utt("crit", "critical"));
    await flush();
    expect(fallback!.started).toEqual([]);
    expect(errors).toEqual([]);
    expect(primary.started).toEqual(["n1", "crit"]);
  });

  it("keeps working when stop() never completes (stop timeout)", async () => {
    const { queue, primary, clock, errors } = setup({ stopTimeoutMs: 1000 });
    queue.enqueue(utt("n1"));
    await flush();
    primary.stopHangs = true;
    queue.enqueue(utt("crit", "critical"));
    await flush();
    expect(primary.started).toEqual(["n1"]); // still waiting for stop()
    clock.advance(1001);
    await flush();
    expect(primary.started).toEqual(["n1", "crit"]);
    expect(errors.some((e) => e.phase === "stop")).toBe(true);
  });
});

describe("VoiceQueue bounded size", () => {
  it("evicts the oldest low-priority item when full", async () => {
    const { queue, drops } = setup({ maxQueueLength: 3 });
    queue.enqueue(utt("busy"));
    queue.enqueue(utt("low1", "low"));
    queue.enqueue(utt("low2", "low"));
    queue.enqueue(utt("norm", "normal"));
    expect(queue.pendingCount).toBe(3);

    expect(queue.enqueue(utt("high", "high")).accepted).toBe(true);
    expect(queue.pendingKeys()).toEqual(["high", "norm", "low2"]);
    expect(drops).toContainEqual({ key: "low1", reason: "evicted" });
  });

  it("refuses a newcomer that is less important than everything queued", async () => {
    const { queue, drops } = setup({ maxQueueLength: 2 });
    queue.enqueue(utt("busy"));
    queue.enqueue(utt("h1", "high"));
    queue.enqueue(utt("h2", "high"));
    expect(queue.enqueue(utt("l", "low"))).toEqual({ accepted: false, reason: "queue-full" });
    expect(queue.pendingKeys()).toEqual(["h1", "h2"]);
    expect(drops).toContainEqual({ key: "l", reason: "queue-full" });
  });

  it("a low newcomer replaces the oldest low item when only lows are queued", async () => {
    const { queue } = setup({ maxQueueLength: 2 });
    queue.enqueue(utt("busy"));
    queue.enqueue(utt("l1", "low"));
    queue.enqueue(utt("l2", "low"));
    expect(queue.enqueue(utt("l3", "low")).accepted).toBe(true);
    expect(queue.pendingKeys()).toEqual(["l2", "l3"]);
  });
});

describe("VoiceQueue clear / cancelByKeyPrefix", () => {
  it("clear() drops everything and stops the current utterance", async () => {
    const { queue, primary, drops, dones } = setup();
    queue.enqueue(utt("a"));
    await flush();
    queue.enqueue(utt("b"));
    queue.enqueue(utt("c"));
    queue.clear();
    await flush();
    expect(primary.stops).toBe(1);
    expect(queue.pendingCount).toBe(0);
    expect(queue.isSpeaking).toBe(false);
    expect(drops.filter((d) => d.reason === "cleared").map((d) => d.key)).toEqual(["b", "c"]);
    expect(dones[0].status).toBe("interrupted");

    // The queue still works afterwards.
    queue.enqueue(utt("d"));
    await flush();
    expect(primary.started).toEqual(["a", "d"]);
  });

  it("clear({resetDedupe}) forgets the cooldown history", async () => {
    const { queue, primary } = setup();
    queue.enqueue(utt("a", "normal", { dedupeKey: "k" }));
    await flush();
    await primary.finish();
    queue.clear({ resetDedupe: true });
    expect(queue.enqueue(utt("b", "normal", { dedupeKey: "k" })).accepted).toBe(true);
  });

  it("cancelByKeyPrefix removes matching pending utterances and the matching current one", async () => {
    const { queue, primary, drops } = setup();
    queue.enqueue(utt("route-1:a"));
    await flush();
    queue.enqueue(utt("route-1:b"));
    queue.enqueue(utt("route-2:c"));
    queue.enqueue(utt("route-1:d", "low"));

    expect(queue.cancelByKeyPrefix("route-1:")).toBe(3);
    await flush();
    expect(primary.stops).toBe(1);
    expect(drops.filter((d) => d.reason === "cancelled").map((d) => d.key).sort()).toEqual([
      "route-1:b",
      "route-1:d",
    ]);
    expect(primary.started).toEqual(["route-1:a", "route-2:c"]);
    expect(queue.cancelByKeyPrefix("nothing")).toBe(0);
  });
});

describe("VoiceQueue engine fallback", () => {
  it("uses the fallback when the primary throws, and reports it", async () => {
    const { queue, primary, fallback, errors, dones } = setup({ fallback: true });
    const boom = new Error("native crash");
    primary.failWith = boom;
    queue.enqueue(utt("a"));
    await flush();
    expect(fallback!.started).toEqual(["a"]);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({
      engineId: "primary",
      phase: "speak",
      willFallback: true,
      expected: false,
      error: boom,
    });
    await fallback!.finish();
    expect(dones[0]).toMatchObject({ status: "spoken", engineId: "fallback", usedFallback: true });
  });

  it("falls back on a synchronous throw from speak()", async () => {
    const { queue, primary, fallback } = setup({ fallback: true });
    primary.failWith = new Error("sync");
    primary.syncThrow = true;
    queue.enqueue(utt("a"));
    await flush();
    expect(fallback!.started).toEqual(["a"]);
  });

  it("uses the fallback when the primary is unavailable, reporting it only once per window", async () => {
    const { queue, primary, fallback, errors, clock } = setup({
      fallback: true,
      unavailableRecheckMs: 30_000,
    });
    primary.available = false;
    fallback!.autoFinish = true;
    queue.enqueue(utt("a"));
    await flush();
    queue.enqueue(utt("b"));
    await flush();
    expect(fallback!.started).toEqual(["a", "b"]);
    expect(primary.started).toEqual([]);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ phase: "unavailable", willFallback: true, expected: true });

    // After the window the primary is probed again.
    primary.available = true;
    primary.autoFinish = true;
    clock.advance(31_000);
    queue.enqueue(utt("c"));
    await flush();
    expect(primary.started).toEqual(["c"]);
  });

  it("treats a throwing isAvailable() as unavailable", async () => {
    const { queue, primary, fallback, errors } = setup({ fallback: true });
    primary.availabilityThrows = true;
    fallback!.autoFinish = true;
    queue.enqueue(utt("a"));
    await flush();
    expect(fallback!.started).toEqual(["a"]);
    expect(errors[0].phase).toBe("unavailable");
  });

  it("flags EngineUnsupportedError (e.g. out of vocabulary) as an expected fallback", async () => {
    const { queue, primary, fallback, errors } = setup({ fallback: true });
    primary.failWith = new EngineUnsupportedError("unknown word");
    fallback!.autoFinish = true;
    queue.enqueue(utt("a"));
    await flush();
    expect(fallback!.started).toEqual(["a"]);
    expect(errors[0]).toMatchObject({ expected: true, willFallback: true });
  });

  it("reports a failure without fallback and carries on with the next utterance", async () => {
    const { queue, primary, errors, dones } = setup();
    primary.failWith = new Error("tts dead");
    queue.enqueue(utt("a"));
    queue.enqueue(utt("b"));
    await flush();
    expect(primary.started).toEqual(["a", "b"]);
    expect(errors.map((e) => e.willFallback)).toEqual([false, false]);
    expect(dones.map((d) => d.status)).toEqual(["failed", "failed"]);
    expect(queue.isSpeaking).toBe(false);

    primary.failWith = null;
    primary.autoFinish = true;
    queue.enqueue(utt("c"));
    await flush();
    expect(dones[2]).toMatchObject({ status: "spoken" });
  });

  it("is not stuck when both engines fail", async () => {
    const { queue, primary, fallback, dones } = setup({ fallback: true });
    primary.failWith = new Error("p");
    fallback!.failWith = new Error("f");
    queue.enqueue(utt("a"));
    await flush();
    expect(dones[0].status).toBe("failed");
    expect(queue.isSpeaking).toBe(false);

    fallback!.failWith = null;
    fallback!.autoFinish = true;
    queue.enqueue(utt("b"));
    await flush();
    expect(dones[1]).toMatchObject({ status: "spoken", engineId: "fallback" });
  });
});

describe("VoiceQueue never gets stuck", () => {
  it("a hung speak() is cut by the watchdog and the queue moves on", async () => {
    const { queue, primary, clock, errors, dones } = setup({ maxSpeakMs: 5000 });
    queue.enqueue(utt("hang"));
    queue.enqueue(utt("next"));
    await flush();
    expect(primary.started).toEqual(["hang"]);

    clock.advance(5001);
    await flush();
    expect(primary.stops).toBe(1);
    expect(dones[0]).toMatchObject({ status: "failed" });
    expect(errors[0]).toMatchObject({ phase: "timeout", willFallback: false });
    expect(primary.started).toEqual(["hang", "next"]);
  });

  it("does not repeat an utterance on the fallback after a timeout", async () => {
    const { queue, fallback, clock } = setup({ fallback: true, maxSpeakMs: 1000 });
    queue.enqueue(utt("hang"));
    await flush();
    clock.advance(1001);
    await flush();
    expect(fallback!.started).toEqual([]);
  });

  it("survives throwing observer callbacks", async () => {
    const clock = new FakeClock();
    const primary = new FakeEngine("primary");
    primary.autoFinish = true;
    const queue = new VoiceQueue({
      primary,
      clock,
      onDone: () => {
        throw new Error("ui bug");
      },
      onDrop: () => {
        throw new Error("ui bug");
      },
      onEngineError: () => {
        throw new Error("ui bug");
      },
    });
    queue.enqueue(utt("a"));
    queue.enqueue(utt("a2", "normal", { text: " " }));
    queue.enqueue(utt("b"));
    await flush();
    expect(primary.started).toEqual(["a", "b"]);
    expect(queue.isSpeaking).toBe(false);
  });

  it("drains a long burst of utterances", async () => {
    const { queue, primary } = setup({ maxQueueLength: 100 });
    primary.autoFinish = true;
    for (let i = 0; i < 50; i++) queue.enqueue(utt(`k${i}`));
    await new Promise((resolve) => setImmediate(resolve));
    expect(primary.started).toHaveLength(50);
    expect(queue.pendingCount).toBe(0);
  });
});
