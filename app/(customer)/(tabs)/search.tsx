import { Image } from "expo-image";
import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  Bike,
  Clock,
  Search as SearchIcon,
  SlidersHorizontal,
} from "@/components/icons";
import { Chip } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/EmptyState";
import { StarBadge } from "@/components/ui/StarBadge";
import { useBootstrap } from "@/context/BootstrapContext";
import { listRestaurants, type DiscoveryRestaurant } from "@/lib/api/restaurants";
import { mapDiscoveryRestaurant } from "@/lib/mapDiscoveryRestaurant";
import { useRestaurantMenus } from "@/lib/restaurantCovers";
import { cardShadow, softShadow } from "@/lib/shadows";

type SortMode = "rating" | "eta";

function normalize(text: string) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export default function Search() {
  const {
    restaurants: discoveryRestaurants,
    coords,
    zone,
    loading,
  } = useBootstrap();
  const { menus, pending: menusPending } = useRestaurantMenus(
    discoveryRestaurants.map((item) => item.id)
  );
  const [query, setQuery] = useState("");
  const [remote, setRemote] = useState<DiscoveryRestaurant[]>([]);
  const [ratingFilter, setRatingFilter] = useState(false);
  const [offersFilter, setOffersFilter] = useState(false);
  const [freeFilter, setFreeFilter] = useState(false);
  const [sortMode, setSortMode] = useState<SortMode>("eta");

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setRemote([]);
      return;
    }
    const ac = new AbortController();
    const timer = setTimeout(() => {
      void listRestaurants(
        {
          lat: coords.lat,
          lng: coords.lng,
          q,
          limit: 20,
          sort: "distance",
        },
        ac.signal
      )
        .then((page) => {
          if (!ac.signal.aborted) setRemote(page.items ?? []);
        })
        .catch(() => {
          if (!ac.signal.aborted) setRemote([]);
        });
    }, 300);
    return () => {
      clearTimeout(timer);
      ac.abort();
    };
  }, [query, coords.lat, coords.lng]);

  const pool = useMemo(() => {
    const byId = new Map<string, DiscoveryRestaurant>();
    for (const item of discoveryRestaurants) byId.set(item.id, item);
    for (const item of remote) byId.set(item.id, item);
    return [...byId.values()].map(mapDiscoveryRestaurant);
  }, [discoveryRestaurants, remote]);

  const hasRatings = pool.some((restaurant) => restaurant.rating > 0);
  const hasOffers = pool.some(
    (restaurant) => !!restaurant.promoBadge && restaurant.promoBadge !== "Fermé"
  );
  const hasFreeDelivery = pool.some(
    (restaurant) =>
      restaurant.deliveryFee === 0 && restaurant.deliveryFeeLabel.length > 0
  );

  const notices = [
    ratingFilter && !hasRatings ? "Les notes ne sont pas encore disponibles." : "",
    offersFilter && !hasOffers ? "Aucune offre pour le moment." : "",
    freeFilter && !hasFreeDelivery
      ? "Aucune livraison gratuite n’est indiquée."
      : "",
  ].filter(Boolean);

  const hasActiveFilters =
    query.length > 0 || ratingFilter || offersFilter || freeFilter;

  const qNorm = normalize(query.trim());

  const results = useMemo(() => {
    let list = pool;

    if (qNorm) {
      list = list.filter((restaurant) => {
        const haystack = normalize(
          [restaurant.name, restaurant.cuisine, restaurant.promoBadge ?? ""].join(
            " "
          )
        );
        if (haystack.includes(qNorm)) return true;
        const dishes = menus[restaurant.id]?.dishes ?? [];
        return dishes.some((name) => normalize(name).includes(qNorm));
      });
    }

    if (ratingFilter && hasRatings) {
      list = list.filter((restaurant) => restaurant.rating >= 4.5);
    }
    if (freeFilter && hasFreeDelivery) {
      list = list.filter(
        (restaurant) =>
          restaurant.deliveryFee === 0 && restaurant.deliveryFeeLabel.length > 0
      );
    }
    if (offersFilter && hasOffers) {
      list = list.filter(
        (restaurant) =>
          !!restaurant.promoBadge && restaurant.promoBadge !== "Fermé"
      );
    }
    list.sort((a, b) =>
      sortMode === "eta" ? a.etaMin - b.etaMin : b.rating - a.rating
    );
    return list;
  }, [
    pool,
    qNorm,
    menus,
    ratingFilter,
    hasRatings,
    freeFilter,
    hasFreeDelivery,
    offersFilter,
    hasOffers,
    sortMode,
  ]);

  const searchingDishes = qNorm.length > 0 && menusPending && results.length === 0;

  const openSort = () => {
    Alert.alert("Trier par", undefined, [
      {
        text: "Meilleure note",
        onPress: () => setSortMode("rating"),
      },
      {
        text: "Temps de livraison",
        onPress: () => setSortMode("eta"),
      },
      { text: "Annuler", style: "cancel" },
    ]);
  };

  const clearAll = () => {
    setQuery("");
    setRatingFilter(false);
    setOffersFilter(false);
    setFreeFilter(false);
  };

  return (
    <SafeAreaView className="flex-1 bg-cream-bg" edges={["top"]}>
      <View className="bg-cream-card px-[22px] pb-3.5 pt-1.5">
        <View className="mb-3.5 flex-row items-center gap-3">
          <View
            className="h-[50px] flex-1 flex-row items-center gap-2.5 rounded-[16px] border border-cream-border bg-white px-4"
            style={softShadow}
          >
            <SearchIcon size={20} color="#8C8279" strokeWidth={2} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Restaurant, plat, cuisine…"
              placeholderTextColor="#A79C8D"
              className="flex-1 text-[16px] font-semibold text-ink"
              autoCorrect={false}
            />
            {query.length > 0 ? (
              <Pressable
                onPress={() => setQuery("")}
                className="h-5 w-5 items-center justify-center rounded-full bg-cream-border"
              >
                <Text className="text-[14px] font-bold text-ink-muted">×</Text>
              </Pressable>
            ) : null}
          </View>
          <Pressable onPress={clearAll} hitSlop={8} className="active:opacity-70">
            <Text className="text-[16px] font-bold text-brand">Annuler</Text>
          </Pressable>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 9, alignItems: "center" }}
        >
          <Chip
            label={sortMode === "eta" ? "Temps" : "Note"}
            selected
            icon={<SlidersHorizontal size={14} color="#fff" />}
            onPress={openSort}
          />
          <Chip
            label="Note 4,5+"
            tone="accent"
            selected={ratingFilter}
            onPress={() => setRatingFilter((v) => !v)}
          />
          <Chip
            label="Offres"
            selected={offersFilter}
            onPress={() => setOffersFilter((v) => !v)}
          />
          <Chip
            label="Gratuit"
            selected={freeFilter}
            onPress={() => setFreeFilter((v) => !v)}
          />
        </ScrollView>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        className="flex-1"
        contentContainerStyle={
          results.length === 0
            ? { flexGrow: 1 }
            : { paddingHorizontal: 22, paddingTop: 16, paddingBottom: 28 }
        }
      >
        {zone && !zone.covered ? (
          <View className="mx-5 mb-3 rounded-[18px] border border-amber-200 bg-amber-50 px-4 py-3">
            <Text className="text-[16px] font-bold text-ink">
              Zone non couverte pour l’instant
            </Text>
          </View>
        ) : null}
        {loading && pool.length === 0 ? (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator color="#EE5A24" />
          </View>
        ) : searchingDishes ? (
          <View className="flex-1 items-center justify-center px-8">
            <ActivityIndicator color="#EE5A24" />
            <Text className="mt-3 text-center text-[16px] font-medium text-ink-muted">
              Recherche dans les plats…
            </Text>
          </View>
        ) : results.length === 0 ? (
          <EmptyState
            icon={<SearchIcon size={28} color="#EE5A24" strokeWidth={1.7} />}
            title="Aucun résultat"
            subtitle={
              query.trim()
                ? `Rien pour « ${query.trim()} ». Essayez le nom d’un restaurant ou d’un plat.`
                : "Aucun restaurant à proximité pour le moment."
            }
            actionLabel={hasActiveFilters ? "Effacer les filtres" : "Retour à l'accueil"}
            onAction={
              hasActiveFilters
                ? clearAll
                : () => router.push("/(customer)/(tabs)/home")
            }
          />
        ) : (
          <>
            {notices.length > 0 ? (
              <Text className="mb-3 text-[15px] font-medium text-ink-muted">
                {notices.join(" ")}
              </Text>
            ) : null}
            <Text className="mb-3.5 text-[15px] font-semibold text-ink-muted">
              {results.length} résultat{results.length !== 1 ? "s" : ""}
              {query ? ` pour « ${query} »` : ""}
              {sortMode === "eta" ? " · triés par temps" : " · triés par note"}
            </Text>

            <View className="gap-3">
              {results.map((restaurant) => (
                <Pressable
                  key={restaurant.id}
                  onPress={() =>
                    router.push(`/(customer)/restaurant/${restaurant.id}`)
                  }
                  className="flex-row gap-3.5 overflow-hidden rounded-[20px] border border-cream-border bg-white p-3 active:opacity-90"
                  style={cardShadow}
                >
                  <View className="relative h-[92px] w-[92px] overflow-hidden rounded-[16px] bg-cream-border">
                    {restaurant.image || menus[restaurant.id]?.cover ? (
                      <Image
                        source={{
                          uri: restaurant.image || menus[restaurant.id]?.cover,
                        }}
                        style={{ flex: 1 }}
                        contentFit="cover"
                      />
                    ) : null}
                    {restaurant.promoBadge ? (
                      <View className="absolute left-1.5 top-1.5 rounded-full bg-white px-1.5 py-0.5">
                        <Text className="text-[11px] font-extrabold text-ink">
                          Offre
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  <View className="min-w-0 flex-1 justify-center py-0.5">
                    <Text
                      numberOfLines={1}
                      className="text-[17px] font-extrabold tracking-tight text-ink"
                    >
                      {restaurant.name}
                    </Text>
                    {qNorm &&
                    menus[restaurant.id]?.dishes.some((name) =>
                      normalize(name).includes(qNorm)
                    ) ? (
                      <Text
                        numberOfLines={1}
                        className="mt-0.5 text-[14px] font-medium text-brand"
                      >
                        {menus[restaurant.id]?.dishes.find((name) =>
                          normalize(name).includes(qNorm)
                        )}
                      </Text>
                    ) : null}
                    <View className="mt-1.5 flex-row flex-wrap items-center gap-x-2 gap-y-1">
                      {restaurant.rating > 0 ? (
                        <>
                          <StarBadge rating={restaurant.rating} />
                          <View className="h-1 w-1 rounded-full bg-cream-borderStrong" />
                        </>
                      ) : null}
                      <Text className="text-[15px] font-semibold text-ink-soft">
                        {restaurant.cuisine}
                      </Text>
                    </View>
                    <View className="mt-2 flex-row flex-wrap items-center gap-x-3 gap-y-1">
                      <View className="flex-row items-center gap-1">
                        <Clock size={12} color="#8C8279" />
                        <Text className="text-[14px] font-medium text-ink-muted">
                          {restaurant.etaMin > 0
                            ? restaurant.etaMin === restaurant.etaMax
                              ? `${restaurant.etaMin} min`
                              : `${restaurant.etaMin}–${restaurant.etaMax} min`
                            : "Préparation au restaurant"}
                        </Text>
                      </View>
                      {restaurant.deliveryFeeLabel ? (
                        <View className="flex-row items-center gap-1">
                          <Bike size={13} color="#8C8279" />
                          <Text className="text-[14px] font-medium text-ink-muted">
                            {restaurant.deliveryFeeLabel}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                </Pressable>
              ))}
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
