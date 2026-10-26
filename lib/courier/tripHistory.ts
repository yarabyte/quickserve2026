import { kvDelete, kvGet, kvSet } from "@/lib/auth/kvStore";
import type { LocalTrip } from "@/lib/courier/types";

const MAX_TRIPS = 30;

function key(accountId: string) {
  return `qs_courier_trips_${accountId}`;
}

export async function loadCourierTrips(accountId: string): Promise<LocalTrip[]> {
  const raw = await kvGet(key(accountId));
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as LocalTrip[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveCourierTrip(
  accountId: string,
  trip: LocalTrip
): Promise<LocalTrip[]> {
  const prev = await loadCourierTrips(accountId);
  const next = [trip, ...prev.filter((t) => t.missionId !== trip.missionId)].slice(
    0,
    MAX_TRIPS
  );
  await kvSet(key(accountId), JSON.stringify(next));
  return next;
}

export async function clearCourierTrips(accountId: string) {
  await kvDelete(key(accountId));
}
