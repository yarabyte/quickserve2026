import type { Restaurant } from "@/data/mock";
import type { DiscoveryRestaurant } from "@/lib/api/restaurants";

export type RestaurantMeta = {
  name: string;
  deliveryFee?: number;
  image?: string;
  openNow?: boolean;
  lat?: number;
  lng?: number;
  zoneId?: string;
};

const meta = new Map<string, RestaurantMeta>();

export function rememberRestaurantMeta(
  id: string,
  value: Partial<RestaurantMeta> & { name: string }
) {
  const prev = meta.get(id);
  meta.set(id, {
    name: value.name,
    deliveryFee:
      value.deliveryFee !== undefined ? value.deliveryFee : prev?.deliveryFee,
    image: value.image ?? prev?.image,
    openNow: value.openNow ?? prev?.openNow,
    lat: value.lat ?? prev?.lat,
    lng: value.lng ?? prev?.lng,
    zoneId: value.zoneId ?? prev?.zoneId,
  });
}

export function getRestaurantMeta(id: string) {
  return meta.get(id) ?? null;
}

export function rememberFromRestaurant(restaurant: Restaurant) {
  rememberRestaurantMeta(restaurant.id, {
    name: restaurant.name,
    ...(restaurant.deliveryFeeLabel
      ? { deliveryFee: restaurant.deliveryFee }
      : {}),
    image: restaurant.image || undefined,
    openNow: restaurant.promoBadge !== "Fermé",
  });
}

export function rememberFromDiscovery(item: DiscoveryRestaurant) {
  rememberRestaurantMeta(item.id, {
    name: item.name,
    image: item.cover_image_url?.trim() || undefined,
    openNow: item.open_now !== false,
    lat: item.lat,
    lng: item.lng,
    zoneId: item.zone_id,
  });
}
