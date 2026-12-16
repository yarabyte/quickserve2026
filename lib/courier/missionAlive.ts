import type { Mission } from "@/lib/api/courier";

export type MissionAlive = "alive" | "gone" | "unknown";

/**
 * What GET /courier/missions/active says about the mission the phone shows.
 * `undefined` means the backend does not have the route yet (older
 * deployment): the caller falls back to another probe.
 */
export function missionAliveVerdict(
  active: Mission | null | undefined,
  missionId: string
): MissionAlive {
  if (active === undefined) return "unknown";
  if (active === null) return "gone";
  return active.id === missionId ? "alive" : "gone";
}
