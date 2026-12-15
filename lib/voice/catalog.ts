/**
 * Catalog of offline voices Quick Serve may offer.
 *
 * Only voices whose training data and base model are commercially usable are
 * listed. Do NOT add: fr_FR siwis / upmc / gilles / mls_1840 / tom, any MMS
 * voice, en_US lessac / ryan, en_US kathleen-low (its MODEL_CARD says "Finetuned
 * from U.S. English Ryan voice"). See FORBIDDEN_VOICE_NAMES and the catalog tests.
 *
 * `url` and `sha256` are null on purpose: the models are not hosted yet. Never fill
 * them in with a guess; ModelManager refuses to download an entry until both
 * exist (see `isDownloadable`).
 *
 * Facts below were read on 2026-12-15 from
 *   https://huggingface.co/rhasspy/piper-voices  (directory listings + MODEL_CARD files)
 * Sizes are the sizes of the upstream fp32 `.onnx` file as displayed by Hugging
 * Face (decimal MB, rounded to 0.1 MB), hence `sizeIsApproximate: true`. The file
 * that will actually be hosted (possibly int8 / fp16, repackaged) will have
 * another size: replace `sizeBytes` with the exact size of the hosted file together
 * with `url` and `sha256`.
 */

export type VoiceQuality = "x_low" | "low" | "medium" | "high";
export type VoiceGender = "female" | "male" | "mixed" | "unknown";

export interface VoiceLicense {
  name: string;
  url: string;
  attributionRequired: boolean;
  commercialUse: boolean;
}

export interface VoiceCatalogEntry {
  /** Piper voice name, also used as the file name stem on disk. */
  id: string;
  /** BCP 47 */
  language: string;
  gender: VoiceGender;
  label: string;
  /** Bytes. null when unknown. */
  sizeBytes: number | null;
  /** True while `sizeBytes` comes from a rounded display value. */
  sizeIsApproximate: boolean;
  quality: VoiceQuality;
  license: VoiceLicense;
  /** Extra licensing remarks a human must read before shipping. */
  licenseNote?: string;
  /** Where the weights come from (training data, base model). */
  baseModel: string;
  /** Path of the voice inside rhasspy/piper-voices on Hugging Face (provenance only). */
  upstreamPath: string;
  /** Credit line used by `licensesNotice()`. */
  attribution: string;
  /**
   * Multi-speaker models: speaker id to use. null = not chosen yet (must be picked
   * by ear before shipping); single-speaker models use 0.
   */
  speakerId: number | null;
  /** Where the hosted model file is downloaded from. null = not hosted yet. */
  url: string | null;
  /** Lowercase hex SHA-256 of the hosted file. null = not hosted yet. */
  sha256: string | null;
}

const CC_BY_4: VoiceLicense = {
  name: "CC BY 4.0",
  url: "https://creativecommons.org/licenses/by/4.0/",
  attributionRequired: true,
  commercialUse: true,
};

const CC0: VoiceLicense = {
  name: "CC0 1.0",
  url: "https://creativecommons.org/publicdomain/zero/1.0/",
  attributionRequired: false,
  commercialUse: true,
};

export const VOICE_CATALOG: readonly VoiceCatalogEntry[] = [
  {
    id: "fr_FR-mls-medium",
    language: "fr-FR",
    // 125 speakers (MODEL_CARD): male and female voices.
    gender: "mixed",
    label: "Français (MLS, multi-locuteurs)",
    // Hugging Face shows "76.7 MB" for fr/fr_FR/mls/medium/fr_FR-mls-medium.onnx.
    sizeBytes: 76_700_000,
    sizeIsApproximate: true,
    quality: "medium",
    license: CC_BY_4,
    baseModel:
      "Trained from scratch (MODEL_CARD) on Multilingual LibriSpeech French, https://openslr.org/94/, CC BY 4.0.",
    upstreamPath: "fr/fr_FR/mls/medium",
    attribution:
      "Piper voice fr_FR-mls-medium, trained on the Multilingual LibriSpeech corpus (https://openslr.org/94/)",
    speakerId: null,
    url: null,
    sha256: null,
  },
  {
    id: "en_US-kathleen-medium",
    language: "en-US",
    // Not stated in the MODEL_CARD; inferred from the voice name. Check by ear.
    gender: "female",
    label: "English US (Kathleen)",
    // Hugging Face shows "63.2 MB" for en/en_US/kathleen/medium/en_US-kathleen-medium.onnx.
    sizeBytes: 63_200_000,
    sizeIsApproximate: true,
    quality: "medium",
    license: {
      ...CC0,
      // The voice's own data is CC0, but see licenseNote: be conservative.
      attributionRequired: true,
    },
    licenseNote:
      "MODEL_CARD says License: CC0, but also 'Finetuned from the U.S. English hifi_tts_92 base model', whose training data is CC BY 4.0. Attribution is therefore requested here as a precaution; have counsel confirm before shipping. MODEL_CARD also says 'requires Piper 1.5 or higher': compatibility with the sherpa-onnx export path is unverified.",
    baseModel:
      "Fine-tuned (MRD and SDP) from en_US-hifi_tts_92-medium (NVIDIA Hi-Fi TTS, CC BY 4.0). Dataset: github.com/OHF-Voice/voice-datasets (CC0).",
    upstreamPath: "en/en_US/kathleen/medium",
    attribution:
      "Piper voice en_US-kathleen-medium (dataset: OHF-Voice/voice-datasets, CC0), fine-tuned from en_US-hifi_tts_92-medium, itself trained on the Hi-Fi Multi-Speaker English TTS Dataset by NVIDIA Corporation (https://www.openslr.org/109/)",
    speakerId: 0,
    url: null,
    sha256: null,
  },
  {
    id: "en_US-hifi_tts_92-medium",
    language: "en-US",
    // Hi-Fi TTS speaker 92 ("Cori Samuel" per MODEL_CARD); gender inferred from the name.
    gender: "female",
    label: "English US (Hi-Fi TTS 92)",
    // Hugging Face shows "63.2 MB" for en/en_US/hifi_tts_92/medium/en_US-hifi_tts_92-medium.onnx.
    sizeBytes: 63_200_000,
    sizeIsApproximate: true,
    quality: "medium",
    license: CC_BY_4,
    licenseNote:
      "MODEL_CARD says 'Requires Piper 1.5 or higher': compatibility with the sherpa-onnx export path is unverified.",
    baseModel:
      "Trained from scratch (MRD and SDP, MODEL_CARD) on the Hi-Fi Multi-Speaker English TTS Dataset, NVIDIA Corporation, https://www.openslr.org/109/, CC BY 4.0 (reader 92, clean subset, LibriVox audiobooks).",
    upstreamPath: "en/en_US/hifi_tts_92/medium",
    attribution:
      "Piper voice en_US-hifi_tts_92-medium, trained on the Hi-Fi Multi-Speaker English TTS Dataset by NVIDIA Corporation (https://www.openslr.org/109/)",
    speakerId: 0,
    url: null,
    sha256: null,
  },
];

/**
 * Voice *names* (the middle part of `<lang>-<name>-<quality>`) that must never be
 * offered. Used by the catalog tests and by `findVoice`.
 */
export const FORBIDDEN_VOICE_NAMES: readonly string[] = [
  "siwis",
  "upmc", // license not verified: excluded
  "gilles",
  "mls_1840",
  "tom",
  "mms",
  "lessac",
  "ryan",
];

/** Ids that are forbidden as a whole although their voice name is otherwise fine. */
export const FORBIDDEN_VOICE_IDS: readonly string[] = [
  "en_US-kathleen-low", // fine-tuned from Ryan
];

export function isForbiddenVoiceId(id: string): boolean {
  if (FORBIDDEN_VOICE_IDS.includes(id)) return true;
  const parts = id.split("-");
  const name = parts.length >= 3 ? parts.slice(1, -1).join("-") : id;
  return FORBIDDEN_VOICE_NAMES.includes(name);
}

export function findVoice(
  id: string,
  catalog: readonly VoiceCatalogEntry[] = VOICE_CATALOG
): VoiceCatalogEntry | null {
  if (isForbiddenVoiceId(id)) return null;
  return catalog.find((v) => v.id === id) ?? null;
}

export function voicesForLanguage(
  language: string,
  catalog: readonly VoiceCatalogEntry[] = VOICE_CATALOG
): VoiceCatalogEntry[] {
  const primary = language.replace(/_/g, "-").toLowerCase().split("-")[0];
  return catalog.filter((v) => v.language.toLowerCase().split("-")[0] === primary);
}

const SHA256_HEX = /^[0-9a-f]{64}$/i;

/**
 * An entry can be downloaded only when it is hosted (url), verifiable (a valid
 * SHA-256), sized (needed for the free-space check) and commercially usable.
 */
export function isDownloadable(entry: VoiceCatalogEntry): boolean {
  return (
    typeof entry.url === "string" &&
    entry.url.length > 0 &&
    typeof entry.sha256 === "string" &&
    SHA256_HEX.test(entry.sha256) &&
    typeof entry.sizeBytes === "number" &&
    entry.sizeBytes > 0 &&
    entry.license.commercialUse &&
    !isForbiddenVoiceId(entry.id)
  );
}

/**
 * Attribution text for the "Licenses" screen of the app. Lists every voice whose
 * license requires attribution (CC BY and the precautionary kathleen case).
 */
export function licensesNotice(
  options: {
    entries?: readonly VoiceCatalogEntry[];
    language?: "en" | "fr";
  } = {}
): string {
  const entries = options.entries ?? VOICE_CATALOG;
  const fr = options.language === "fr";
  const credited = entries.filter((e) => e.license.attributionRequired);
  if (credited.length === 0) return "";
  const header = fr
    ? "Voix de synthèse vocale hors ligne"
    : "Offline text-to-speech voices";
  const intro = fr
    ? "Les voix suivantes sont utilisées sous licence Creative Commons. Les modèles sont exécutés sur l'appareil avec le moteur sherpa-onnx (Apache-2.0)."
    : "The following voices are used under Creative Commons licenses. The models run on the device with the sherpa-onnx engine (Apache-2.0).";
  const lines = credited.map(
    (e) =>
      `- ${e.attribution}. ${fr ? "Licence" : "License"}: ${e.license.name} (${e.license.url}).`
  );
  return [header, "", intro, "", ...lines].join("\n");
}
