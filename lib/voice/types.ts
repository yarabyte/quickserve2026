/**
 * Shared types for the offline turn-by-turn voice stack.
 *
 * `VoiceQueue` is engine-agnostic: it only knows `SpeechEngine`. Concrete engines
 * live in `ExpoSpeechEngine.ts` (platform TTS) and `SherpaEngine.ts` (offline Piper
 * voices through sherpa-onnx, needs the native module described in
 * `native/sherpa-tts-spike/README.md`).
 */

export type UtterancePriority = "critical" | "high" | "normal" | "low";

/** Lower rank = more urgent. */
export const PRIORITY_RANK: Readonly<Record<UtterancePriority, number>> = {
  critical: 0,
  high: 1,
  normal: 2,
  low: 3,
};

export interface Utterance {
  /** Unique id of this utterance, e.g. `step-12:turn:150m`. Used by `cancelByKeyPrefix`. */
  key: string;
  text: string;
  /** BCP 47 tag, e.g. `fr-FR`. */
  lang: string;
  priority: UtterancePriority;
  /**
   * Max age, in ms, between enqueue and the moment the utterance would start.
   * Older utterances are dropped instead of spoken (the instruction is stale).
   * Use `Infinity` for "never expires".
   */
  ttlMs: number;
  /** Utterances sharing a dedupeKey are not repeated within the queue cooldown. */
  dedupeKey?: string;
  /** Speech rate multiplier, 1 = normal. */
  rate?: number;
  /** 0..1 */
  volume?: number;
  /**
   * Engine specific voice id. Each engine ignores ids it does not know, so the
   * same utterance can fall back from one engine to another.
   */
  voiceId?: string;
}

export interface SpeechEngine {
  readonly id: string;
  /** Cheap check. Must not throw (but the queue copes if it does). */
  isAvailable(): Promise<boolean>;
  /**
   * Resolves when the utterance finished playing, or was stopped by `stop()`.
   * Rejects when the engine could not speak it.
   */
  speak(utt: Utterance): Promise<void>;
  /** Stops the current utterance (and anything queued inside the engine). */
  stop(): Promise<void>;
}

/** The engine cannot speak this particular utterance; try the fallback engine. */
export class EngineUnsupportedError extends Error {
  constructor(message: string) {
    super(message);
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = "EngineUnsupportedError";
  }
}

/** The engine is not usable at all right now (missing native module, no model...). */
export class EngineUnavailableError extends Error {
  readonly engineId: string;
  constructor(engineId: string, reason: string) {
    super(`Speech engine "${engineId}" is unavailable: ${reason}`);
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = "EngineUnavailableError";
    this.engineId = engineId;
  }
}
