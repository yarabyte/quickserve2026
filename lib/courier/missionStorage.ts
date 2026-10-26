import { kvDelete, kvGet, kvSet } from "@/lib/auth/kvStore";
import type { Mission } from "@/lib/api/courier";
import type { IncomingOffer } from "@/lib/courier/types";

type StoredMission = {
  mission: Mission;
  offer: IncomingOffer | null;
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

export async function saveActiveMission(
  accountId: string,
  mission: Mission,
  offer: IncomingOffer | null
) {
  await kvSet(key(accountId), JSON.stringify({ mission, offer }));
}

export async function clearActiveMission(accountId: string) {
  await kvDelete(key(accountId));
}
