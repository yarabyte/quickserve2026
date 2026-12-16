import { useEffect, useRef, useState } from "react";
import { INITIAL_SPEED, advanceSpeed, speedKmh, type SpeedState } from "@/lib/map/liveTrack";

/** Sans nouvelle position pendant ce délai, la vitesse n'est plus affichée. */
export const SPEED_FRESH_MS = 15_000;

export type SpeedFix = {
  lat: number;
  lng: number;
  /** Secondes ou millisecondes. */
  ts: number;
  /** Vitesse mesurée par le GPS, en m/s. */
  mps?: number | null;
};

/**
 * Vitesse du véhicule en km/h, lissée. `0` à l'arrêt, `null` tant qu'elle n'est
 * pas fiable ou quand les positions n'arrivent plus. Aucun tic d'horloge : un
 * seul délai, relancé à chaque position, retire l'affichage.
 */
export function useSpeedKmh(fix: SpeedFix | null, enabled = true): number | null {
  const state = useRef<SpeedState>(INITIAL_SPEED);
  const [kmh, setKmh] = useState<number | null>(null);

  const lat = fix?.lat;
  const lng = fix?.lng;
  const ts = fix?.ts;
  const mps = fix?.mps;

  useEffect(() => {
    if (!enabled || lat == null || lng == null || ts == null) {
      state.current = INITIAL_SPEED;
      setKmh(null);
      return;
    }
    state.current = advanceSpeed(state.current, { lat, lng, ts, mps });
    setKmh(speedKmh(state.current.mps));
    const timer = setTimeout(() => setKmh(null), SPEED_FRESH_MS);
    return () => clearTimeout(timer);
  }, [enabled, lat, lng, ts, mps]);

  return kmh;
}
