import { apiRequest } from "@/lib/api/client";

export type PlaceHit = {
  label: string;
  lat?: number;
  lng?: number;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown) {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function asNumber(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function parseHits(raw: unknown): PlaceHit[] {
  const root = asRecord(raw);
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(root?.items)
      ? root.items
      : Array.isArray(root?.results)
        ? root.results
        : root
          ? [root]
          : [];
  const hits: PlaceHit[] = [];
  for (const item of list) {
    const o = asRecord(item);
    if (!o) continue;
    const label =
      asString(o.label) ??
      asString(o.name) ??
      asString(o.display_name) ??
      asString(o.address);
    if (!label) continue;
    const hit: PlaceHit = { label };
    const lat = asNumber(o.lat) ?? asNumber(o.latitude);
    const lng = asNumber(o.lng) ?? asNumber(o.longitude);
    if (lat != null) hit.lat = lat;
    if (lng != null) hit.lng = lng;
    hits.push(hit);
  }
  return hits;
}

export async function searchPlaces(q: string, signal?: AbortSignal) {
  const query = new URLSearchParams({ q });
  const raw = await apiRequest<unknown>(`/places/search?${query}`, { signal });
  return parseHits(raw);
}

export async function reversePlace(
  lat: number,
  lng: number,
  signal?: AbortSignal
) {
  const query = new URLSearchParams({
    lat: String(lat),
    lng: String(lng),
  });
  const raw = await apiRequest<unknown>(`/places/reverse?${query}`, { signal });
  const root = asRecord(raw);
  const nested = asRecord(root?.result);
  if (nested) return parseHits(nested)[0] ?? null;
  return parseHits(raw)[0] ?? null;
}
