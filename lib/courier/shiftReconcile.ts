import type { CourierShift } from "@/lib/api/courier";

export type ShiftReconcileVerdict = "keep" | "go_offline";

/**
 * Decides what the phone does after it resumed a shift from its own storage
 * and asked the server what it thinks (GET /courier/shift).
 *
 * The server closes a shift whose positions stopped (switched-off phone,
 * killed app) and never while a mission runs. So the only case where the phone
 * must go offline is "the server has no shift, and no mission keeps us busy".
 * Every uncertain answer keeps the local state: a courier on a flaky network
 * must not be thrown offline by a request that failed.
 */
export function shiftReconcileVerdict(input: {
  /** `undefined` = unknown (older backend, unreadable body). */
  server: CourierShift | null | undefined;
  /** A mission is stored on the phone or held in memory and not finished. */
  missionRunning: boolean;
  /** Dev build with test missions: the app is allowed to be online locally. */
  localTestMode: boolean;
}): ShiftReconcileVerdict {
  if (input.localTestMode) return "keep";
  if (input.server !== null) return "keep";
  if (input.missionRunning) return "keep";
  return "go_offline";
}
