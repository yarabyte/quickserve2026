import type { DiscoveryRestaurant } from "@/lib/api/restaurants";
import type { CategoryFilter, Restaurant } from "@/data/mock";

export function mapDiscoveryRestaurant(
  item: DiscoveryRestaurant
): Restaurant {
  const eta =
    item.prep_time_sec > 0
      ? Math.max(1, Math.round(item.prep_time_sec / 60))
      : 0;
  return {
    id: item.id,
    name: item.name,
    image: item.cover_image_url?.trim() || "",
    rating:
      typeof item.rating === "number" && item.rating > 0
        ? Math.round(item.rating * 10) / 10
        : 0,
    ratingCountLabel:
      item.rating_count > 0 ? String(item.rating_count) : "",
    cuisine: item.address || "Restaurant",
    priceLevel: "XAF+",
    tags: ["Tout"] as CategoryFilter[],
    etaMin: eta,
    etaMax: eta,
    deliveryFee: 0,
    deliveryFeeLabel: "",
    minOrder: 0,
    distanceKm: item.distance_m != null ? item.distance_m / 1000 : undefined,
    promoBadge: item.open_now === false ? "Fermé" : undefined,
  };
}
