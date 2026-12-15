import {
  dropoffStatuses,
  pickupStatuses,
  terminalMission,
  type Mission,
} from "@/lib/api/courier";

export type CourierMissionHref =
  | "/(courier)/pickup"
  | "/(courier)/dropoff"
  | "/(courier)/home";

/** Canonical screen for an active mission. Terminal / missing → home. */
export function resolveCourierRoute(
  mission: Mission | null | undefined
): CourierMissionHref {
  if (!mission || terminalMission(mission.status)) {
    return "/(courier)/home";
  }
  if (pickupStatuses(mission.status)) return "/(courier)/pickup";
  if (dropoffStatuses(mission.status)) return "/(courier)/dropoff";
  return "/(courier)/home";
}

export function hasActiveMission(mission: Mission | null | undefined) {
  return !!mission && !terminalMission(mission.status);
}
