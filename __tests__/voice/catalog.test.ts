import {
  FORBIDDEN_VOICE_IDS,
  FORBIDDEN_VOICE_NAMES,
  VOICE_CATALOG,
  findVoice,
  isDownloadable,
  isForbiddenVoiceId,
  licensesNotice,
  voicesForLanguage,
  type VoiceCatalogEntry,
} from "@/lib/voice/catalog";

const HASH = "a".repeat(64);

function hosted(patch: Partial<VoiceCatalogEntry> = {}): VoiceCatalogEntry {
  return { ...VOICE_CATALOG[0], url: "https://example.test/v.onnx", sha256: HASH, ...patch };
}

describe("voice catalog invariants", () => {
  it("only lists the three vetted voices", () => {
    expect(VOICE_CATALOG.map((v) => v.id).sort()).toEqual([
      "en_US-hifi_tts_92-medium",
      "en_US-kathleen-medium",
      "fr_FR-mls-medium",
    ]);
  });

  it("has unique, well formed ids that match language and quality", () => {
    const ids = VOICE_CATALOG.map((v) => v.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const v of VOICE_CATALOG) {
      const m = v.id.match(/^([a-z]{2})_([A-Z]{2})-(.+)-(x_low|low|medium|high)$/);
      expect(m).not.toBeNull();
      expect(v.language).toBe(`${m![1]}-${m![2]}`);
      expect(v.quality).toBe(m![4]);
    }
  });

  it("never lists a non-commercial, AGPL or GPL voice", () => {
    for (const v of VOICE_CATALOG) {
      expect(v.license.commercialUse).toBe(true);
      expect(v.license.name).not.toMatch(/(^|[\s-])NC\b|AGPL|GPL|non-?commercial/i);
      expect(v.license.url).toMatch(/^https:\/\/creativecommons\.org\//);
    }
  });

  it("never lists a forbidden voice", () => {
    for (const v of VOICE_CATALOG) {
      expect(isForbiddenVoiceId(v.id)).toBe(false);
      expect(FORBIDDEN_VOICE_IDS).not.toContain(v.id);
      const name = v.id.split("-").slice(1, -1).join("-");
      expect(FORBIDDEN_VOICE_NAMES).not.toContain(name);
      expect(v.id).not.toMatch(/siwis|gilles|mls_1840|tom|mms|lessac|ryan|upmc/i);
    }
  });

  it("recognises forbidden ids", () => {
    for (const id of [
      "fr_FR-siwis-low",
      "fr_FR-siwis-medium",
      "fr_FR-gilles-low",
      "fr_FR-mls_1840-low",
      "fr_FR-tom-medium",
      "fr_FR-upmc-medium",
      "en_US-lessac-medium",
      "en_US-ryan-high",
      "en_US-kathleen-low",
      "ar_JO-mms-medium",
    ]) {
      expect(isForbiddenVoiceId(id)).toBe(true);
      expect(findVoice(id)).toBeNull();
    }
    expect(isForbiddenVoiceId("fr_FR-mls-medium")).toBe(false);
    expect(findVoice("fr_FR-mls-medium")?.id).toBe("fr_FR-mls-medium");
    expect(findVoice("fr_FR-mls_1840-low", [hosted({ id: "fr_FR-mls_1840-low" })])).toBeNull();
  });

  it("requires attribution for the CC BY voices", () => {
    for (const v of VOICE_CATALOG) {
      if (/CC BY/.test(v.license.name)) expect(v.license.attributionRequired).toBe(true);
    }
    // kathleen-medium is CC0 but fine-tuned from a CC BY base: attribution kept as a precaution.
    const kathleen = findVoice("en_US-kathleen-medium")!;
    expect(kathleen.license.name).toMatch(/CC0/);
    expect(kathleen.license.attributionRequired).toBe(true);
    expect(kathleen.baseModel).toMatch(/hifi_tts_92/);
    expect(kathleen.licenseNote).toBeTruthy();
  });

  it("documents the provenance of every voice", () => {
    for (const v of VOICE_CATALOG) {
      expect(v.baseModel.length).toBeGreaterThan(20);
      expect(v.upstreamPath).toMatch(/^(fr|en)\/[a-z]{2}_[A-Z]{2}\//);
      expect(v.attribution.length).toBeGreaterThan(10);
    }
  });

  it("only carries sizes that are positive numbers, flagged approximate", () => {
    for (const v of VOICE_CATALOG) {
      if (v.sizeBytes !== null) {
        expect(v.sizeBytes).toBeGreaterThan(0);
        expect(v.sizeIsApproximate).toBe(true);
      }
    }
  });

  it("has no invented hosting data: url and sha256 are null for every entry", () => {
    for (const v of VOICE_CATALOG) {
      expect(v.url).toBeNull();
      expect(v.sha256).toBeNull();
    }
  });

  it("does not leave a multi-speaker voice with a silently chosen speaker", () => {
    const mls = findVoice("fr_FR-mls-medium")!;
    expect(mls.gender).toBe("mixed");
    expect(mls.speakerId).toBeNull();
  });

  it("finds voices by language", () => {
    expect(voicesForLanguage("fr-FR").map((v) => v.id)).toEqual(["fr_FR-mls-medium"]);
    expect(voicesForLanguage("fr").length).toBe(1);
    expect(voicesForLanguage("en_US").length).toBe(2);
    expect(voicesForLanguage("de")).toEqual([]);
  });
});

describe("isDownloadable", () => {
  it("is false for every shipped entry (null url => not downloadable)", () => {
    for (const v of VOICE_CATALOG) expect(isDownloadable(v)).toBe(false);
  });

  it("is false when url is null even if sha256 is present", () => {
    expect(isDownloadable(hosted({ url: null }))).toBe(false);
  });

  it("is false when sha256 is null, empty or not a SHA-256 hex digest", () => {
    expect(isDownloadable(hosted({ sha256: null }))).toBe(false);
    expect(isDownloadable(hosted({ sha256: "" }))).toBe(false);
    expect(isDownloadable(hosted({ sha256: "abc123" }))).toBe(false);
    expect(isDownloadable(hosted({ sha256: "g".repeat(64) }))).toBe(false);
  });

  it("is false without a size (needed for the free-space check) or an empty url", () => {
    expect(isDownloadable(hosted({ sizeBytes: null }))).toBe(false);
    expect(isDownloadable(hosted({ sizeBytes: 0 }))).toBe(false);
    expect(isDownloadable(hosted({ url: "" }))).toBe(false);
  });

  it("is false for a non-commercial license or a forbidden voice", () => {
    expect(
      isDownloadable(hosted({ license: { ...VOICE_CATALOG[0].license, commercialUse: false } }))
    ).toBe(false);
    expect(isDownloadable(hosted({ id: "fr_FR-siwis-low" }))).toBe(false);
  });

  it("is true once url, sha256 and size are all present", () => {
    expect(isDownloadable(hosted())).toBe(true);
    expect(isDownloadable(hosted({ sha256: "A".repeat(64) }))).toBe(true);
  });
});

describe("licensesNotice", () => {
  it("credits every CC BY voice with its license and link", () => {
    const text = licensesNotice();
    expect(text).toContain("fr_FR-mls-medium");
    expect(text).toContain("https://openslr.org/94/");
    expect(text).toContain("en_US-hifi_tts_92-medium");
    expect(text).toContain("NVIDIA Corporation");
    expect(text).toContain("https://creativecommons.org/licenses/by/4.0/");
    expect(text).toContain("CC BY 4.0");
    expect(text).toContain("en_US-kathleen-medium");
  });

  it("can be limited to some entries and localised", () => {
    const only = licensesNotice({ entries: [findVoice("fr_FR-mls-medium")!], language: "fr" });
    expect(only).toContain("Voix de synthèse vocale hors ligne");
    expect(only).toContain("Licence: CC BY 4.0");
    expect(only).not.toContain("hifi_tts_92");
  });

  it("returns an empty string when nothing needs attribution", () => {
    const cc0 = hosted({ license: { ...VOICE_CATALOG[0].license, attributionRequired: false } });
    expect(licensesNotice({ entries: [cc0] })).toBe("");
  });
});
