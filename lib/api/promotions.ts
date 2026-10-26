import { apiRequest } from "@/lib/api/client";

export type Promotion = {
  id?: string;
  code?: string;
  title?: string;
  description?: string;
  [key: string]: unknown;
};

export type ListPromotionsParams = {
  zone_id?: string;
  restaurant_id?: string;
};

export function listPromotions(
  params: ListPromotionsParams = {},
  signal?: AbortSignal
) {
  const q = new URLSearchParams();
  if (params.zone_id) q.set("zone_id", params.zone_id);
  if (params.restaurant_id) q.set("restaurant_id", params.restaurant_id);
  const qs = q.toString();
  return apiRequest<{ items: Promotion[] }>(
    qs ? `/promotions?${qs}` : "/promotions",
    { signal }
  );
}
