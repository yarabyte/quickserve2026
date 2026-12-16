import * as Speech from "expo-speech";
import type { Voice } from "expo-speech";
import { stopGuidance } from "@/lib/voice/navVoice";

export type NavSpeechOptions = {
  language?: string;
  voice?: string | null;
  interrupt?: boolean;
};

let lastSpokenAt = 0;
let lastSpokenText = "";
const DEBOUNCE_MS = 400;

export async function listNavVoices(languagePrefix = "fr") {
  try {
    const voices = await Speech.getAvailableVoicesAsync();
    return voices
      .filter((v) =>
        (v.language || "").toLowerCase().startsWith(languagePrefix.toLowerCase())
      )
      .sort((a, b) => {
        const score = (v: Voice) => {
          const q = `${v.quality || ""} ${v.name || ""}`.toLowerCase();
          if (q.includes("enhanced") || q.includes("premium") || q.includes("neural"))
            return 0;
          if (q.includes("default")) return 1;
          return 2;
        };
        return score(a) - score(b) || (a.name || "").localeCompare(b.name || "");
      });
  } catch {
    return [];
  }
}

export async function pickBestNavVoice(
  language: string
): Promise<string | null> {
  const prefix = language.split("-")[0] || "fr";
  const voices = await listNavVoices(prefix);
  const match =
    voices.find((v) =>
      (v.language || "").toLowerCase().startsWith(language.toLowerCase())
    ) || voices[0];
  return match?.identifier ?? null;
}

export function speakNavCue(text: string, options: NavSpeechOptions = {}) {
  const trimmed = text.trim();
  if (!trimmed) return;
  const now = Date.now();
  if (
    trimmed === lastSpokenText &&
    now - lastSpokenAt < DEBOUNCE_MS
  ) {
    return;
  }
  lastSpokenText = trimmed;
  lastSpokenAt = now;

  if (options.interrupt !== false) {
    Speech.stop();
  }
  Speech.speak(trimmed, {
    language: options.language || "fr-FR",
    voice: options.voice || undefined,
    rate: 1.02,
    pitch: 1,
  });
}

export function stopNavSpeech() {
  stopGuidance();
  Speech.stop();
}
