/**
 * Where the courier is sent. Never silently falls back to a hard-coded point.
 */

export type CoordsSource = "gps" | "fallback";

export type LatLng = { lat: number; lng: number };

export type DropoffChoice =
  | { ok: true; lat: number; lng: number; source: "address" | "gps" }
  | { ok: false; reason: "no_address" | "address_not_located" | "gps_unavailable" };

export function isUsableCoords(c: Partial<LatLng> | null | undefined): c is LatLng {
  if (!c) return false;
  const { lat, lng } = c;
  if (typeof lat !== "number" || typeof lng !== "number") return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return false;
  if (lat === 0 && lng === 0) return false;
  return true;
}

export function chooseDropoff(input: {
  addressText: string;
  /** Coordinates stored with the chosen address (from a place search). */
  addressCoords: LatLng | null;
  gps: { coords: LatLng; source: CoordsSource };
  /** The customer explicitly asked to be delivered at their current position. */
  useGps: boolean;
}): DropoffChoice {
  if (!input.addressText.trim()) return { ok: false, reason: "no_address" };
  if (isUsableCoords(input.addressCoords)) {
    return {
      ok: true,
      lat: input.addressCoords.lat,
      lng: input.addressCoords.lng,
      source: "address",
    };
  }
  if (input.useGps) {
    if (input.gps.source === "gps" && isUsableCoords(input.gps.coords)) {
      return {
        ok: true,
        lat: input.gps.coords.lat,
        lng: input.gps.coords.lng,
        source: "gps",
      };
    }
    return { ok: false, reason: "gps_unavailable" };
  }
  return { ok: false, reason: "address_not_located" };
}

/** Key under which coordinates are remembered for an address line. */
export function addressKey(line: string): string {
  return line.trim().replace(/\s+/g, " ").toLowerCase();
}
