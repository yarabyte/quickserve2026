import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import { speakNavCue, stopNavSpeech } from "@/lib/navSpeech";

type CourierPrefsContextValue = {
  offersEnabled: boolean;
  setOffersEnabled: (value: boolean) => void;
  navSound: boolean;
  setNavSound: (value: boolean) => void;
  speakNav: (text: string) => void;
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

  const setNavSound = useCallback((value: boolean) => {
    setNavSoundState(value);
    if (value) {
      speakNavCue("Sons de navigation activés");
    } else {
      stopNavSpeech();
    }
  }, []);

  const speakNav = useCallback(
    (text: string) => {
      if (!navSound) return;
      speakNavCue(text);
    },
    [navSound]
  );

  const value = useMemo(
    () => ({
      offersEnabled,
      setOffersEnabled,
      navSound,
      setNavSound,
      speakNav,
    }),
    [offersEnabled, navSound, setNavSound, speakNav]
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
