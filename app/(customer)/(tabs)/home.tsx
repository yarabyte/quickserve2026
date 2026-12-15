import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Dimensions,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Bike, ChevronDown, Clock, Heart, Search } from "@/components/icons";
import { Chip } from "@/components/ui/Chip";
import { StarBadge } from "@/components/ui/StarBadge";
import { useBootstrap } from "@/context/BootstrapContext";
import { useProfile } from "@/context/ProfileContext";
import { type CategoryFilter, type HomeOffer } from "@/data/mock";
import { trackDiscovery } from "@/lib/api/discovery";
import { mapDiscoveryRestaurant } from "@/lib/mapDiscoveryRestaurant";
import { useRestaurantCovers } from "@/lib/restaurantCovers";
import { badgeShadow, mediaShadow, softShadow } from "@/lib/shadows";

const FILTERS: CategoryFilter[] = ["Tout", "Burgers", "Tacos", "Sushi", "Africain"];
const SCREEN_WIDTH = Dimensions.get("window").width;
const CAROUSEL_GAP = 12;
const CAROUSEL_SIDE = 22;
const CARD_WIDTH = SCREEN_WIDTH - CAROUSEL_SIDE * 2;

function OffersCarousel({ offers }: { offers: HomeOffer[] }) {
  const scrollRef = useRef<ScrollView>(null);
  const [index, setIndex] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const goTo = (i: number) => {
    const next = ((i % offers.length) + offers.length) % offers.length;
    setIndex(next);
    scrollRef.current?.scrollTo({
      x: next * (CARD_WIDTH + CAROUSEL_GAP),
      animated: true,
    });
  };

  useEffect(() => {
    if (!offers.length) return;
    timerRef.current = setInterval(() => {
      setIndex((current) => {
        const next = (current + 1) % offers.length;
        scrollRef.current?.scrollTo({
          x: next * (CARD_WIDTH + CAROUSEL_GAP),
          animated: true,
        });
        return next;
      });
    }, 4200);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [offers.length]);

  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = e.nativeEvent.contentOffset.x;
    const next = Math.round(x / (CARD_WIDTH + CAROUSEL_GAP));
    setIndex(Math.max(0, Math.min(next, offers.length - 1)));
  };

  if (!offers.length) return null;

  return (
    <View className="pb-5">
      <ScrollView
        ref={scrollRef}
        horizontal
        decelerationRate="fast"
        snapToInterval={CARD_WIDTH + CAROUSEL_GAP}
        snapToAlignment="start"
        disableIntervalMomentum
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onScrollEnd}
        onScrollBeginDrag={() => {
          if (timerRef.current) clearInterval(timerRef.current);
        }}
        contentContainerStyle={{
          paddingHorizontal: CAROUSEL_SIDE,
          gap: CAROUSEL_GAP,
        }}
      >
        {offers.map((offer) => (
          <OfferCard key={offer.id} offer={offer} />
        ))}
      </ScrollView>

      <View className="mt-3.5 flex-row items-center justify-center gap-2">
        {offers.map((offer, i) => (
          <Pressable
            key={offer.id}
            onPress={() => goTo(i)}
            hitSlop={8}
            className={`h-2 rounded-full ${
              i === index ? "w-5 bg-brand" : "w-2 bg-cream-borderStrong"
            }`}
          />
        ))}
      </View>
    </View>
  );
}

function OfferCard({ offer }: { offer: HomeOffer }) {
  return (
    <Pressable
      onPress={() => router.push(offer.href)}
      style={[{ width: CARD_WIDTH, height: 172, backgroundColor: "#EE5A24" }, mediaShadow]}
      className="overflow-hidden rounded-[22px] active:opacity-95"
    >
      {offer.image ? (
        <Image
          source={{ uri: offer.image }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
        />
      ) : null}
      <LinearGradient
        colors={[
          "rgba(14,12,11,0.82)",
          "rgba(14,12,11,0.4)",
          "rgba(14,12,11,0.08)",
        ]}
        locations={[0, 0.5, 1]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={StyleSheet.absoluteFill}
      />
      <View className="flex-1 justify-center px-5 py-4">
        <View className="mb-2.5 self-start rounded-full bg-brand px-2.5 py-1">
          <Text className="text-[13px] font-extrabold tracking-wide text-white">
            {offer.badge}
          </Text>
        </View>
        <Text className="text-[24px] font-extrabold leading-[1.12] tracking-tight text-white">
          {offer.title}
        </Text>
        {offer.code ? (
          <View className="mt-3.5 self-start rounded-full bg-white/20 px-3 py-1.5">
            <Text className="text-[14px] font-bold tracking-wide text-white">
              Code <Text className="font-extrabold">{offer.code}</Text>
            </Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

export default function Home() {
  const [filter, setFilter] = useState<CategoryFilter>("Tout");
  const [favorites, setFavorites] = useState<Record<string, boolean>>({});
  const { profile, selectedAddress } = useProfile();

  const {
    restaurants: discoveryRestaurants,
    zone,
    loading: bootstrapLoading,
    error: bootstrapError,
    promotions,
    refresh,
  } = useBootstrap();

  const covers = useRestaurantCovers(discoveryRestaurants.map((item) => item.id));

  const restaurants = useMemo(() => {
    const mapped = discoveryRestaurants.map(mapDiscoveryRestaurant);
    mapped.sort((a, b) => {
      const aClosed = a.promoBadge === "Fermé" ? 1 : 0;
      const bClosed = b.promoBadge === "Fermé" ? 1 : 0;
      return aClosed - bClosed;
    });
    return mapped;
  }, [discoveryRestaurants, filter]);

  useEffect(() => {
    for (const restaurant of restaurants.slice(0, 12)) {
      trackDiscovery({
        restaurantId: restaurant.id,
        kind: "impression",
        eventId: `impression-${restaurant.id}`,
      });
    }
  }, [restaurants]);


  const carouselOffers = useMemo<HomeOffer[]>(() => {
    return promotions.slice(0, 6).map((promo, idx) => ({
      id: String(promo.id ?? promo.code ?? `promo-${idx}`),
      badge: String(promo.code ?? "OFFRE").toUpperCase(),
      title: String(promo.title ?? promo.description ?? "Offre Quick Serve"),
      code: promo.code ? String(promo.code) : undefined,
      image: typeof promo.image === "string" ? promo.image : undefined,
      href: "/(customer)/promos" as const,
    }));
  }, [promotions]);

  const firstName = profile.name.trim().split(/\s+/)[0] || "";

  const toggleFavorite = (id: string) => {
    setFavorites((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <SafeAreaView className="flex-1 bg-cream-bg" edges={["top"]}>
      <View className="border-b border-cream-border/80 bg-cream-card px-[22px] pb-4 pt-2">
        <View className="mb-3.5 flex-row items-center gap-3">
          <Pressable
            onPress={() => router.push("/(customer)/addresses")}
            className="min-w-0 flex-1 active:opacity-70"
          >
            <Text className="text-[13px] font-bold tracking-[0.8px] text-ink-muted">
              LIVRER À
            </Text>
            <View className="mt-1 flex-row items-center gap-1">
              <Text
                numberOfLines={1}
                className="shrink text-[18px] font-extrabold tracking-tight text-ink"
              >
                {selectedAddress.line.trim() ||
                  profile.address.trim() ||
                  "Choisir une adresse"}
              </Text>
              <ChevronDown size={16} color="#8C8279" />
            </View>
          </Pressable>

          <Pressable
            onPress={() => router.push("/(customer)/(tabs)/profile")}
            accessibilityLabel={`Profil de ${profile.name}`}
            className="h-11 w-11 overflow-hidden rounded-full border-2 border-brand active:opacity-80"
            style={styles.avatarGlow}
          >
            <Image
              source={{ uri: profile.avatar }}
              style={{ width: "100%", height: "100%" }}
              contentFit="cover"
            />
          </Pressable>
        </View>

        <Text className="mb-3 text-[16px] font-semibold text-ink-soft">
          Bonjour{firstName ? ` ${firstName}` : ""}
        </Text>

        <Pressable
          onPress={() => router.push("/(customer)/(tabs)/search")}
          className="h-[52px] flex-row items-center gap-3 rounded-[16px] border border-cream-border bg-white px-4 active:bg-cream-bg"
          style={softShadow}
        >
          <Search size={20} color="#8C8279" />
          <Text className="flex-1 text-[16px] font-medium text-ink-faint">
            Restaurant, plat, cuisine…
          </Text>
        </Pressable>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 32 }}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filtersRow}
        >
          {FILTERS.map((f) => (
            <Chip
              key={f}
              label={f}
              selected={filter === f}
              onPress={() => setFilter(f)}
            />
          ))}
        </ScrollView>

        <OffersCarousel offers={carouselOffers} />

        <View className="mb-1 flex-row items-end justify-between px-[22px]">
          <View className="min-w-0 flex-1 pr-3">
            <Text className="text-[20px] font-extrabold tracking-tight text-ink">
              Populaire près de vous
            </Text>
            <Text className="mt-1 text-[15px] font-medium text-ink-muted">
              {restaurants.length} restaurant
              {restaurants.length > 1 ? "s" : ""} à proximité
            </Text>
          </View>
          <Pressable
            onPress={() => router.push("/(customer)/(tabs)/search")}
            hitSlop={8}
            className="active:opacity-70"
          >
            <Text className="pb-0.5 text-[16px] font-bold text-brand">
              Voir tout
            </Text>
          </Pressable>
        </View>

        {zone && !zone.covered ? (
          <View className="mx-[22px] mb-3 rounded-[18px] border border-amber-200 bg-amber-50 px-4 py-3">
            <Text className="text-[16px] font-bold text-ink">
              Zone non couverte
            </Text>
            <Text className="mt-1 text-[15px] font-medium text-ink-muted">
              Quick Serve n’est pas encore disponible à votre position. Explorez
              quand même ou déplace le pin plus tard.
            </Text>
          </View>
        ) : null}

        {bootstrapError ? (
          <Pressable
            onPress={() => void refresh()}
            className="mx-[22px] mb-3 rounded-[18px] border border-red-200 bg-red-50 px-4 py-3 active:opacity-80"
          >
            <Text className="text-[16px] font-bold text-red-700">
              {bootstrapError}
            </Text>
            <Text className="mt-1 text-[15px] font-semibold text-brand">
              Toucher pour réessayer
            </Text>
          </Pressable>
        ) : null}

        <View className="gap-[18px] px-[22px] pt-4">
          {bootstrapLoading && restaurants.length === 0 ? (
            <Text className="py-8 text-center text-[16px] font-medium text-ink-muted">
              Recherche des restaurants…
            </Text>
          ) : null}
          {!bootstrapLoading && restaurants.length === 0 ? (
            <View className="items-center rounded-[22px] border border-cream-border bg-white px-5 py-10">
              <Text className="text-center text-[17px] font-extrabold text-ink">
                Aucun restaurant pour l’instant
              </Text>
              <Text className="mt-2 text-center text-[15px] font-medium text-ink-muted">
                Dès qu’un resto partenaire est actif près de vous, il apparaîtra
                ici.
              </Text>
              <Pressable
                onPress={() => void refresh()}
                className="mt-4 rounded-full bg-brand px-5 py-2.5 active:opacity-90"
              >
                <Text className="text-[15px] font-bold text-white">Actualiser</Text>
              </Pressable>
            </View>
          ) : null}
          {restaurants.map((restaurant) => {
            const isFavorite = !!favorites[restaurant.id];
            return (
              <Pressable
                key={restaurant.id}
                onPress={() =>
                  router.push(`/(customer)/restaurant/${restaurant.id}`)
                }
                className="overflow-hidden rounded-[22px] bg-white active:opacity-95"
                style={mediaShadow}
              >
                <View className="h-[172px] overflow-hidden bg-cream-border">
                  {restaurant.image || covers[restaurant.id] ? (
                    <Image
                      source={{ uri: restaurant.image || covers[restaurant.id] }}
                      style={{ flex: 1 }}
                      contentFit="cover"
                    />
                  ) : null}
                  <LinearGradient
                    colors={["transparent", "rgba(14,12,11,0.22)"]}
                    style={StyleSheet.absoluteFill}
                    pointerEvents="none"
                  />
                  {restaurant.promoBadge ? (
                    <View
                      className="absolute left-3 top-3 rounded-full bg-white px-3 py-1.5"
                      style={badgeShadow}
                    >
                      <Text className="text-[14px] font-bold text-ink">
                        {restaurant.promoBadge}
                      </Text>
                    </View>
                  ) : null}
                  <Pressable
                    onPress={() => toggleFavorite(restaurant.id)}
                    hitSlop={8}
                    className="absolute right-3 top-3 h-9 w-9 items-center justify-center rounded-full bg-white active:bg-cream-card"
                    style={badgeShadow}
                  >
                    <Heart
                      size={17}
                      color={isFavorite ? "#EE5A24" : "#211C18"}
                      filled={isFavorite}
                    />
                  </Pressable>
                </View>

                <View className="px-4 pb-4 pt-3.5">
                  <View className="flex-row items-center justify-between gap-3">
                    <Text
                      numberOfLines={1}
                      className="flex-1 text-[18px] font-extrabold tracking-tight text-ink"
                    >
                      {restaurant.name}
                    </Text>
                    {restaurant.rating > 0 ? (
                      <StarBadge rating={restaurant.rating} />
                    ) : null}
                  </View>

                  <View className="mt-2.5 flex-row flex-wrap items-center gap-x-2.5 gap-y-1.5">
                    <Text className="text-[15px] font-semibold text-ink-soft">
                      {restaurant.cuisine}
                    </Text>
                    {restaurant.etaMin > 0 ? (
                      <>
                        <View className="h-[3px] w-[3px] rounded-full bg-ink-hint" />
                        <View className="flex-row items-center gap-1">
                          <Clock size={13} color="#8C8279" />
                          <Text className="text-[15px] font-medium text-ink-muted">
                            {restaurant.etaMin === restaurant.etaMax
                              ? `${restaurant.etaMin} min`
                              : `${restaurant.etaMin}–${restaurant.etaMax} min`}
                          </Text>
                        </View>
                      </>
                    ) : null}
                    {restaurant.deliveryFeeLabel ? (
                      <>
                        <View className="h-[3px] w-[3px] rounded-full bg-ink-hint" />
                        <View className="flex-row items-center gap-1">
                          <Bike size={14} color="#8C8279" />
                          <Text className="text-[15px] font-semibold text-ink-muted">
                            {restaurant.deliveryFeeLabel}
                          </Text>
                        </View>
                      </>
                    ) : null}
                  </View>
                </View>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  filtersRow: {
    gap: 10,
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 18,
    alignItems: "center",
  },
  avatarGlow: {
    ...Platform.select({
      ios: {
        shadowColor: "#EE5A24",
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.28,
        shadowRadius: 8,
      },
      android: { elevation: 3 },
      default: {},
    }),
  },
});
