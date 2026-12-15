import { kvGet, kvSet } from "@/lib/auth/kvStore";
import { addressKey, isUsableCoords, type LatLng } from "@/lib/checkout/dropoff";

/**
 * Coordinates of delivery addresses picked from the place search. The profile
 * API has no coordinate field, so they are kept on the device, keyed by the
 * normalised address text: editing the text by hand drops the coordinates.
 */
export type AddressGeoMap = Record<string, LatLng>;

const PREFIX = "qs_address_geo_";

function storageKey(accountId: string) {
  return `${PREFIX}${accountId.replace(/[^\w.-]/g, "_")}`;
}

export function parseAddressGeo(raw: string | null): AddressGeoMap {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, Partial<LatLng>>;
    const out: AddressGeoMap = {};
    for (const [key, value] of Object.entries(parsed ?? {})) {
      if (isUsableCoords(value)) out[key] = { lat: value.lat, lng: value.lng };
    }
    return out;
  } catch {
    return {};
  }
}

export function withAddressGeo(
  map: AddressGeoMap,
  line: string,
  coords: Partial<LatLng> | null | undefined
): AddressGeoMap {
  const key = addressKey(line);
  if (!key) return map;
  if (!isUsableCoords(coords)) {
    if (!(key in map)) return map;
    const { [key]: _drop, ...rest } = map;
    return rest;
  }
  return { ...map, [key]: { lat: coords.lat, lng: coords.lng } };
}

export function lookupAddressGeo(map: AddressGeoMap, line: string): LatLng | null {
  return map[addressKey(line)] ?? null;
}

export async function loadAddressGeo(accountId: string): Promise<AddressGeoMap> {
  return parseAddressGeo(await kvGet(storageKey(accountId)));
}

export async function saveAddressGeo(accountId: string, map: AddressGeoMap) {
  await kvSet(storageKey(accountId), JSON.stringify(map));
}
