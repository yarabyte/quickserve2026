import { useEffect, useRef, useState } from "react";
import { createGpsFilter, type GpsFilter } from "@/lib/nav/kalman";
import {
  createNavigator,
  type NavAnnouncement,
  type NavUpdate,
  type Navigator,
} from "@/lib/nav/navigator";
import type { NavRoute } from "@/lib/nav/types";

export type GuidanceFix = {
  lat: number;
  lng: number;
  accuracy?: number | null;
  /** Milliseconds. Defaults to the time the fix reached the hook. */
  ts?: number;
};

type Options = {
  /** Route from the backend. Null or undefined switches guidance off. */
  route: NavRoute | null | undefined;
  /** Last real device fix, never a fallback position. */
  fix: GuidanceFix | null;
  /** Changes when the leg changes (mission or target); starts a new navigator. */
  legKey: string;
  /** Asks the backend for a fresh route from the current position. */
  requestReroute: () => Promise<NavRoute | null>;
  /** Speaks one announcement. `kind` tells how urgent it is. */
  speak: (text: string, kind: NavAnnouncement["kind"]) => void;
};

/** Two routes are the same when the backend simply handed back what it had. */
export function isSameRoute(a: NavRoute, b: NavRoute): boolean {
  const first = (r: NavRoute) => r.path[0];
  const last = (r: NavRoute) => r.path[r.path.length - 1];
  return (
    a.path.length === b.path.length &&
    a.distanceMeters === b.distanceMeters &&
    first(a)?.lat === first(b)?.lat &&
    first(a)?.lng === first(b)?.lng &&
    last(a)?.lat === last(b)?.lat &&
    last(a)?.lng === last(b)?.lng
  );
}

/**
 * Turns GPS fixes and the backend route into turn-by-turn guidance:
 * progress, next instruction, ETA, spoken announcements and reroutes.
 * The rules live in `lib/nav`; this hook only connects them to React.
 */
export function useGuidance({
  route,
  fix,
  legKey,
  requestReroute,
  speak,
}: Options): NavUpdate | null {
  const [update, setUpdate] = useState<NavUpdate | null>(null);
  const navigator = useRef<Navigator | null>(null);
  const gpsFilter = useRef<GpsFilter>(createGpsFilter());
  const installedRoute = useRef<NavRoute | null>(null);
  const activeLeg = useRef<string | null>(null);
  const lastFixTs = useRef<number | null>(null);
  const lastSmoothed = useRef<{ lat: number; lng: number } | null>(null);
  const rerouting = useRef(false);

  // Latest callbacks without re-running the effects below.
  const speakRef = useRef(speak);
  const rerouteRef = useRef(requestReroute);
  speakRef.current = speak;
  rerouteRef.current = requestReroute;

  // 1. Install the route. A new leg starts from scratch; a new route on the
  //    same leg (reroute, manual retry) keeps the reroute backoff history.
  useEffect(() => {
    if (!route) {
      navigator.current = null;
      installedRoute.current = null;
      activeLeg.current = null;
      setUpdate(null);
      return;
    }
    if (!navigator.current || activeLeg.current !== legKey) {
      navigator.current = createNavigator(route);
      gpsFilter.current.reset();
      lastFixTs.current = null;
      lastSmoothed.current = null;
      activeLeg.current = legKey;
    } else if (route !== installedRoute.current) {
      navigator.current.replaceRoute(route);
    }
    installedRoute.current = route;
  }, [route, legKey]);

  // 2. Feed each new fix. Re-running for a new route reuses the last position.
  useEffect(() => {
    const nav = navigator.current;
    if (!nav || !fix) return;

    const ts = fix.ts ?? Date.now();
    let position = lastSmoothed.current;
    if (lastFixTs.current !== ts || !position) {
      position = gpsFilter.current.update({
        lat: fix.lat,
        lng: fix.lng,
        accuracy: fix.accuracy,
        ts,
      });
      lastFixTs.current = ts;
      lastSmoothed.current = position;
    }

    const next = nav.onFix(
      { lat: position.lat, lng: position.lng, accuracy: fix.accuracy },
      Date.now()
    );
    setUpdate(next);

    for (const announcement of next.announcements) {
      speakRef.current(announcement.text, announcement.kind);
    }

    if (next.rerouteRecommended && !rerouting.current) {
      rerouting.current = true;
      // Compare with the route as it was when the request left: the new one
      // may already be installed by the time the answer comes back here.
      const before = nav.getRoute();
      void (async () => {
        try {
          const fresh = await rerouteRef.current();
          // The leg may have changed while the request was out.
          if (navigator.current !== nav) return;
          if (fresh && !isSameRoute(fresh, before)) {
            if (installedRoute.current !== fresh) {
              installedRoute.current = fresh;
              nav.replaceRoute(fresh);
            }
          } else {
            nav.rerouteFailed(Date.now());
          }
        } catch {
          if (navigator.current === nav) nav.rerouteFailed(Date.now());
        } finally {
          rerouting.current = false;
        }
      })();
    }
  }, [fix, route]);

  return route ? update : null;
}
