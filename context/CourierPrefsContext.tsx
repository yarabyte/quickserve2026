import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { kvGet, kvSet } from "@/lib/auth/kvStore";
import {
  listNavVoices,
  pickBestNavVoice,
  speakNavCue,
  stopNavSpeech,
} from "@/lib/navSpeech";
import { type GuidanceKind, speakGuidance } from "@/lib/voice/navVoice";

const PREFS_KEY = "qs_courier_nav_prefs_v1";

type StoredPrefs = {
  navSound?: boolean;
  language?: string;
  voiceId?: string | null;
};

type VoiceOption = { identifier: string; name: string; language: string };

type CourierPrefsContextValue = {
  offersEnabled: boolean;
  setOffersEnabled: (value: boolean) => void;
  navSound: boolean;
  setNavSound: (value: boolean) => void;
  navLanguage: string;
  setNavLanguage: (value: string) => void;
  navVoiceId: string | null;
  setNavVoiceId: (value: string | null) => void;
  availableVoices: VoiceOption[];
  refreshVoices: () => Promise<void>;
  previewVoice: () => void;
  /**
   * Spoken guidance goes through the priority queue: announcements no longer
   * cut each other off, and a stale one is dropped instead of read late.
   */
  speakNav: (text: string, kind?: GuidanceKind) => void;
};

const CourierPrefsContext = createContext<CourierPrefsContextValue | null>(
  null
);

export function CourierPrefsProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [offersEnabled, setOffersEnabled] = useState(true);
  const [navSound, setNavSoundState] = useState(true);
  const [navLanguage, setNavLanguageState] = useState("fr-FR");
  const [navVoiceId, setNavVoiceIdState] = useState<string | null>(null);
  const [availableVoices, setAvailableVoices] = useState<VoiceOption[]>([]);
  const [hydrated, setHydrated] = useState(false);

  const persist = useCallback(
    async (patch: StoredPrefs) => {
      const next: StoredPrefs = {
        navSound,
        language: navLanguage,
        voiceId: navVoiceId,
        ...patch,
      };
      try {
        await kvSet(PREFS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
    },
    [navLanguage, navSound, navVoiceId]
  );

  const refreshVoices = useCallback(async () => {
    const prefix = navLanguage.split("-")[0] || "fr";
    const voices = await listNavVoices(prefix);
    setAvailableVoices(
      voices.map((v) => ({
        identifier: v.identifier,
        name: v.name || v.identifier,
        language: v.language || navLanguage,
      }))
    );
  }, [navLanguage]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let language = "fr-FR";
      let voiceId: string | null = null;
      try {
        const raw = await kvGet(PREFS_KEY);
        if (raw && !cancelled) {
          const parsed = JSON.parse(raw) as StoredPrefs;
          if (typeof parsed.navSound === "boolean") {
            setNavSoundState(parsed.navSound);
          }
          if (typeof parsed.language === "string" && parsed.language) {
            language = parsed.language;
            setNavLanguageState(parsed.language);
          }
          if (parsed.voiceId) {
            voiceId = parsed.voiceId;
            setNavVoiceIdState(parsed.voiceId);
          }
        }
      } catch {
        // defaults
      }
      if (cancelled) return;
      const voices = await listNavVoices(language.split("-")[0] || "fr");
      if (cancelled) return;
      setAvailableVoices(
        voices.map((v) => ({
          identifier: v.identifier,
          name: v.name || v.identifier,
          language: v.language || language,
        }))
      );
      if (!voiceId) {
        const best = await pickBestNavVoice(language);
        if (best && !cancelled) {
          setNavVoiceIdState(best);
          try {
            await kvSet(
              PREFS_KEY,
              JSON.stringify({
                navSound: true,
                language,
                voiceId: best,
              } satisfies StoredPrefs)
            );
          } catch {
            // ignore
          }
        }
      }
      if (!cancelled) setHydrated(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    void (async () => {
      await refreshVoices();
      if (navVoiceId) return;
      const best = await pickBestNavVoice(navLanguage);
      if (best) {
        setNavVoiceIdState(best);
        void persist({ voiceId: best });
      }
    })();
  }, [hydrated, navLanguage, navVoiceId, persist, refreshVoices]);

  const setNavSound = useCallback(
    (value: boolean) => {
      setNavSoundState(value);
      void persist({ navSound: value });
      if (value) {
        speakNavCue("Sons de navigation activés", {
          language: navLanguage,
          voice: navVoiceId,
        });
      } else {
        stopNavSpeech();
      }
    },
    [navLanguage, navVoiceId, persist]
  );

  const setNavLanguage = useCallback(
    (value: string) => {
      setNavLanguageState(value);
      setNavVoiceIdState(null);
      void persist({ language: value, voiceId: null });
    },
    [persist]
  );

  const setNavVoiceId = useCallback(
    (value: string | null) => {
      setNavVoiceIdState(value);
      void persist({ voiceId: value });
    },
    [persist]
  );

  const previewVoice = useCallback(() => {
    speakNavCue("Voici un aperçu de la voix de navigation.", {
      language: navLanguage,
      voice: navVoiceId,
      interrupt: true,
    });
  }, [navLanguage, navVoiceId]);

  const speakNav = useCallback(
    (text: string, kind?: GuidanceKind) => {
      if (!navSound) return;
      speakGuidance(text, { kind, lang: navLanguage, voiceId: navVoiceId });
    },
    [navLanguage, navSound, navVoiceId]
  );

  const value = useMemo(
    () => ({
      offersEnabled,
      setOffersEnabled,
      navSound,
      setNavSound,
      navLanguage,
      setNavLanguage,
      navVoiceId,
      setNavVoiceId,
      availableVoices,
      refreshVoices,
      previewVoice,
      speakNav,
    }),
    [
      availableVoices,
      navLanguage,
      navSound,
      navVoiceId,
      offersEnabled,
      previewVoice,
      refreshVoices,
      setNavLanguage,
      setNavSound,
      setNavVoiceId,
      speakNav,
    ]
  );

  return (
    <CourierPrefsContext.Provider value={value}>
      {children}
    </CourierPrefsContext.Provider>
  );
}

export function useCourierPrefs() {
  const ctx = useContext(CourierPrefsContext);
  if (!ctx) {
    throw new Error("useCourierPrefs must be used within CourierPrefsProvider");
  }
  return ctx;
}
