import { createGuidanceVoice, GUIDANCE_POLICY } from "@/lib/voice/navVoice";
import type { SpeechEngine, Utterance } from "@/lib/voice/types";
import { VoiceQueue } from "@/lib/voice/VoiceQueue";

const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

describe("createGuidanceVoice (policy)", () => {
  const make = () => {
    const enqueue = jest.fn();
    const clear = jest.fn();
    const voice = createGuidanceVoice({ enqueue, clear } as never, () => 1000);
    const last = (): Utterance => enqueue.mock.calls[enqueue.mock.calls.length - 1][0];
    return { voice, enqueue, clear, last };
  };

  it("ignores blank text", () => {
    const { voice, enqueue } = make();
    voice.speak("   ");
    expect(enqueue).not.toHaveBeenCalled();
  });

  it.each(["alert", "pre", "arrive", "cue"] as const)(
    "applies the %s priority and expiry",
    (kind) => {
      const { voice, last } = make();
      voice.speak("Tournez à droite", { kind });
      expect(last().priority).toBe(GUIDANCE_POLICY[kind].priority);
      expect(last().ttlMs).toBe(GUIDANCE_POLICY[kind].ttlMs);
    }
  );

  it("gives the last-moment warning a short life, so it is never read after the turn", () => {
    expect(GUIDANCE_POLICY.pre.ttlMs).toBeLessThan(GUIDANCE_POLICY.alert.ttlMs);
  });

  it("defaults to French and passes the chosen voice", () => {
    const { voice, last } = make();
    voice.speak("Bonjour", { voiceId: "com.apple.voice.premium.fr-FR.Amelie" });
    expect(last().lang).toBe("fr-FR");
    expect(last().voiceId).toBe("com.apple.voice.premium.fr-FR.Amelie");
  });

  it("gives identical texts distinct keys but the same dedupe key", () => {
    const { voice, enqueue } = make();
    voice.speak("Continuez tout droit");
    voice.speak("Continuez tout droit");
    const [a, b] = enqueue.mock.calls.map((c) => c[0] as Utterance);
    expect(a.key).not.toBe(b.key);
    expect(a.dedupeKey).toBe(b.dedupeKey);
  });

  it("clears the queue on stop", () => {
    const { voice, clear } = make();
    voice.stop();
    expect(clear).toHaveBeenCalledTimes(1);
  });
});

describe("with the real VoiceQueue", () => {
  const fakeEngine = () => {
    const spoken: string[] = [];
    const releases: Array<() => void> = [];
    const engine: SpeechEngine = {
      id: "fake",
      isAvailable: async () => true,
      speak: (utt) =>
        new Promise<void>((resolve) => {
          spoken.push(utt.text);
          releases.push(resolve);
        }),
      stop: async () => {
        releases.splice(0).forEach((r) => r());
      },
    };
    return { engine, spoken, finishCurrent: () => releases.shift()?.() };
  };

  it("speaks two announcements one after the other without cutting the first", async () => {
    const { engine, spoken, finishCurrent } = fakeEngine();
    const voice = createGuidanceVoice(new VoiceQueue({ primary: engine }));
    voice.speak("Dans 150 mètres, tournez à gauche", { kind: "alert" });
    voice.speak("Vous êtes arrivé", { kind: "cue" });
    await flush();
    expect(spoken).toEqual(["Dans 150 mètres, tournez à gauche"]);
    finishCurrent();
    await flush();
    expect(spoken).toEqual(["Dans 150 mètres, tournez à gauche", "Vous êtes arrivé"]);
  });

  it("does not repeat the same sentence right away", async () => {
    const { engine, spoken, finishCurrent } = fakeEngine();
    const voice = createGuidanceVoice(new VoiceQueue({ primary: engine }));
    voice.speak("Continuez tout droit", { kind: "alert" });
    await flush();
    finishCurrent();
    await flush();
    voice.speak("Continuez tout droit", { kind: "alert" });
    await flush();
    expect(spoken).toEqual(["Continuez tout droit"]);
  });
});
