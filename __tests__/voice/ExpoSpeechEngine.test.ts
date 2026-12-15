import type { SpeechOptions, Voice } from "expo-speech";
import {
  ExpoSpeechEngine,
  pickBestVoice,
  voiceScore,
  type SpeechPort,
} from "@/lib/voice/ExpoSpeechEngine";
import type { Utterance } from "@/lib/voice/types";

// The engine imports the real module for its default port; keep native code out of jest.
jest.mock("expo-speech", () => ({
  speak: jest.fn(),
  stop: jest.fn(async () => undefined),
  getAvailableVoicesAsync: jest.fn(async () => []),
}));

const voices: Voice[] = [
  { identifier: "fr-ca-default", name: "Amelie", language: "fr-CA", quality: "Default" } as Voice,
  { identifier: "fr-fr-default", name: "Thomas", language: "fr-FR", quality: "Default" } as Voice,
  { identifier: "fr-fr-enhanced", name: "Audrey", language: "fr-FR", quality: "Enhanced" } as Voice,
  { identifier: "en-us-default", name: "Samantha", language: "en-US", quality: "Default" } as Voice,
  { identifier: "en_GB_neural", name: "Daniel Neural", language: "en_GB", quality: "Default" } as Voice,
];

function utt(extra: Partial<Utterance> = {}): Utterance {
  return { key: "k", text: "Tournez à gauche", lang: "fr-FR", priority: "normal", ttlMs: 5000, ...extra };
}

class FakeSpeech implements SpeechPort {
  calls: { text: string; options: SpeechOptions }[] = [];
  voicesCalls = 0;
  stopCalls = 0;
  voicesResult: Voice[] | Error = voices;
  /** What to do when speak() is called. */
  onSpeak: (options: SpeechOptions) => void = () => undefined;

  speak(text: string, options: SpeechOptions = {}) {
    this.calls.push({ text, options });
    this.onSpeak(options);
  }
  async stop() {
    this.stopCalls++;
  }
  async getAvailableVoicesAsync() {
    this.voicesCalls++;
    if (this.voicesResult instanceof Error) throw this.voicesResult;
    return this.voicesResult;
  }
}

describe("voice selection", () => {
  it("scores enhanced / premium / neural voices first, like navSpeech", () => {
    expect(voiceScore({ quality: "Enhanced" as Voice["quality"], name: "x" })).toBe(0);
    expect(voiceScore({ quality: "Default" as Voice["quality"], name: "Premium Anna" })).toBe(0);
    expect(voiceScore({ quality: "Default" as Voice["quality"], name: "Bob" })).toBe(1);
    expect(voiceScore({ quality: "" as Voice["quality"], name: "Bob" })).toBe(2);
  });

  it("prefers the exact locale, then quality", () => {
    expect(pickBestVoice(voices, "fr-FR")?.identifier).toBe("fr-fr-enhanced");
    expect(pickBestVoice(voices, "fr_FR")?.identifier).toBe("fr-fr-enhanced");
    expect(pickBestVoice(voices, "fr-CA")?.identifier).toBe("fr-ca-default");
  });

  it("falls back to any voice of the language and then to null", () => {
    expect(pickBestVoice(voices, "fr-BE")?.identifier).toBe("fr-fr-enhanced");
    expect(pickBestVoice(voices, "en-AU")?.identifier).toBe("en_GB_neural");
    expect(pickBestVoice(voices, "de-DE")).toBeNull();
    expect(pickBestVoice([], "fr-FR")).toBeNull();
  });
});

describe("ExpoSpeechEngine", () => {
  it("speaks with the best voice, a separate iOS audio session and resolves on onDone", async () => {
    const speech = new FakeSpeech();
    speech.onSpeak = (o) => setTimeout(() => (o.onDone as () => void)(), 0);
    const engine = new ExpoSpeechEngine({ speech });
    await engine.speak(utt({ rate: 1.1, volume: 0.8 }));

    expect(speech.calls).toHaveLength(1);
    expect(speech.calls[0].text).toBe("Tournez à gauche");
    expect(speech.calls[0].options).toMatchObject({
      language: "fr-FR",
      voice: "fr-fr-enhanced",
      rate: 1.1,
      pitch: 1,
      volume: 0.8,
      useApplicationAudioSession: false,
    });
  });

  it("can opt back into the application audio session", async () => {
    const speech = new FakeSpeech();
    speech.onSpeak = (o) => (o.onDone as () => void)();
    const engine = new ExpoSpeechEngine({ speech, useApplicationAudioSession: true, defaultRate: 0.9 });
    await engine.speak(utt());
    expect(speech.calls[0].options).toMatchObject({ useApplicationAudioSession: true, rate: 0.9 });
  });

  it("resolves on onStopped", async () => {
    const speech = new FakeSpeech();
    speech.onSpeak = (o) => (o.onStopped as () => void)();
    await expect(new ExpoSpeechEngine({ speech }).speak(utt())).resolves.toBeUndefined();
  });

  it("rejects on onError so VoiceQueue can report it", async () => {
    const speech = new FakeSpeech();
    speech.onSpeak = (o) => (o.onError as (e: Error) => void)(new Error("tts engine crashed"));
    await expect(new ExpoSpeechEngine({ speech }).speak(utt())).rejects.toThrow("tts engine crashed");
  });

  it("rejects when speak() throws synchronously", async () => {
    const speech = new FakeSpeech();
    speech.onSpeak = () => {
      throw new Error("bad options");
    };
    await expect(new ExpoSpeechEngine({ speech }).speak(utt())).rejects.toThrow("bad options");
  });

  it("stop() stops the native speech and settles a pending speak() even without a callback", async () => {
    const speech = new FakeSpeech(); // never calls any callback
    const engine = new ExpoSpeechEngine({ speech });
    const p = engine.speak(utt());
    await new Promise((r) => setImmediate(r));
    expect(speech.calls).toHaveLength(1);
    await engine.stop();
    await expect(p).resolves.toBeUndefined();
    expect(speech.stopCalls).toBe(1);
  });

  it("stays silent when stop() arrives while the voice list is still loading", async () => {
    const speech = new FakeSpeech();
    const engine = new ExpoSpeechEngine({ speech });
    const p = engine.speak(utt());
    await engine.stop(); // before the voices promise resolved
    await p;
    expect(speech.calls).toHaveLength(0);
  });

  it("only honours utt.voiceId when it is an installed system voice", async () => {
    const speech = new FakeSpeech();
    speech.onSpeak = (o) => (o.onDone as () => void)();
    const engine = new ExpoSpeechEngine({ speech });
    await engine.speak(utt({ voiceId: "fr-fr-default" }));
    await engine.speak(utt({ voiceId: "fr_FR-mls-medium" })); // a Piper id meant for another engine
    expect(speech.calls[0].options.voice).toBe("fr-fr-default");
    expect(speech.calls[1].options.voice).toBe("fr-fr-enhanced");
  });

  it("loads the voice list once and picks per language", async () => {
    const speech = new FakeSpeech();
    speech.onSpeak = (o) => (o.onDone as () => void)();
    const engine = new ExpoSpeechEngine({ speech });
    await engine.speak(utt());
    await engine.speak(utt({ lang: "en-US", text: "Turn left" }));
    await engine.speak(utt());
    expect(speech.voicesCalls).toBe(1);
    expect(speech.calls.map((c) => c.options.voice)).toEqual([
      "fr-fr-enhanced",
      "en-us-default",
      "fr-fr-enhanced",
    ]);
  });

  it("still speaks (by language only) when the voice list cannot be read, and retries it later", async () => {
    const speech = new FakeSpeech();
    speech.voicesResult = new Error("no tts service");
    speech.onSpeak = (o) => (o.onDone as () => void)();
    const engine = new ExpoSpeechEngine({ speech });
    await expect(engine.isAvailable()).resolves.toBe(false);
    await engine.speak(utt());
    expect(speech.calls[0].options.voice).toBeUndefined();
    expect(speech.calls[0].options.language).toBe("fr-FR");

    speech.voicesResult = voices;
    await expect(engine.isAvailable()).resolves.toBe(true);
  });
});
