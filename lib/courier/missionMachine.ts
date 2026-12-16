import type { MissionStatus } from "@/lib/api/courier";

/**
 * Transitions the courier app may REQUEST. The server stays the source of
 * truth: it can move a mission anywhere (cancellation by the client, dispatch
 * timeout…) and those snapshots are always applied. This table only stops the
 * app from sending a move that cannot be valid (skipping the restaurant
 * arrival, going back to an earlier step, acting on a finished mission).
 */
// Mirrors the server's table (internal/store/missions.go, contract §7.2).
// Anything else is answered 409 transition_forbidden. The server also allows
// near_client → delivering; the app never asks for it.
const REQUESTABLE: Record<MissionStatus, readonly MissionStatus[]> = {
  pending: ["assigned", "cancelled"],
  assigned: ["to_pickup", "cancelled", "failed"],
  to_pickup: ["at_restaurant", "cancelled", "failed"],
  at_restaurant: ["delivering", "failed"],
  delivering: ["near_client", "failed"],
  near_client: ["at_client", "failed"],
  at_client: ["completed", "failed"],
  completed: [],
  failed: [],
  cancelled: [],
};

export const MISSION_STATUSES = Object.keys(REQUESTABLE) as MissionStatus[];

/** The API types `status` as `MissionStatus | string`: narrow before use. */
export function isMissionStatus(value: string): value is MissionStatus {
  return Object.prototype.hasOwnProperty.call(REQUESTABLE, value);
}

export function isTerminalStatus(status: string): boolean {
  return isMissionStatus(status) && REQUESTABLE[status].length === 0;
}

/** Re-sending the status the mission already has is a harmless retry. */
export function canRequestTransition(from: string, to: MissionStatus): boolean {
  if (from === to) return true;
  // A status this build does not know: the server is the judge, not the app.
  if (!isMissionStatus(from)) return true;
  return REQUESTABLE[from].includes(to);
}

/** Order of the happy path, used to tell "behind" from "ahead". */
const HAPPY_PATH: readonly MissionStatus[] = [
  "pending",
  "assigned",
  "to_pickup",
  "at_restaurant",
  "delivering",
  "near_client",
  "at_client",
  "completed",
];

/**
 * True when `incoming` is older than `current` on the happy path. A snapshot
 * that regresses the mission (late push, slow response) must not overwrite a
 * newer local state. Terminal states always win.
 */
export function isStaleSnapshot(current: string, incoming: string): boolean {
  if (!isMissionStatus(current) || !isMissionStatus(incoming)) return false;
  if (current === incoming) return false;
  if (isTerminalStatus(incoming)) return false;
  if (isTerminalStatus(current)) return true;
  return HAPPY_PATH.indexOf(incoming) < HAPPY_PATH.indexOf(current);
}

/**
 * Steps the app may send on its own to reach `to`. Only "moving along" steps
 * are filled in: leaving for the restaurant (to_pickup) and approaching or
 * reaching the customer (near_client, at_client). A step that needs a real
 * action (the restaurant arrival, the pickup, the delivery) is never skipped.
 * Returns null when `to` cannot be reached from `from`.
 */
const IMPLICIT_STEPS: ReadonlySet<MissionStatus> = new Set([
  "to_pickup",
  "near_client",
  "at_client",
]);

export function requestPath(from: string, to: MissionStatus): MissionStatus[] | null {
  if (from === to) return [to];
  if (canRequestTransition(from, to)) return [to];
  if (!isMissionStatus(from)) return null;
  const start = HAPPY_PATH.indexOf(from);
  const end = HAPPY_PATH.indexOf(to);
  if (start < 0 || end <= start) return null;
  const steps = HAPPY_PATH.slice(start + 1, end + 1);
  let current: MissionStatus = from;
  for (const step of steps) {
    if (step !== to && !IMPLICIT_STEPS.has(step)) return null;
    if (!canRequestTransition(current, step)) return null;
    current = step;
  }
  return steps;
}
