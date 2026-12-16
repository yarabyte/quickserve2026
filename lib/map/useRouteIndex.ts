import { useEffect, useMemo, useRef, useState } from "react";
import type { LatLng } from "@/lib/map/geo";
import { routeProgress } from "@/lib/map/liveTrack";
import { buildRouteIndex, type RouteIndex } from "@/lib/nav/geometry";
import type { SnapResult } from "@/lib/nav/snap";

/** Le tracé n'est redessiné qu'après cette avancée : pas de `setData` à 30 Hz. */
const TRIM_STEP_M = 15;

function signature(path: readonly LatLng[] | null | undefined): string {
  if (!path || path.length < 2) return "";
  const mid = path[path.length >> 1];
  const first = path[0];
  const last = path[path.length - 1];
  return `${path.length}|${first.lat},${first.lng}|${mid.lat},${mid.lng}|${last.lat},${last.lng}`;
}

/**
 * Index de navigation d'un tracé. Il n'est reconstruit que si le tracé change
 * vraiment, même quand l'appelant repasse un nouveau tableau à chaque rendu.
 */
export function useRouteIndex(path: readonly LatLng[] | null | undefined): RouteIndex | null {
  const sig = signature(path);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => (path && path.length >= 2 ? buildRouteIndex(path) : null), [sig]);
}

/**
 * Tracé restant devant le véhicule : la partie déjà parcourue disparaît, comme
 * sur les applications de guidage. Retourne le tracé entier tant que le
 * véhicule n'est pas sur la route.
 */
export function useTrimmedRoute(
  index: RouteIndex | null,
  position: LatLng | null
): LatLng[] | null {
  const [trim, setTrim] = useState<{ index: RouteIndex; path: LatLng[] } | null>(null);
  const hint = useRef<{ index: RouteIndex; snap: SnapResult } | null>(null);
  const lastAlong = useRef<{ index: RouteIndex; along: number } | null>(null);

  const lat = position?.lat;
  const lng = position?.lng;

  useEffect(() => {
    if (!index || lat == null || lng == null) return;
    const previous = hint.current?.index === index ? hint.current.snap : null;
    const progress = routeProgress(index, { lat, lng }, previous);
    if (!progress.onRoute) return;
    hint.current = { index, snap: progress.snap };
    const drawnAt = lastAlong.current?.index === index ? lastAlong.current.along : -Infinity;
    if (progress.snap.alongMeters - drawnAt < TRIM_STEP_M) return;
    lastAlong.current = { index, along: progress.snap.alongMeters };
    setTrim({ index, path: progress.remainingPath });
  }, [index, lat, lng]);

  if (!index) return null;
  return trim && trim.index === index ? trim.path : (index.path as LatLng[]);
}
