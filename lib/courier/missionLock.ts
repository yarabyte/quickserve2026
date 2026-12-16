import { router, usePathname } from "expo-router";
import { useEffect, useRef } from "react";
import type { Mission } from "@/lib/api/courier";
import {
  hasActiveMission,
  resolveCourierRoute,
  type CourierMissionHref,
} from "@/lib/courier/resolveCourierRoute";

/**
 * Screens that stay reachable during a mission: signing in again after a 401,
 * and the chat with the customer (its back button returns to the mission).
 */
const FREE_DURING_MISSION = ["/auth", "/onboarding", "/chat"];

/**
 * Where to send the courier when they are on a screen they may not use during
 * an active mission, or null when they can stay.
 *
 * A mission locks the courier on its own screen (pickup or dropoff, depending
 * on the status) until the server closes it. A status this build does not know
 * resolves to home: the lock then lets go rather than trap the courier on a
 * screen that cannot handle that status.
 */
export function missionLockRedirect(
  mission: Mission | null | undefined,
  pathname: string | null | undefined
): Exclude<CourierMissionHref, "/(courier)/home"> | null {
  if (!hasActiveMission(mission)) return null;
  const target = resolveCourierRoute(mission);
  if (target === "/(courier)/home") return null;
  const path = pathname ?? "";
  if (FREE_DURING_MISSION.some((prefix) => path.startsWith(prefix))) return null;
  const targetPath = target.replace("/(courier)", "");
  return path === targetPath ? null : target;
}

/**
 * Keeps the courier on the mission screen whatever navigates elsewhere: a
 * notification tap, a deep link, a stale router call. The check runs one tick
 * later on the latest values, so the redirect never fires in the instant
 * between "delivery confirmed" (mission cleared) and the screen's own
 * navigation to the earnings page.
 */
export function useMissionLock(mission: Mission | null | undefined) {
  const pathname = usePathname();
  const latest = useRef({ mission, pathname });
  latest.current = { mission, pathname };

  useEffect(() => {
    if (!missionLockRedirect(mission, pathname)) return;
    const timer = setTimeout(() => {
      const target = missionLockRedirect(latest.current.mission, latest.current.pathname);
      if (target) router.replace(target);
    }, 0);
    return () => clearTimeout(timer);
  }, [mission, pathname]);
}
