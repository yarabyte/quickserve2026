import { apiRequest } from "@/lib/api/client";

/** Point inside a known covered Yaoundé zone (Élig-Éssono). */
export const COVERED_FALLBACK_COORDS = { lat: 3.879, lng: 11.52 };

/** Hub where current test restaurants are stored (listing only). */
export const DISCOVERY_HUB_COORDS = { lat: 4.0483, lng: 9.7043 };

/** Zone assigned to current test restaurants — use for courier shifts in __DEV__. */
export const TEST_DISPATCH_ZONE: ZoneResolve = {
  zone_id: "osm-2758121",
  name: "Madagascar",
  city: "Yaoundé",
  covered: true,
};

export const TEST_DISPATCH_COORDS = { lat: 3.8788, lng: 11.496 };

/** Known test restaurants — courier __DEV__ inbox reads their orders. */
export const TEST_RESTAURANT_IDS = ["REST-TEST-DD20601F"];

export type ZoneResolve = {
  zone_id: string;
  name: string;
  city: string;
  covered: boolean;
};

export function listZones(signal?: AbortSignal) {
  return apiRequest<unknown>("/zones", { signal });
}

export type Landmark = {
  id?: string;
  name: string;
  distance_m?: number;
  lat?: number;
  lng?: number;
};

export async function nearestLandmark(
  lat: number,
  lng: number,
  signal?: AbortSignal
) {
  const q = new URLSearchParams({ lat: String(lat), lng: String(lng) });
  const raw = await apiRequest<unknown>(`/landmarks/nearest?${q}`, { signal });
  const root =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  const item =
    root?.landmark && typeof root.landmark === "object"
      ? (root.landmark as Record<string, unknown>)
      : root?.result && typeof root.result === "object"
        ? (root.result as Record<string, unknown>)
        : root;
  const name =
    item && typeof item.name === "string"
      ? item.name
      : item && typeof item.label === "string"
        ? item.label
        : "";
  if (!name) return null;
  return {
    id: typeof item?.id === "string" ? item.id : undefined,
    name,
    distance_m:
      typeof item?.distance_m === "number" ? item.distance_m : undefined,
    lat: typeof item?.lat === "number" ? item.lat : undefined,
    lng: typeof item?.lng === "number" ? item.lng : undefined,
  } satisfies Landmark;
}

export function resolveZone(
  lat: number,
  lng: number,
  signal?: AbortSignal
) {
  const q = new URLSearchParams({
    lat: String(lat),
    lng: String(lng),
  });
  return apiRequest<ZoneResolve>(`/zones/resolve?${q}`, { signal });
}
