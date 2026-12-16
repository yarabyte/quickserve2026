/**
 * Platform text-to-speech through expo-speech (SDK 57).
 *
 * Docs relied on: https://docs.expo.dev/versions/v57.0.0/sdk/speech/
 *  - `Speech.speak(text, options)` queues when something is already being spoken;
 *    `Speech.stop()` interrupts and also empties that internal queue.
 *  - options: voice, language (BCP 47), rate, pitch, volume,
 *    `useApplicationAudioSession` (iOS only: `false` lets the system create a
 *    separate audio session that manages interruptions and mixing/ducking with
 *    other audio), onDone, onStopped, onError.
 *
 * The returned promise settles on onDone / onStopped (resolve) and onError (reject,
 * so VoiceQueue can report it), and also when `stop()` is called, so it can never
 * be left pending by a missing native callback after an explicit stop.
 *
 * Voice selection follows the idea of `pickBestNavVoice` in lib/navSpeech.ts
 * (prefer enhanced / premium / neural voices of the requested language) without
 * importing it, so this module has no dependency on the legacy code.
 */
import * as Speech from "expo-speech";
import type { SpeechOptions, Voice } from "expo-speech";
import type { SpeechEngine, Utterance } from "./types";

export interface SpeechPort {
  speak(text: string, options?: SpeechOptions): void;
  stop(): Promise<void>;
  getAvailableVoicesAsync(): Promise<Voice[]>;
}

export interface ExpoSpeechEngineOptions {
  /** Injectable for tests. Defaults to the real `expo-speech` module. */
  speech?: SpeechPort;
  /**
   * iOS only. `false` (default) asks the system for its own audio session so it
   * ducks other audio (music, podcasts) while speaking.
   */
  useApplicationAudioSession?: boolean;
  /** Default speech rate when the utterance has none. */
  defaultRate?: number;
}

function normalizeLang(lang: string): string {
  return lang.replace(/_/g, "-").toLowerCase();
}

/** Lower is better. Mirrors the scoring of `listNavVoices` in lib/navSpeech.ts. */
export function voiceScore(v: Pick<Voice, "quality" | "name">): number {
  const q = `${v.quality || ""} ${v.name || ""}`.toLowerCase();
  if (q.includes("enhanced") || q.includes("premium") || q.includes("neural")) {
    return 0;
  }
  if (q.includes("default")) return 1;
  return 2;
}

/**
 * Best installed voice for `lang`: exact locale match first (fr-FR), otherwise
 * any voice of the same language (fr-*), ordered by quality then name.
 */
export function pickBestVoice(voices: readonly Voice[], lang: string): Voice | null {
  const wanted = normalizeLang(lang);
  const primary = wanted.split("-")[0];
  const sameLanguage = voices.filter((v) =>
    normalizeLang(v.language || "").startsWith(primary)
  );
  if (sameLanguage.length === 0) return null;
  const order = (a: Voice, b: Voice) =>
    voiceScore(a) - voiceScore(b) || (a.name || "").localeCompare(b.name || "");
  const exact = sameLanguage
    .filter((v) => normalizeLang(v.language || "") === wanted)
    .sort(order);
  if (exact.length > 0) return exact[0];
  return [...sameLanguage].sort(order)[0];
}

export class ExpoSpeechEngine implements SpeechEngine {
  readonly id = "expo-speech";

  private readonly speech: SpeechPort;
  private readonly useApplicationAudioSession: boolean;
  private readonly defaultRate: number;
  private voicesPromise: Promise<Voice[]> | null = null;
  private readonly bestByLang = new Map<string, string | null>();
  private generation = 0;
  private settleCurrent: (() => void) | null = null;

  constructor(options: ExpoSpeechEngineOptions = {}) {
    this.speech = options.speech ?? (Speech as unknown as SpeechPort);
    this.useApplicationAudioSession = options.useApplicationAudioSession ?? false;
    this.defaultRate = options.defaultRate ?? 1;
  }

  async isAvailable(): Promise<boolean> {
    try {
      await this.loadVoices();
      return true;
    } catch {
      return false;
    }
  }

  async speak(utt: Utterance): Promise<void> {
    const generation = this.generation;
    const voice = await this.resolveVoice(utt);
    // stop() was called while we were looking the voice up: stay silent.
    if (generation !== this.generation) return;

    // A previous call that never got its native callback must not leak.
    this.settleCurrent?.();

    return new Promise<void>((resolve, reject) => {
      let finished = false;
      const finish = (error?: Error) => {
        if (finished) return;
        finished = true;
        if (this.settleCurrent === settle) this.settleCurrent = null;
        if (error) reject(error);
        else resolve();
      };
      const settle = () => finish();
      this.settleCurrent = settle;

      try {
        this.speech.speak(utt.text, {
          language: utt.lang,
          voice: voice ?? undefined,
          rate: utt.rate ?? this.defaultRate,
          pitch: 1,
          volume: utt.volume,
          useApplicationAudioSession: this.useApplicationAudioSession,
          onDone: () => finish(),
          onStopped: () => finish(),
          onError: (error: Error) =>
            finish(error instanceof Error ? error : new Error(String(error))),
        });
      } catch (error) {
        finish(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  async stop(): Promise<void> {
    this.generation++;
    try {
      await this.speech.stop();
    } finally {
      this.settleCurrent?.();
    }
  }

  private loadVoices(): Promise<Voice[]> {
    if (!this.voicesPromise) {
      const promise = this.speech.getAvailableVoicesAsync();
      this.voicesPromise = promise;
      promise.catch(() => {
        // Retry on the next call instead of caching the failure.
        if (this.voicesPromise === promise) this.voicesPromise = null;
      });
    }
    return this.voicesPromise;
  }

  /**
   * `utt.voiceId` is only honoured when it is the identifier of an installed
   * system voice (it may be a Piper voice id meant for another engine).
   */
  private async resolveVoice(utt: Utterance): Promise<string | null> {
    let voices: Voice[];
    try {
      voices = await this.loadVoices();
    } catch {
      return null;
    }
    if (utt.voiceId && voices.some((v) => v.identifier === utt.voiceId)) {
      return utt.voiceId;
    }
    const cacheKey = normalizeLang(utt.lang);
    if (!this.bestByLang.has(cacheKey)) {
      this.bestByLang.set(cacheKey, pickBestVoice(voices, utt.lang)?.identifier ?? null);
    }
    return this.bestByLang.get(cacheKey) ?? null;
  }
}
