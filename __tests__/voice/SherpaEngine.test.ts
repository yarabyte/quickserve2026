import {
  OutOfVocabularyError,
  SHERPA_TTS_CONTRACT_VERSION,
  SherpaEngine,
  VoiceNotInstalledError,
  buildVocabulary,
  createExpoAudioPlayback,
  extractWords,
  findOutOfVocabulary,
  installedToVoiceFiles,
  isInVocabulary,
  normalizeWord,
  type AudioPlaybackPort,
  type ClipStore,
  type SherpaSynthesizeRequest,
  type SherpaTtsNativeModule,
  type SherpaVoiceFiles,
} from "@/lib/voice/SherpaEngine";
import { VoiceQueue, type EngineErrorEvent } from "@/lib/voice/VoiceQueue";
import {
  EngineUnavailableError,
  EngineUnsupportedError,
  type SpeechEngine,
  type Utterance,
} from "@/lib/voice/types";
import { VOICE_CATALOG } from "@/lib/voice/catalog";

// Default native lookup: pretend the SherpaTts module is not linked into this binary.
jest.mock("expo-modules-core", () => ({
  ...jest.requireActual("expo-modules-core"),
  requireOptionalNativeModule: jest.fn(() => null),
}));

async function flush() {
  for (let i = 0; i < 40; i++) await Promise.resolve();
}

const LEXICON = [
  "tournez",
  "à",
  "gauche",
  "droite",
  "dans",
  "cent",
  "mètres",
  "puis",
  "continuez",
  "tout",
  "droit",
  "l'",
  "rond-point",
  "recalcul",
  "de",
  "l'itinéraire",
];

describe("vocabulary", () => {
  const vocab = buildVocabulary(LEXICON);

  it("accepts text whose words are all in the lexicon", () => {
    expect(isInVocabulary("Tournez à gauche", vocab)).toBe(true);
    expect(isInVocabulary("dans cent mètres, tournez à droite.", vocab)).toBe(true);
  });

  it("ignores case, punctuation and typographic apostrophes", () => {
    expect(isInVocabulary("  TOURNEZ   à  Gauche !! ", vocab)).toBe(true);
    expect(isInVocabulary("« Tournez à gauche… »", vocab)).toBe(true);
    expect(isInVocabulary("recalcul de l’itinéraire", vocab)).toBe(true);
    expect(isInVocabulary("recalcul de l`itinéraire", vocab)).toBe(true);
  });

  it("is Unicode-normalisation safe (NFD input matches NFC lexicon)", () => {
    expect(isInVocabulary("tournez à gauche", vocab)).toBe(true);
    expect(isInVocabulary("mètres".normalize("NFD"), vocab)).toBe(true);
  });

  it("rejects any unknown word, such as a street name", () => {
    expect(isInVocabulary("Tournez à gauche rue Gambetta", vocab)).toBe(false);
    expect(findOutOfVocabulary("tournez rue Gambetta rue", vocab)).toEqual(["rue", "gambetta"]);
  });

  it("rejects digits and symbols instead of silently dropping them", () => {
    expect(isInVocabulary("dans 100 mètres", vocab)).toBe(false);
    expect(findOutOfVocabulary("dans 100 mètres", vocab)).toEqual(["100"]);
    expect(isInVocabulary("tournez à gauche 50%", vocab)).toBe(false);
    expect(findOutOfVocabulary("tournez & continuez", vocab)).toEqual(["&"]);
    expect(isInVocabulary("tournez à gauche €", vocab)).toBe(false);
  });

  it("rejects empty or punctuation-only text", () => {
    expect(isInVocabulary("", vocab)).toBe(false);
    expect(isInVocabulary("   ", vocab)).toBe(false);
    expect(isInVocabulary("...!?", vocab)).toBe(false);
  });

  it("is strict about elisions and hyphens unless compounds are allowed", () => {
    expect(isInVocabulary("tout droit", vocab)).toBe(true);
    expect(isInVocabulary("tout-droit", vocab)).toBe(false);
    expect(isInVocabulary("tout-droit", vocab, { allowCompounds: true })).toBe(true);
    expect(isInVocabulary("rond-point", vocab)).toBe(true); // whole token is a lexicon word
    expect(isInVocabulary("l'itinéraire", vocab)).toBe(true);
    expect(isInVocabulary("l'avenue", vocab)).toBe(false);
    expect(isInVocabulary("l'gauche", vocab, { allowCompounds: true })).toBe(true); // l' + gauche
    expect(isInVocabulary("l'inconnu", vocab, { allowCompounds: true })).toBe(false);
  });

  it("accepts a plain array as vocabulary", () => {
    expect(isInVocabulary("Tournez à Gauche", LEXICON)).toBe(true);
    expect(isInVocabulary("tournez ailleurs", ["tournez"])).toBe(false);
  });

  it("normalises and tokenises consistently", () => {
    expect(normalizeWord("  L’Étoile ")).toBe("l'étoile");
    expect(extractWords("Dans 200 m, tournez.")).toEqual(["dans", "200", "m", "tournez"]);
    expect(buildVocabulary(["Gauche", "", "  "]).has("gauche")).toBe(true);
    expect(buildVocabulary(["Gauche", "", "  "]).size).toBe(1);
  });
});

// ---------------------------------------------------------------- fakes

class FakeNative implements SherpaTtsNativeModule {
  contractVersion = SHERPA_TTS_CONTRACT_VERSION;
  vocabulary = LEXICON;
  loads: string[] = [];
  unloads = 0;
  synths: SherpaSynthesizeRequest[] = [];
  cancels = 0;
  synthGate: Promise<void> | null = null;
  failSynth: Error | null = null;
  loadFails: Error | null = null;

  async loadVoice(req: { voiceId: string }) {
    if (this.loadFails) throw this.loadFails;
    this.loads.push(req.voiceId);
    return { sampleRate: 22050, numSpeakers: 1, vocabulary: this.vocabulary };
  }
  async unloadVoice() {
    this.unloads++;
  }
  async synthesizeToFile(req: SherpaSynthesizeRequest) {
    this.synths.push(req);
    if (this.synthGate) await this.synthGate;
    if (this.failSynth) throw this.failSynth;
    return { path: req.outputPath, sampleRate: 22050, durationMs: 1200 };
  }
  async cancel() {
    this.cancels++;
  }
}

class FakeAudio implements AudioPlaybackPort {
  played: { uri: string; volume?: number }[] = [];
  stops = 0;
  failWith: Error | null = null;
  private release: (() => void) | null = null;
  hold = false;

  play(uri: string, options?: { volume?: number }) {
    this.played.push({ uri, volume: options?.volume });
    if (this.failWith) return Promise.reject(this.failWith);
    if (!this.hold) return Promise.resolve();
    return new Promise<void>((resolve) => {
      this.release = resolve;
    });
  }
  async stop() {
    this.stops++;
    this.release?.();
  }
  finish() {
    this.release?.();
  }
}

class FakeClips implements ClipStore {
  removed: string[] = [];
  resets = 0;
  pathFor = (name: string) => `/cache/sherpa-tts/${name}`;
  uriFor = (p: string) => `file://${p}`;
  remove = (p: string) => void this.removed.push(p);
  resetAll = () => void this.resets++;
}

const FR: SherpaVoiceFiles = {
  voiceId: "fr_FR-mls-medium",
  language: "fr-FR",
  modelPath: "/models/fr.onnx",
  tokensPath: "/assets/fr/tokens.txt",
  lexiconPath: "/assets/fr/lexicon.txt",
  speakerId: 7,
};
const EN: SherpaVoiceFiles = { ...FR, voiceId: "en_US-kathleen-medium", language: "en-US", speakerId: 0 };

function utt(text: string, extra: Partial<Utterance> = {}): Utterance {
  return { key: text, text, lang: "fr-FR", priority: "normal", ttlMs: 10_000, ...extra };
}

function make(
  options: {
    native?: FakeNative | null;
    voices?: SherpaVoiceFiles[];
    max?: number;
  } = {}
) {
  const native = options.native === undefined ? new FakeNative() : options.native;
  const audio = new FakeAudio();
  const clips = new FakeClips();
  const voices = options.voices ?? [FR];
  const engine = new SherpaEngine({
    listVoices: async () => voices,
    native,
    audio,
    clips,
    maxCachedClips: options.max,
  });
  return { engine, native, audio, clips };
}

describe("SherpaEngine availability", () => {
  it("is unavailable without the native module", async () => {
    const { engine } = make({ native: null });
    await expect(engine.isAvailable()).resolves.toBe(false);
    await expect(engine.speak(utt("tournez à gauche"))).rejects.toBeInstanceOf(EngineUnavailableError);
  });

  it("is unavailable when the default native lookup finds nothing", async () => {
    const engine = new SherpaEngine({ listVoices: async () => [FR] }); // native option left undefined
    await expect(engine.isAvailable()).resolves.toBe(false);
    const { requireOptionalNativeModule } = jest.requireMock("expo-modules-core");
    expect(requireOptionalNativeModule).toHaveBeenCalledWith("SherpaTts");
  });

  it("is unavailable without any downloaded model", async () => {
    const { engine } = make({ voices: [] });
    await expect(engine.isAvailable()).resolves.toBe(false);
  });

  it("is unavailable when listing voices throws, or the native contract version differs", async () => {
    const throwing = new SherpaEngine({
      listVoices: async () => {
        throw new Error("fs");
      },
      native: new FakeNative(),
    });
    await expect(throwing.isAvailable()).resolves.toBe(false);

    const old = new FakeNative();
    old.contractVersion = SHERPA_TTS_CONTRACT_VERSION + 1;
    await expect(make({ native: old }).engine.isAvailable()).resolves.toBe(false);
  });

  it("is available with the native module and an installed model", async () => {
    await expect(make().engine.isAvailable()).resolves.toBe(true);
  });
});

describe("SherpaEngine speak", () => {
  it("loads the voice, synthesises a WAV in the cache and plays it", async () => {
    const { engine, native, audio, clips } = make();
    await engine.speak(utt("Tournez à gauche", { volume: 0.7, rate: 1.2 }));

    expect(native!.loads).toEqual(["fr_FR-mls-medium"]);
    expect(native!.synths).toHaveLength(1);
    const req = native!.synths[0];
    expect(req.text).toBe("tournez à gauche");
    expect(req.speakerId).toBe(7);
    expect(req.speed).toBeCloseTo(1.2);
    expect(req.outputPath).toMatch(/^\/cache\/sherpa-tts\/fr_FR-mls-medium-[0-9a-f]{16}\.wav$/);
    expect(audio.played).toEqual([{ uri: `file://${req.outputPath}`, volume: 0.7 }]);
    expect(clips.resets).toBe(1);
  });

  it("reuses the cached clip for a repeated phrase and loads the model once", async () => {
    const { engine, native, audio } = make();
    await engine.speak(utt("tournez à gauche"));
    await engine.speak(utt("Tournez à gauche!"));
    expect(native!.synths).toHaveLength(2); // punctuation changes the text: different clip
    await engine.speak(utt("tournez à gauche"));
    expect(native!.synths).toHaveLength(2);
    expect(native!.loads).toHaveLength(1);
    expect(audio.played).toHaveLength(3);
  });

  it("synthesises again for another speed", async () => {
    const { engine, native } = make();
    await engine.speak(utt("tournez à gauche"));
    await engine.speak(utt("tournez à gauche", { rate: 1.5 }));
    expect(native!.synths.map((s) => s.speed)).toEqual([1, 1.5]);
  });

  it("clamps the speed", async () => {
    const { engine, native } = make();
    await engine.speak(utt("tournez à gauche", { rate: 9 }));
    await engine.speak(utt("tournez à droite", { rate: 0.01 }));
    expect(native!.synths.map((s) => s.speed)).toEqual([2, 0.5]);
  });

  it("throws OutOfVocabularyError (an EngineUnsupportedError) without synthesising", async () => {
    const { engine, native, audio } = make();
    const err = await engine.speak(utt("tournez à gauche rue Gambetta")).catch((e) => e);
    expect(err).toBeInstanceOf(OutOfVocabularyError);
    expect(err).toBeInstanceOf(EngineUnsupportedError);
    expect(err.words).toEqual(["rue", "gambetta"]);
    expect(native!.synths).toHaveLength(0);
    expect(audio.played).toHaveLength(0);
  });

  it("throws VoiceNotInstalledError when no voice matches the language", async () => {
    const { engine } = make();
    const err = await engine.speak(utt("turn left", { lang: "en-US" })).catch((e) => e);
    expect(err).toBeInstanceOf(VoiceNotInstalledError);
    expect(err).toBeInstanceOf(EngineUnsupportedError);
  });

  it("selects the voice by language and utt.voiceId, switching the loaded model", async () => {
    const { engine, native } = make({ voices: [FR, EN] });
    await engine.speak(utt("tournez à gauche"));
    await engine.speak(utt("tournez à droite", { lang: "en-US" }));
    await engine.speak(utt("gauche", { voiceId: "fr_FR-mls-medium" }));
    expect(native!.loads).toEqual(["fr_FR-mls-medium", "en_US-kathleen-medium", "fr_FR-mls-medium"]);
    expect(native!.unloads).toBe(2);
    expect(native!.synths.map((s) => s.speakerId)).toEqual([7, 0, 7]);
  });

  it("fails clearly when the native module returns no vocabulary", async () => {
    const native = new FakeNative();
    native.vocabulary = [];
    const { engine } = make({ native });
    await expect(engine.speak(utt("tournez"))).rejects.toThrow(/no vocabulary/);
  });

  it("propagates synthesis and model-load errors (so VoiceQueue can fall back)", async () => {
    const native = new FakeNative();
    native.failSynth = new Error("ERR_SYNTHESIS");
    await expect(make({ native }).engine.speak(utt("tournez"))).rejects.toThrow("ERR_SYNTHESIS");

    const broken = new FakeNative();
    broken.loadFails = new Error("ERR_MODEL_LOAD");
    await expect(make({ native: broken }).engine.speak(utt("tournez"))).rejects.toThrow("ERR_MODEL_LOAD");
  });

  it("forgets a clip whose playback failed and re-synthesises it next time", async () => {
    const { engine, native, audio, clips } = make();
    audio.failWith = new Error("file purged");
    await expect(engine.speak(utt("tournez"))).rejects.toThrow("file purged");
    expect(clips.removed).toHaveLength(1);
    audio.failWith = null;
    await engine.speak(utt("tournez"));
    expect(native!.synths).toHaveLength(2);
  });

  it("evicts old clips beyond maxCachedClips and deletes their files", async () => {
    const { engine, clips } = make({ max: 2 });
    await engine.speak(utt("tournez"));
    await engine.speak(utt("gauche"));
    expect(clips.removed).toEqual([]);
    await engine.speak(utt("droite"));
    expect(clips.removed).toHaveLength(1);
    expect(clips.removed[0]).toMatch(/fr_FR-mls-medium-/);
  });
});

describe("SherpaEngine stop", () => {
  it("stops playback and cancels native synthesis", async () => {
    const { engine, native, audio } = make();
    audio.hold = true;
    const p = engine.speak(utt("tournez à gauche"));
    await flush();
    expect(audio.played).toHaveLength(1);
    await engine.stop();
    await expect(p).resolves.toBeUndefined();
    expect(native!.cancels).toBe(1);
    expect(audio.stops).toBe(1);
  });

  it("does not play a clip that finished synthesising after stop()", async () => {
    const native = new FakeNative();
    let open!: () => void;
    native.synthGate = new Promise<void>((r) => (open = r));
    const { engine, audio } = make({ native });
    const p = engine.speak(utt("tournez à gauche"));
    await flush();
    expect(native.synths).toHaveLength(1);
    await engine.stop();
    open();
    await expect(p).resolves.toBeUndefined();
    expect(audio.played).toHaveLength(0);
  });

  it("swallows the cancellation error of an aborted synthesis", async () => {
    const native = new FakeNative();
    let open!: () => void;
    native.synthGate = new Promise<void>((r) => (open = r));
    native.failSynth = new Error("ERR_CANCELLED");
    const { engine, audio } = make({ native });
    const p = engine.speak(utt("tournez à gauche"));
    await flush();
    await engine.stop();
    open();
    await expect(p).resolves.toBeUndefined();
    expect(audio.played).toHaveLength(0);
  });

  it("release() unloads the model and deletes the cached clips", async () => {
    const { engine, native, clips } = make();
    await engine.speak(utt("tournez"));
    await engine.release();
    expect(native!.unloads).toBe(1);
    expect(clips.removed).toHaveLength(1);
  });

  it("warmUp() preloads the model and reports failures as false", async () => {
    const { engine, native } = make();
    await expect(engine.warmUp("fr-FR")).resolves.toBe(true);
    expect(native!.loads).toEqual(["fr_FR-mls-medium"]);
    await expect(engine.warmUp("de-DE")).resolves.toBe(false);
  });
});

describe("SherpaEngine + VoiceQueue", () => {
  function fallbackEngine() {
    const spoken: string[] = [];
    const engine: SpeechEngine = {
      id: "fallback",
      isAvailable: async () => true,
      speak: async (u) => void spoken.push(u.text),
      stop: async () => undefined,
    };
    return { engine, spoken };
  }

  it("speaks in-vocabulary text offline and sends street names to the fallback", async () => {
    const { engine } = make();
    const fb = fallbackEngine();
    const errors: EngineErrorEvent[] = [];
    const queue = new VoiceQueue({
      primary: engine,
      fallback: fb.engine,
      onEngineError: (e) => errors.push(e),
    });
    queue.enqueue(utt("Tournez à gauche", { key: "a" }));
    queue.enqueue(utt("Tournez à gauche rue Gambetta", { key: "b" }));
    queue.enqueue(utt("Continuez tout droit", { key: "c" }));
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));

    expect(fb.spoken).toEqual(["Tournez à gauche rue Gambetta"]);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({
      engineId: "sherpa-onnx",
      phase: "speak",
      willFallback: true,
      expected: true,
    });
    expect(errors[0].error).toBeInstanceOf(OutOfVocabularyError);
  });

  it("falls back for everything when the native module is missing", async () => {
    const { engine } = make({ native: null });
    const fb = fallbackEngine();
    const queue = new VoiceQueue({ primary: engine, fallback: fb.engine });
    queue.enqueue(utt("Tournez à gauche"));
    await new Promise((r) => setImmediate(r));
    expect(fb.spoken).toEqual(["Tournez à gauche"]);
  });
});

describe("installedToVoiceFiles", () => {
  it("maps installed voices to native paths and skips voices without sidecar files", () => {
    const mls = VOICE_CATALOG.find((v) => v.id === "fr_FR-mls-medium")!;
    const kathleen = VOICE_CATALOG.find((v) => v.id === "en_US-kathleen-medium")!;
    const files = installedToVoiceFiles(
      [
        { id: mls.id, entry: mls, uri: "file:///data/voice-models/fr_FR-mls-medium.onnx", sizeBytes: 1 },
        { id: kathleen.id, entry: kathleen, uri: "file:///data/voice-models/k.onnx", sizeBytes: 1 },
      ],
      (id) => (id === mls.id ? { tokensPath: "/a/tokens.txt", lexiconPath: "/a/lexicon.txt" } : null)
    );
    expect(files).toEqual([
      {
        voiceId: "fr_FR-mls-medium",
        language: "fr-FR",
        modelPath: "/data/voice-models/fr_FR-mls-medium.onnx",
        tokensPath: "/a/tokens.txt",
        lexiconPath: "/a/lexicon.txt",
        speakerId: 0, // catalog speaker not chosen yet: defaults to 0
      },
    ]);
  });
});

describe("createExpoAudioPlayback (expo-audio adapter)", () => {
  function fakeAudioModule() {
    const listeners: ((s: { didJustFinish?: boolean; error?: unknown }) => void)[] = [];
    const player = {
      volume: 1,
      played: 0,
      paused: 0,
      released: 0,
      removed: 0,
      subRemoved: 0,
      play() {
        this.played++;
      },
      pause() {
        this.paused++;
      },
      remove() {
        this.removed++;
      },
      release() {
        this.released++;
      },
      addListener(_e: "playbackStatusUpdate", l: (s: { didJustFinish?: boolean; error?: unknown }) => void) {
        listeners.push(l);
        return {
          remove: () => {
            player.subRemoved++;
          },
        };
      },
    };
    const module = {
      modes: [] as Record<string, unknown>[],
      sources: [] as { uri: string }[],
      setAudioModeAsync: async (m: Record<string, unknown>) => void module.modes.push(m),
      createAudioPlayer: (source: { uri: string }) => {
        module.sources.push(source);
        return player;
      },
    };
    return { module, player, emit: (s: { didJustFinish?: boolean; error?: unknown }) => listeners.forEach((l) => l(s)) };
  }

  it("ducks other audio, plays the file and resolves when it finishes", async () => {
    const { module, player, emit } = fakeAudioModule();
    const playback = createExpoAudioPlayback({ audio: module });
    const p = playback.play("file:///cache/a.wav", { volume: 0.5 });
    await flush();

    expect(module.modes[0]).toMatchObject({
      interruptionMode: "duckOthers",
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      allowsRecording: false,
    });
    expect(module.sources).toEqual([{ uri: "file:///cache/a.wav" }]);
    expect(player.volume).toBe(0.5);
    expect(player.played).toBe(1);

    emit({ didJustFinish: false });
    emit({ didJustFinish: true });
    await expect(p).resolves.toBeUndefined();
    expect(player.released).toBe(1);
    expect(player.subRemoved).toBe(1);
  });

  it("can disable background playback", async () => {
    const { module, emit } = fakeAudioModule();
    const playback = createExpoAudioPlayback({ audio: module, shouldPlayInBackground: false });
    const p = playback.play("file:///a.wav");
    await flush();
    emit({ didJustFinish: true });
    await p;
    expect(module.modes[0].shouldPlayInBackground).toBe(false);
  });

  it("rejects when the player reports an error", async () => {
    const { module, emit } = fakeAudioModule();
    const playback = createExpoAudioPlayback({ audio: module });
    const p = playback.play("file:///a.wav");
    await flush();
    emit({ error: "decoder failed" });
    await expect(p).rejects.toThrow("decoder failed");
  });

  it("stop() settles the pending play() and releases the player", async () => {
    const { module, player } = fakeAudioModule();
    const playback = createExpoAudioPlayback({ audio: module });
    const p = playback.play("file:///a.wav");
    await flush();
    await playback.stop();
    await expect(p).resolves.toBeUndefined();
    expect(player.paused).toBe(1);
    expect(player.released).toBe(1);
  });

  it("does not start a clip when stop() arrives while the audio mode is being set", async () => {
    const { module, player } = fakeAudioModule();
    const playback = createExpoAudioPlayback({ audio: module });
    const p = playback.play("file:///a.wav");
    await playback.stop();
    await p;
    expect(player.played).toBe(0);
  });

  it("still plays when setAudioModeAsync fails", async () => {
    const { module, player, emit } = fakeAudioModule();
    module.setAudioModeAsync = async () => {
      throw new Error("mode");
    };
    const playback = createExpoAudioPlayback({ audio: module });
    const p = playback.play("file:///a.wav");
    await flush();
    expect(player.played).toBe(1);
    emit({ didJustFinish: true });
    await p;
  });

  it("falls back to remove() when the player has no release()", async () => {
    const { module, player, emit } = fakeAudioModule();
    (player as { release?: () => void }).release = undefined;
    const playback = createExpoAudioPlayback({ audio: module });
    const p = playback.play("file:///a.wav");
    await flush();
    emit({ didJustFinish: true });
    await p;
    expect(player.removed).toBe(1);
  });
});
