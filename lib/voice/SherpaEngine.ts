/**
 * Offline Piper voices through sherpa-onnx (Apache-2.0 runtime, v2.x).
 *
 * Needs a local native module named `SherpaTts` that does NOT exist in the app yet:
 * see native/sherpa-tts-spike/README.md for the scaffolding, the contract below and
 * how to promote it to `modules/sherpa-tts`. Without it (or without a downloaded
 * model) `isAvailable()` is false and VoiceQueue uses the fallback engine.
 *
 * sherpa-onnx v2 has no espeak-ng phonemizer, so only a CLOSED VOCABULARY works:
 * the voice ships with a `lexicon.txt` (word -> phonemes). `speak()` refuses, with
 * `OutOfVocabularyError`, any utterance containing a word the lexicon does not know
 * (street names, digits, symbols...). VoiceQueue then retries that utterance on
 * the fallback engine (expo-speech).
 *
 * Playback: the native module writes a WAV file to the cache directory and expo-audio
 * plays it with `interruptionMode: 'duckOthers'`.
 * Docs relied on: https://docs.expo.dev/versions/v57.0.0/sdk/audio/
 *  - `createAudioPlayer(source, options)` (not released automatically),
 *    `player.play()`, `player.volume`, `playbackStatusUpdate` event with
 *    `didJustFinish`, `setAudioModeAsync({playsInSilentMode, interruptionMode,
 *    shouldPlayInBackground, allowsRecording})` with interruptionMode one of
 *    'doNotMix' | 'duckOthers' | 'mixWithOthers'.
 *  - expo-audio is loaded lazily and is not a dependency of the app yet:
 *    `npx expo install expo-audio`.
 */
import { requireOptionalNativeModule } from "expo-modules-core";
import {
  EngineUnavailableError,
  EngineUnsupportedError,
  type SpeechEngine,
  type Utterance,
} from "./types";
import {
  createExpoFileSystemPort,
  toNativePath,
  type FileSystemPort,
  type InstalledVoice,
} from "./modelManager";

// ------------------------------------------------------------ native contract

export const SHERPA_NATIVE_MODULE_NAME = "SherpaTts";
/** Bump on every breaking change of `SherpaTtsNativeModule`; native exposes the same constant. */
export const SHERPA_TTS_CONTRACT_VERSION = 1;

export interface SherpaLoadVoiceRequest {
  voiceId: string;
  /** Plain filesystem paths (no `file://`). */
  modelPath: string;
  tokensPath: string;
  lexiconPath: string;
  numThreads?: number;
  noiseScale?: number;
  noiseScaleW?: number;
  lengthScale?: number;
}

export interface SherpaLoadVoiceResult {
  sampleRate: number;
  numSpeakers: number;
  /** Every word (first column) of the loaded lexicon. */
  vocabulary: string[];
}

export interface SherpaSynthesizeRequest {
  text: string;
  /** Plain filesystem path of the WAV file to write (the directory exists). */
  outputPath: string;
  speakerId: number;
  /** 1 = normal. */
  speed: number;
}

export interface SherpaSynthesizeResult {
  path: string;
  sampleRate: number;
  durationMs: number;
}

/**
 * JS contract of the native module. Async functions reject with an Error whose
 * `code` is one of: ERR_MODEL_LOAD, ERR_NO_VOICE_LOADED, ERR_SYNTHESIS,
 * ERR_CANCELLED, ERR_IO.
 */
export interface SherpaTtsNativeModule {
  readonly contractVersion: number;
  /** Loads (replacing any previously loaded voice). */
  loadVoice(request: SherpaLoadVoiceRequest): Promise<SherpaLoadVoiceResult>;
  unloadVoice(): Promise<void>;
  /** Generates audio and writes a 16-bit PCM mono WAV. Rejects ERR_CANCELLED after `cancel()`. */
  synthesizeToFile(request: SherpaSynthesizeRequest): Promise<SherpaSynthesizeResult>;
  /** Aborts the synthesis in progress, if any. Never rejects when idle. */
  cancel(): Promise<void>;
}

// ----------------------------------------------------------------- vocabulary

export type Vocabulary = ReadonlySet<string> | readonly string[];

const APOSTROPHES = /[’‘ʼ`´]/g;

export function normalizeWord(word: string): string {
  return word.normalize("NFC").replace(APOSTROPHES, "'").toLowerCase().trim();
}

/** Normalised set of lexicon words. Build it once and reuse it. */
export function buildVocabulary(words: Iterable<string>): ReadonlySet<string> {
  const set = new Set<string>();
  for (const w of words) {
    const n = normalizeWord(w);
    if (n) set.add(n);
  }
  return set;
}

const WORD_RE = /[\p{L}\p{M}\p{N}]+(?:['\-][\p{L}\p{M}\p{N}]+)*/gu;
// Characters that may appear between words without being spoken as such.
const IGNORABLE_RE = /[\s,.;:!?…«»"“”()'\-–—]/gu;

/**
 * Splits text into the lexicon words it needs. Apostrophes and hyphens inside a
 * word stay in the token (`l'avenue`, `tout-droit`). Symbols that are neither
 * letters, digits nor basic punctuation (`%`, `€`, `&`...) are returned as extra
 * tokens, so they can never be silently dropped.
 */
export function extractWords(text: string): string[] {
  const normalized = normalizeWord(text);
  const words = normalized.match(WORD_RE) ?? [];
  const leftovers = normalized.replace(WORD_RE, " ").replace(IGNORABLE_RE, "");
  const symbols = leftovers.length > 0 ? Array.from(new Set(leftovers)) : [];
  return [...words, ...symbols];
}

export interface VocabularyOptions {
  /**
   * Accept `l'avenue` when the lexicon has `l'` + `avenue`, and `tout-droit` when it
   * has `tout` + `droit`. Default false (strict: the whole token must be a lexicon
   * word). Only enable after checking how the native frontend tokenises such
   * words: this is unverified.
   */
  allowCompounds?: boolean;
}

function hasWord(vocab: ReadonlySet<string>, word: string, allowCompounds: boolean): boolean {
  if (vocab.has(word)) return true;
  if (!allowCompounds) return false;
  const parts = word
    .split("-")
    .flatMap((p) => p.match(/[^']+'?/g) ?? [p])
    .filter(Boolean);
  if (parts.length < 2) return false;
  return parts.every(
    (p) => vocab.has(p) || (p.endsWith("'") && vocab.has(p.slice(0, -1)))
  );
}

/** Words of `text` that the vocabulary does not cover (empty array = all covered). */
export function findOutOfVocabulary(
  text: string,
  vocabulary: Vocabulary,
  options: VocabularyOptions = {}
): string[] {
  const vocab = vocabulary instanceof Set ? vocabulary : buildVocabulary(vocabulary);
  const allowCompounds = options.allowCompounds ?? false;
  const missing: string[] = [];
  for (const word of extractWords(text)) {
    if (!hasWord(vocab, word, allowCompounds) && !missing.includes(word)) {
      missing.push(word);
    }
  }
  return missing;
}

/** True when the text has at least one word and every word is in the vocabulary. */
export function isInVocabulary(
  text: string,
  vocabulary: Vocabulary,
  options: VocabularyOptions = {}
): boolean {
  if (extractWords(text).length === 0) return false;
  return findOutOfVocabulary(text, vocabulary, options).length === 0;
}

export class OutOfVocabularyError extends EngineUnsupportedError {
  readonly words: readonly string[];
  readonly text: string;
  constructor(words: readonly string[], text: string) {
    super(`Out of vocabulary: ${words.join(", ")}`);
    this.name = "OutOfVocabularyError";
    this.words = words;
    this.text = text;
  }
}

export class VoiceNotInstalledError extends EngineUnsupportedError {
  readonly lang: string;
  constructor(lang: string) {
    super(`No offline voice installed for "${lang}"`);
    this.name = "VoiceNotInstalledError";
    this.lang = lang;
  }
}

// -------------------------------------------------------------------- playback

export interface AudioPlaybackPort {
  /** Resolves when the clip finished, or when `stop()` interrupted it. */
  play(uri: string, options?: { volume?: number }): Promise<void>;
  stop(): Promise<void>;
}

interface ExpoAudioStatusLike {
  didJustFinish?: boolean;
  error?: unknown;
}

interface ExpoAudioPlayerLike {
  volume: number;
  play(): void;
  pause(): void;
  remove(): void;
  release?(): void;
  addListener(
    event: "playbackStatusUpdate",
    listener: (status: ExpoAudioStatusLike) => void
  ): { remove(): void };
}

interface ExpoAudioModuleLike {
  createAudioPlayer(source: { uri: string }, options?: object): ExpoAudioPlayerLike;
  setAudioModeAsync(mode: Record<string, unknown>): Promise<void>;
}

export interface ExpoAudioPlaybackOptions {
  /** Keep playing when the app is in background / screen locked. Default true. */
  shouldPlayInBackground?: boolean;
  /** Injectable for tests. Defaults to `require('expo-audio')`. */
  audio?: ExpoAudioModuleLike;
}

/** expo-audio adapter: ducks other audio while a clip plays. */
export function createExpoAudioPlayback(
  options: ExpoAudioPlaybackOptions = {}
): AudioPlaybackPort {
  let audioModule: ExpoAudioModuleLike | null = options.audio ?? null;
  const getAudio = (): ExpoAudioModuleLike => {
    if (audioModule) return audioModule;
    try {
      audioModule = require("expo-audio") as ExpoAudioModuleLike;
    } catch (error) {
      throw new EngineUnavailableError(
        "sherpa-onnx",
        `expo-audio is not installed (npx expo install expo-audio): ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
    return audioModule;
  };

  let stopGeneration = 0;
  let current: { settle: (error?: Error) => void } | null = null;

  return {
    async play(uri, playOptions) {
      const audio = getAudio();
      const generation = stopGeneration;
      try {
        await audio.setAudioModeAsync({
          playsInSilentMode: true,
          interruptionMode: "duckOthers",
          shouldPlayInBackground: options.shouldPlayInBackground ?? true,
          allowsRecording: false,
        });
      } catch {
        // Playing without ducking beats not playing.
      }
      if (generation !== stopGeneration) return;
      current?.settle();

      return new Promise<void>((resolve, reject) => {
        const player = audio.createAudioPlayer({ uri });
        let subscription: { remove(): void } | null = null;
        let settled = false;
        const entry = {
          settle: (error?: Error) => {
            if (settled) return;
            settled = true;
            if (current === entry) current = null;
            try {
              subscription?.remove();
            } catch {
              // ignore
            }
            try {
              player.pause();
            } catch {
              // ignore
            }
            try {
              if (typeof player.release === "function") player.release();
              else player.remove();
            } catch {
              // ignore
            }
            if (error) reject(error);
            else resolve();
          },
        };
        current = entry;
        try {
          subscription = player.addListener("playbackStatusUpdate", (status) => {
            if (status.error) {
              entry.settle(
                status.error instanceof Error
                  ? status.error
                  : new Error(String(status.error))
              );
            } else if (status.didJustFinish) {
              entry.settle();
            }
          });
          if (playOptions?.volume !== undefined) {
            player.volume = Math.min(1, Math.max(0, playOptions.volume));
          }
          player.play();
        } catch (error) {
          entry.settle(error instanceof Error ? error : new Error(String(error)));
        }
      });
    },
    async stop() {
      stopGeneration++;
      current?.settle();
    },
  };
}

// ------------------------------------------------------------------ clip store

export interface ClipStore {
  /** Absolute native path of a clip file named `fileName` (directory created). */
  pathFor(fileName: string): string;
  /** URI to hand to the audio player for a path returned by `pathFor`. */
  uriFor(path: string): string;
  remove(path: string): void;
  /** Deletes every clip left by previous runs. */
  resetAll(): void;
}

/** Clips live in `<cache>/sherpa-tts`, which the OS may purge at any time. */
export function createExpoClipStore(fs?: FileSystemPort): ClipStore {
  let port: FileSystemPort | null = fs ?? null;
  const getFs = () => (port ??= createExpoFileSystemPort());
  const directoryUri = () => getFs().join(getFs().cacheDirectoryUri(), "sherpa-tts");
  return {
    pathFor(fileName) {
      const f = getFs();
      const dir = directoryUri();
      f.ensureDirectory(dir);
      return toNativePath(f.join(dir, fileName));
    },
    uriFor: (path) => (path.startsWith("file://") ? path : `file://${path}`),
    remove(path) {
      getFs().deleteFile(path.startsWith("file://") ? path : `file://${path}`);
    },
    resetAll() {
      const f = getFs();
      const dir = directoryUri();
      if (f.exists(dir)) f.deleteDirectory(dir);
    },
  };
}

// ---------------------------------------------------------------------- engine

export interface SherpaVoiceFiles {
  voiceId: string;
  /** BCP 47, e.g. `fr-FR`. */
  language: string;
  modelPath: string;
  tokensPath: string;
  lexiconPath: string;
  speakerId?: number;
}

/**
 * Glue between ModelManager and SherpaEngine: `sidecars` tells where the (app
 * bundled) tokens.txt and lexicon.txt of a voice are, as plain paths.
 */
export function installedToVoiceFiles(
  installed: readonly InstalledVoice[],
  sidecars: (voiceId: string) => { tokensPath: string; lexiconPath: string } | null
): SherpaVoiceFiles[] {
  const out: SherpaVoiceFiles[] = [];
  for (const v of installed) {
    const extra = sidecars(v.id);
    if (!extra) continue;
    out.push({
      voiceId: v.id,
      language: v.entry.language,
      modelPath: toNativePath(v.uri),
      tokensPath: extra.tokensPath,
      lexiconPath: extra.lexiconPath,
      speakerId: v.entry.speakerId ?? 0,
    });
  }
  return out;
}

export interface SherpaEngineOptions {
  /** Installed voices with their files (usually built with `installedToVoiceFiles`). */
  listVoices: () => Promise<readonly SherpaVoiceFiles[]>;
  /** Injectable for tests. Defaults to `requireOptionalNativeModule('SherpaTts')`. */
  native?: SherpaTtsNativeModule | null;
  audio?: AudioPlaybackPort;
  clips?: ClipStore;
  /** WAV clips kept for reuse (repeated phrases skip synthesis). Default 40. */
  maxCachedClips?: number;
  numThreads?: number;
  vocabularyOptions?: VocabularyOptions;
}

interface LoadedVoice {
  voiceId: string;
  files: SherpaVoiceFiles;
  sampleRate: number;
  numSpeakers: number;
  vocabulary: ReadonlySet<string>;
}

function hash32(input: string, seed: number): number {
  let h = seed >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function clipKey(voiceId: string, speakerId: number, speed: number, text: string): string {
  const payload = `${voiceId}|${speakerId}|${speed.toFixed(2)}|${text}`;
  const a = hash32(payload, 2166136261).toString(16).padStart(8, "0");
  const b = hash32(payload, 0x9e3779b1).toString(16).padStart(8, "0");
  return `${a}${b}`;
}

function langMatches(voiceLang: string, wanted: string): "exact" | "language" | null {
  const v = voiceLang.replace(/_/g, "-").toLowerCase();
  const w = wanted.replace(/_/g, "-").toLowerCase();
  if (v === w) return "exact";
  return v.split("-")[0] === w.split("-")[0] ? "language" : null;
}

export class SherpaEngine implements SpeechEngine {
  readonly id = "sherpa-onnx";

  private readonly options: SherpaEngineOptions;
  /** undefined = not resolved yet (looked up lazily), null = resolved and absent. */
  private nativeModule: SherpaTtsNativeModule | null | undefined;
  private audioPort: AudioPlaybackPort | null;
  private clipStore: ClipStore | null;
  private readonly maxCachedClips: number;
  private loaded: LoadedVoice | null = null;
  private loading: { voiceId: string; promise: Promise<LoadedVoice> } | null = null;
  private readonly clips = new Map<string, string>();
  private clipsReset = false;
  private generation = 0;

  constructor(options: SherpaEngineOptions) {
    this.options = options;
    this.nativeModule = options.native;
    this.audioPort = options.audio ?? null;
    this.clipStore = options.clips ?? null;
    this.maxCachedClips = Math.max(1, options.maxCachedClips ?? 40);
  }

  private getNative(): SherpaTtsNativeModule | null {
    if (this.nativeModule === undefined) {
      this.nativeModule = requireOptionalNativeModule<SherpaTtsNativeModule>(
        SHERPA_NATIVE_MODULE_NAME
      );
    }
    return this.nativeModule;
  }

  private getAudio(): AudioPlaybackPort {
    return (this.audioPort ??= createExpoAudioPlayback());
  }

  private getClips(): ClipStore {
    return (this.clipStore ??= createExpoClipStore());
  }

  /** False when the native module or every downloaded model is missing. */
  async isAvailable(): Promise<boolean> {
    const native = this.getNative();
    if (!native || native.contractVersion !== SHERPA_TTS_CONTRACT_VERSION) return false;
    try {
      return (await this.options.listVoices()).length > 0;
    } catch {
      return false;
    }
  }

  /**
   * Loads the voice for `lang` ahead of time (model loading takes a while) so the
   * first instruction is not delayed. Resolves false when it cannot be done.
   */
  async warmUp(lang: string, voiceId?: string): Promise<boolean> {
    const native = this.getNative();
    if (!native) return false;
    try {
      const files = await this.selectVoice(lang, voiceId);
      await this.ensureLoaded(native, files);
      return true;
    } catch {
      return false;
    }
  }

  async speak(utt: Utterance): Promise<void> {
    const native = this.getNative();
    if (!native) {
      throw new EngineUnavailableError(this.id, `native module "${SHERPA_NATIVE_MODULE_NAME}" not found`);
    }
    const generation = this.generation;

    const files = await this.selectVoice(utt.lang, utt.voiceId);
    if (generation !== this.generation) return;
    const voice = await this.ensureLoaded(native, files);
    if (generation !== this.generation) return;

    const missing = findOutOfVocabulary(utt.text, voice.vocabulary, this.options.vocabularyOptions);
    if (missing.length > 0) throw new OutOfVocabularyError(missing, utt.text);

    const speed = Math.min(2, Math.max(0.5, utt.rate ?? 1));
    const speakerId = files.speakerId ?? 0;
    const text = normalizeWord(utt.text); // NFC, straight apostrophes, lowercase like the lexicon
    const key = clipKey(voice.voiceId, speakerId, speed, text);

    let path = this.clips.get(key);
    if (path !== undefined) {
      this.clips.delete(key);
      this.clips.set(key, path); // most recently used
    } else {
      const store = this.getClips();
      if (!this.clipsReset) {
        this.clipsReset = true;
        try {
          store.resetAll();
        } catch {
          // best effort
        }
      }
      const outputPath = store.pathFor(`${voice.voiceId}-${key}.wav`);
      try {
        await native.synthesizeToFile({ text, outputPath, speakerId, speed });
      } catch (error) {
        // Aborted by stop(): not an error.
        if (generation !== this.generation) return;
        throw error;
      }
      path = outputPath;
      this.rememberClip(key, outputPath);
      if (generation !== this.generation) return;
    }

    const uri = this.getClips().uriFor(path);
    try {
      await this.getAudio().play(uri, { volume: utt.volume });
    } catch (error) {
      // The OS may have purged the cache file: forget it so it is re-synthesised.
      this.forgetClip(key);
      throw error;
    }
  }

  async stop(): Promise<void> {
    this.generation++;
    const native = this.nativeModule;
    await Promise.allSettled([
      native ? native.cancel() : Promise.resolve(),
      this.audioPort ? this.audioPort.stop() : Promise.resolve(),
    ]);
  }

  /** Frees the native model and deletes cached clips. */
  async release(): Promise<void> {
    await this.stop();
    const native = this.nativeModule;
    this.loaded = null;
    this.loading = null;
    for (const key of [...this.clips.keys()]) this.forgetClip(key);
    if (native) await native.unloadVoice().catch(() => undefined);
  }

  // ------------------------------------------------------------------ internals

  private async selectVoice(lang: string, voiceId?: string): Promise<SherpaVoiceFiles> {
    const voices = await this.options.listVoices();
    const sameLanguage = voices.filter((v) => langMatches(v.language, lang) !== null);
    if (sameLanguage.length === 0) throw new VoiceNotInstalledError(lang);
    return (
      (voiceId ? sameLanguage.find((v) => v.voiceId === voiceId) : undefined) ??
      sameLanguage.find((v) => langMatches(v.language, lang) === "exact") ??
      sameLanguage[0]
    );
  }

  private async ensureLoaded(
    native: SherpaTtsNativeModule,
    files: SherpaVoiceFiles
  ): Promise<LoadedVoice> {
    for (;;) {
      if (this.loaded?.voiceId === files.voiceId) return this.loaded;
      if (!this.loading) break;
      if (this.loading.voiceId === files.voiceId) return this.loading.promise;
      await this.loading.promise.catch(() => undefined); // another voice is loading
    }

    const promise = (async (): Promise<LoadedVoice> => {
      if (this.loaded) {
        this.loaded = null;
        await native.unloadVoice().catch(() => undefined);
      }
      const result = await native.loadVoice({
        voiceId: files.voiceId,
        modelPath: files.modelPath,
        tokensPath: files.tokensPath,
        lexiconPath: files.lexiconPath,
        numThreads: this.options.numThreads ?? 2,
      });
      if (!result || !Array.isArray(result.vocabulary) || result.vocabulary.length === 0) {
        throw new Error(
          `${SHERPA_NATIVE_MODULE_NAME}.loadVoice returned no vocabulary for "${files.voiceId}"`
        );
      }
      const loaded: LoadedVoice = {
        voiceId: files.voiceId,
        files,
        sampleRate: result.sampleRate,
        numSpeakers: result.numSpeakers,
        vocabulary: buildVocabulary(result.vocabulary),
      };
      this.loaded = loaded;
      return loaded;
    })();
    const tracked = { voiceId: files.voiceId, promise };
    this.loading = tracked;
    try {
      return await promise;
    } finally {
      if (this.loading === tracked) this.loading = null;
    }
  }

  private rememberClip(key: string, path: string): void {
    this.clips.set(key, path);
    while (this.clips.size > this.maxCachedClips) {
      const oldest = this.clips.keys().next().value as string;
      this.forgetClip(oldest);
    }
  }

  private forgetClip(key: string): void {
    const path = this.clips.get(key);
    this.clips.delete(key);
    if (path === undefined) return;
    try {
      this.getClips().remove(path);
    } catch {
      // best effort
    }
  }
}
