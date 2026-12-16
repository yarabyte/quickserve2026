import { kvDelete, kvGet, kvSet } from "@/lib/auth/kvStore";
import { logDev } from "@/lib/logDev";
import type { Mission } from "@/lib/api/courier";
import type { IncomingOffer } from "@/lib/courier/types";

export type StoredMissionMeta = {
  /** `${missionId}:${orderId}` once the server accepted the delivery proof.
   * The client's code works only once, so after a kill the app must finish
   * the mission without asking for the code again. */
  deliveryProofFor?: string | null;
};

type StoredMission = {
  mission: Mission;
  offer: IncomingOffer | null;
  meta?: StoredMissionMeta;
};

function key(accountId: string) {
  return `qs_courier_active_mission_${accountId}`;
}

export async function loadActiveMission(
  accountId: string
): Promise<StoredMission | null> {
  const raw = await kvGet(key(accountId));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as StoredMission;
    if (parsed?.mission?.id) return parsed;
  } catch {
    // ignore
  }
  return null;
}

/**
 * Saves the active mission so a killed app reopens on pickup/dropoff.
 * Best effort: it runs right after the server has accepted an action
 * (accept, claim, status change), so a storage failure must not turn that
 * success into an error on screen. SecureStore rejects values it cannot store.
 * Returns false when the mission was not saved.
 */
export async function saveActiveMission(
  accountId: string,
  mission: Mission,
  offer: IncomingOffer | null,
  meta?: StoredMissionMeta
): Promise<boolean> {
  try {
    await kvSet(
      key(accountId),
      JSON.stringify(meta ? { mission, offer, meta } : { mission, offer })
    );
    return true;
  } catch (err) {
    logDev("missionStorage.save", err);
    return false;
  }
}

/** Best effort as well: a mission already archived must not fail on storage. */
export async function clearActiveMission(accountId: string) {
  try {
    await kvDelete(key(accountId));
  } catch (err) {
    logDev("missionStorage.clear", err);
  }
}
