import { useEffect, useMemo, useRef, useState } from "react";
import {
  remainingSeconds,
  routeProgress,
  type EtaBase,
  type RouteShape,
} from "@/lib/map/liveTrack";
import { useRouteIndex } from "@/lib/map/useRouteIndex";
import { useSpeedKmh } from "@/lib/map/useSpeed";
import type { SnapResult } from "@/lib/nav/snap";

export type LiveFix = { lat: number; lng: number; ts: number } | null;

export type LiveTracking = {
  /** Mètres restants sur le tracé du serveur ; `null` sans tracé ni position. */
  remainingMeters: number | null;
  /** Secondes restantes, décroissantes entre deux relèves ; `null` sans base. */
  remainingSec: number | null;
  /** Vitesse lissée du livreur, 0 à l'arrêt ; `null` si elle n'est pas fiable. */
  kmh: number | null;
  /** Le livreur est sur le tracé annoncé. */
  onRoute: boolean;
};

const EMPTY: LiveTracking = {
  remainingMeters: null,
  remainingSec: null,
  kmh: null,
  onRoute: false,
};

/**
 * Chiffres du suivi en direct pour l'écran client. Le décompte baisse chaque
 * seconde ; il suit l'avancement réel sur le tracé et ne remonte pas entre deux
 * relèves du serveur (la relève suivante le recale).
 */
export function useLiveTracking(options: {
  enabled: boolean;
  route: RouteShape | null;
  base: EtaBase | null;
  courier: LiveFix;
}): LiveTracking {
  const { enabled, route, base, courier } = options;
  const index = useRouteIndex(route?.path);
  const lat = courier?.lat;
  const lng = courier?.lng;
  const ts = courier?.ts;

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [enabled]);

  const kmh = useSpeedKmh(
    lat != null && lng != null && ts != null ? { lat, lng, ts } : null,
    enabled
  );

  // Avancement sur le tracé ; l'indice garde la progression monotone.
  const snap = useRef<{ index: object; snap: SnapResult } | null>(null);
  const progress = useMemo(() => {
    if (!enabled || !index || lat == null || lng == null) return null;
    const hint = snap.current?.index === index ? snap.current.snap : null;
    const result = routeProgress(index, { lat, lng }, hint);
    if (result.onRoute) snap.current = { index, snap: result.snap };
    return result;
  }, [enabled, index, lat, lng]);

  // Le décompte ne remonte pas tant que la relève du serveur n'a pas changé.
  const floor = useRef<{ fetchedAtMs: number; value: number } | null>(null);

  if (!enabled) return EMPTY;

  let remainingSec: number | null = null;
  if (base) {
    const raw = remainingSeconds(base, now, progress?.onRoute ? progress.remainingMeters : null);
    const held = floor.current;
    remainingSec =
      held && held.fetchedAtMs === base.fetchedAtMs ? Math.min(held.value, raw) : raw;
    floor.current = { fetchedAtMs: base.fetchedAtMs, value: remainingSec };
  } else {
    floor.current = null;
  }

  return {
    remainingMeters: progress?.onRoute ? progress.remainingMeters : null,
    remainingSec,
    kmh,
    onRoute: progress?.onRoute ?? false,
  };
}
