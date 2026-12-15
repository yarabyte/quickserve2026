import { apiBaseUrl, apiRequest } from "@/lib/api/client";
import { newIdempotencyKey } from "@/lib/auth/uuid";

export type DiscoveryRestaurant = {
  id: string;
  name: string;
  zone_id: string;
  lat: number;
  lng: number;
  address: string;
  distance_m: number;
  prep_time_sec: number;
  open_now: boolean;
  /** Moyenne des notes clients (absente tant qu'aucun avis). */
  rating?: number;
  rating_count: number;
  /** Photo du restaurant. Absente quand le partenaire n’en a pas envoyé. */
  cover_image_url?: string | null;
};

export type RestaurantsPage = {
  items: DiscoveryRestaurant[];
  has_more: boolean;
  next_cursor?: string;
};

export type ListRestaurantsParams = {
  lat: number;
  lng: number;
  zone_id?: string;
  q?: string;
  open_now?: boolean;
  sort?: "distance" | "rating" | "prep_time";
  radius_m?: number;
  limit?: number;
  cursor?: string;
};

export function listRestaurants(
  params: ListRestaurantsParams,
  signal?: AbortSignal
) {
  const q = new URLSearchParams({
    lat: String(params.lat),
    lng: String(params.lng),
  });
  if (params.zone_id) q.set("zone_id", params.zone_id);
  if (params.q) q.set("q", params.q);
  if (params.open_now) q.set("open_now", "true");
  if (params.sort) q.set("sort", params.sort);
  if (params.radius_m != null) q.set("radius_m", String(params.radius_m));
  if (params.limit != null) q.set("limit", String(params.limit));
  if (params.cursor) q.set("cursor", params.cursor);
  return apiRequest<RestaurantsPage>(`/restaurants?${q}`, { signal });
}

export type PublicMenuOption = {
  id: string;
  group?: string;
  name: string;
  price_delta?: number;
  required?: boolean;
  max_choices?: number;
  available?: boolean;
};

export type PublicMenuItem = {
  id: string;
  name: string;
  description?: string;
  price: number;
  category?: string;
  available?: boolean;
  image_urls?: string[];
  like_count?: number;
  options?: PublicMenuOption[];
};

export function getRestaurantMenu(restaurantId: string, signal?: AbortSignal) {
  return apiRequest<{ items: PublicMenuItem[] }>(
    `/restaurants/${encodeURIComponent(restaurantId)}/menu`,
    { signal }
  );
}

/** Public anonymous like — not an account favorite. */
export function likeMenuItem(
  restaurantId: string,
  itemId: string,
  liked = true
) {
  return apiRequest<unknown>(
    `/restaurants/${encodeURIComponent(restaurantId)}/menu/items/${encodeURIComponent(itemId)}/like`,
    {
      method: "POST",
      body: { liked },
      idempotencyKey: newIdempotencyKey(),
    }
  );
}

export function restaurantBrochureUrl(restaurantId: string) {
  return `${apiBaseUrl()}/restaurants/${encodeURIComponent(restaurantId)}/menu/brochure.pdf`;
}
