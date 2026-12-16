import { ExpoSpeechEngine } from "@/lib/voice/ExpoSpeechEngine";
import type { Utterance, UtterancePriority } from "@/lib/voice/types";
import { VoiceQueue } from "@/lib/voice/VoiceQueue";
import { logDev } from "@/lib/logDev";

/** What the courier hears, by kind of announcement. */
export type GuidanceKind = "alert" | "pre" | "arrive" | "cue";

type Policy = { priority: UtterancePriority; ttlMs: number };

/**
 * `ttlMs` is how long an announcement stays worth saying once queued. "Dans
 * 150 mètres" is useless ten seconds later; "Vous êtes arrivé" is not.
 */
export const GUIDANCE_POLICY: Readonly<Record<GuidanceKind, Policy>> = {
  alert: { priority: "normal", ttlMs: 10_000 },
  pre: { priority: "high", ttlMs: 4_000 },
  arrive: { priority: "high", ttlMs: 15_000 },
  cue: { priority: "normal", ttlMs: 10_000 },
};

export type GuidanceVoiceOptions = {
  kind?: GuidanceKind;
  lang?: string;
  voiceId?: string | null;
};

type QueueLike = Pick<VoiceQueue, "enqueue" | "clear">;

export function createGuidanceVoice(queue: QueueLike, now: () => number = Date.now) {
  let sequence = 0;
  return {
    speak(text: string, options: GuidanceVoiceOptions = {}) {
      const trimmed = text.trim();
      if (!trimmed) return;
      const kind = options.kind ?? "cue";
      const policy = GUIDANCE_POLICY[kind];
      const utterance: Utterance = {
        // Unique per call; the queue's dedupe works on the text instead.
        key: `${kind}:${now()}:${sequence++}`,
        dedupeKey: trimmed,
        text: trimmed,
        lang: options.lang || "fr-FR",
        priority: policy.priority,
        ttlMs: policy.ttlMs,
        rate: 1.02,
        voiceId: options.voiceId || undefined,
      };
      queue.enqueue(utterance);
    },
    stop() {
      queue.clear();
    },
  };
}

let shared: ReturnType<typeof createGuidanceVoice> | null = null;
let sharedQueue: VoiceQueue | null = null;

function guidanceVoice() {
  if (!shared) {
    sharedQueue = new VoiceQueue({
      primary: new ExpoSpeechEngine({ defaultRate: 1.02 }),
      onEngineError: (event) => logDev("voice", event.error),
    });
    shared = createGuidanceVoice(sharedQueue);
  }
  return shared;
}

export function speakGuidance(text: string, options?: GuidanceVoiceOptions) {
  guidanceVoice().speak(text, options);
}

export function stopGuidance() {
  // Nothing to stop until something has been spoken.
  shared?.stop();
}
