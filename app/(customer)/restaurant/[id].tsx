import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Share as RNShare,
  StyleSheet,
  Text,
  TextInput,
  View,
  Linking,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Bike, ChevronLeft, Clock, Heart, Plus, Share } from "@/components/icons";
import { StarBadge } from "@/components/ui/StarBadge";
import { useBootstrap } from "@/context/BootstrapContext";
import {
  confirmCartReplacement,
  notifyDroppedLines,
  useCart,
} from "@/context/CartContext";
import {
  MENU_CATEGORIES,
  type Dish,
  type MenuCategory,
  type Restaurant,
} from "@/data/mock";
import { createCartCode, getCartCode } from "@/lib/api/cartCodes";
import { trackDiscovery } from "@/lib/api/discovery";
import { getRestaurantMenu, restaurantBrochureUrl } from "@/lib/api/restaurants";
import { formatPrice } from "@/lib/format";
import { mapDiscoveryRestaurant } from "@/lib/mapDiscoveryRestaurant";
import { mapPublicMenuItem } from "@/lib/mapPublicMenuItem";
import {
  rememberFromDiscovery,
  rememberFromRestaurant,
} from "@/lib/restaurantMetaCache";
import { badgeShadow, softShadow } from "@/lib/shadows";

export default function RestaurantScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const restaurantId = Array.isArray(id) ? id[0] : id;
  const { restaurants: discovery, loading: discoveryLoading } = useBootstrap();
  const apiRestaurant = useMemo(() => {
    if (!restaurantId) return undefined;
    const found = discovery.find((r) => r.id === restaurantId);
    return found ? mapDiscoveryRestaurant(found) : undefined;
  }, [discovery, restaurantId]);
  const restaurant: Restaurant | undefined = apiRestaurant;

  const [menu, setMenu] = useState<Dish[]>([]);
  const [menuLoading, setMenuLoading] = useState(!!apiRestaurant);
  const [menuError, setMenuError] = useState("");
  const [tableCode, setTableCode] = useState("");
  const [codeNote, setCodeNote] = useState("");

  useEffect(() => {
    if (!restaurantId || !restaurant) return;
    rememberFromRestaurant(restaurant);
    const found = discovery.find((r) => r.id === restaurantId);
    if (found) rememberFromDiscovery(found);
  }, [discovery, restaurant, restaurantId]);

  useEffect(() => {
    if (!restaurantId) return;
    let cancelled = false;
    const load = async () => {
      setMenuLoading(true);
      setMenuError("");
      try {
        const page = await getRestaurantMenu(restaurantId);
        if (cancelled) return;
        const mapped = (page.items ?? []).map((item) =>
          mapPublicMenuItem(item, restaurantId)
        );
        setMenu(mapped);
        trackDiscovery({ restaurantId, kind: "menu_view" });
        if (!mapped.length) {
          setMenuError("Aucun plat disponible pour le moment.");
        }
      } catch {
        if (cancelled) return;
        setMenu([]);
        setMenuError("Menu indisponible pour le moment.");
      } finally {
        if (!cancelled) setMenuLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [restaurantId]);

  const availableCategories = useMemo(
    () =>
      MENU_CATEGORIES.filter((cat) =>
        menu.some((d) => d.categories.includes(cat))
      ),
    [menu]
  );
  const [category, setCategory] = useState<MenuCategory>("Populaire");
  const [favorite, setFavorite] = useState(false);
  const insets = useSafeAreaInsets();
  const cart = useCart();

  const shareTableCode = async () => {
    if (!restaurantId || cart.restaurantId !== restaurantId || cart.items.length === 0) {
      setCodeNote("Ajoutez d’abord des plats de ce restaurant.");
      return;
    }
    try {
      const created = await createCartCode(
        restaurantId,
        cart.items.map((item) => ({
          item_id: item.dishId,
          quantity: item.quantity,
        }))
      );
      setTableCode(created.code);
      setCodeNote(`Code table ${created.code}`);
    } catch {
      setCodeNote("Impossible de créer le code table.");
    }
  };

  const openTableCode = async () => {
    const code = tableCode.trim();
    if (code.length < 4) return;
    try {
      const snap = await getCartCode(code);
      if (snap.expired) {
        setCodeNote("Ce code a expiré.");
        return;
      }
      if (cart.wouldReplaceCart(snap.restaurant_id)) {
        const ok = await confirmCartReplacement(cart.restaurantName);
        if (!ok) return;
      }
      const { added, dropped } = cart.reorder({
        restaurantId: snap.restaurant_id,
        restaurantName: restaurant?.name || "Restaurant",
        items: snap.items.map((line) => ({
          dishId: line.item_id,
          restaurantId: snap.restaurant_id,
          name: line.name || "Plat",
          image: "",
          price: line.unit_price ?? 0,
          quantity: line.quantity,
        })),
      });
      notifyDroppedLines(dropped);
      if (added === 0) {
        setCodeNote("Aucun article de ce code n’a pu être ajouté.");
        return;
      }
      router.push("/(customer)/(tabs)/cart");
    } catch {
      setCodeNote("Code table introuvable.");
    }
  };

  if (!restaurant && discoveryLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-cream-bg">
        <ActivityIndicator color="#EE5A24" size="large" />
      </View>
    );
  }

  if (!restaurant) {
    return (
      <View className="flex-1 items-center justify-center bg-cream-bg px-8">
        <Text className="mb-3 text-center text-[19px] font-extrabold text-ink">
          Restaurant introuvable
        </Text>
        <Text className="mb-6 text-center text-[16px] text-ink-muted">
          Ce restaurant n’est plus disponible dans la découverte.
        </Text>
        <Pressable
          onPress={() => router.back()}
          className="rounded-2xl bg-brand px-5 py-3 active:opacity-90"
        >
          <Text className="text-[16px] font-bold text-white">Retour</Text>
        </Pressable>
      </View>
    );
  }

  const activeCategory = availableCategories.includes(category)
    ? category
    : availableCategories[0] ?? "Populaire";
  const dishes = menu.filter((d) => d.categories.includes(activeCategory));
  const cover = restaurant.image || menu.find((dish) => dish.image)?.image || "";
  const showCartBar = cart.itemCount > 0 && cart.restaurantId === restaurant.id;
  const isClosed =
    restaurant.promoBadge === "Fermé" ||
    discovery.find((r) => r.id === restaurant.id)?.open_now === false;

  return (
    <View className="flex-1 bg-cream-bg">
      <View className="h-[248px] bg-[#2A2118]">
        {cover ? (
          <Image
            source={{ uri: cover }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
          />
        ) : null}
        <LinearGradient
          colors={["rgba(14,12,11,0.55)", "rgba(14,12,11,0.08)", "rgba(14,12,11,0.35)"]}
          locations={[0, 0.45, 1]}
          style={StyleSheet.absoluteFill}
        />
        <View
          className="absolute left-0 right-0 flex-row items-center justify-between px-5"
          style={{ top: insets.top + 6 }}
        >
          <Pressable
            onPress={() => router.back()}
            className="h-10 w-10 items-center justify-center rounded-full bg-white active:bg-cream-card"
            style={badgeShadow}
          >
            <ChevronLeft size={20} />
          </Pressable>
          <View className="flex-row gap-2.5">
            <Pressable
              onPress={() => setFavorite((v) => !v)}
              className="h-10 w-10 items-center justify-center rounded-full bg-white active:bg-cream-card"
              style={badgeShadow}
            >
              <Heart
                size={18}
                color={favorite ? "#EE5A24" : "#211C18"}
                filled={favorite}
              />
            </Pressable>
            <Pressable
              onPress={() =>
                RNShare.share({
                  message: `Découvre ${restaurant.name} sur Quick Serve — ${restaurant.cuisine}, ${restaurant.etaMin}-${restaurant.etaMax} min.`,
                })
              }
              className="h-10 w-10 items-center justify-center rounded-full bg-white active:bg-cream-card"
              style={badgeShadow}
            >
              <Share size={18} color="#211C18" strokeWidth={2} />
            </Pressable>
          </View>
        </View>
      </View>

      <View className="-mt-7 flex-1 overflow-hidden rounded-t-[28px] bg-white">
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingBottom: showCartBar ? 110 + insets.bottom : 36,
          }}
          stickyHeaderIndices={[1]}
        >
          <View className="px-[22px] pb-4 pt-6">
            {restaurant.promoBadge ? (
              <View className="mb-3 self-start rounded-full bg-brand-tint px-3 py-1">
                <Text className="text-[13px] font-bold text-brand-dark">
                  {restaurant.promoBadge}
                </Text>
              </View>
            ) : null}
            <Text className="text-[26px] font-extrabold tracking-tight text-ink">
              {restaurant.name}
            </Text>
            {apiRestaurant ? (
              <Pressable
                onPress={() =>
                  void Linking.openURL(restaurantBrochureUrl(restaurant.id))
                }
                className="mt-2 self-start"
              >
                <Text className="text-[15px] font-bold text-brand">
                  Brochure PDF du menu
                </Text>
              </Pressable>
            ) : null}
            {isClosed ? (
              <View className="mt-3 rounded-2xl bg-red-50 px-3.5 py-2.5">
                <Text className="text-[15px] font-bold text-red-700">
                  Fermé — n’accepte pas de commande pour le moment
                </Text>
              </View>
            ) : null}
            <View className="mb-4 mt-2.5 flex-row flex-wrap items-center gap-2">
              {restaurant.rating > 0 ? (
                <StarBadge rating={restaurant.rating} variant="pill" />
              ) : null}
              {restaurant.ratingCountLabel ? (
                <Text className="text-[16px] font-semibold text-ink-muted">
                  ({restaurant.ratingCountLabel})
                </Text>
              ) : null}
              <Text className="text-[16px] font-semibold text-ink-muted">
                {restaurant.cuisine}
              </Text>
            </View>

            <View className="flex-row gap-2.5">
              <View className="flex-1 rounded-2xl border border-cream-border bg-cream-card px-3 py-3" style={softShadow}>
                <View className="mb-1.5 flex-row items-center justify-center gap-1">
                  <Bike
                    size={14}
                    color={
                      restaurant.deliveryFeeLabel && restaurant.deliveryFee === 0
                        ? "#17B877"
                        : "#8C8279"
                    }
                  />
                  <Text className="text-[13px] font-semibold text-ink-muted">
                    Livraison
                  </Text>
                </View>
                <Text
                  className={`text-center text-[16px] font-extrabold ${
                    restaurant.deliveryFeeLabel && restaurant.deliveryFee === 0
                      ? "text-success"
                      : "text-ink"
                  }`}
                >
                  {restaurant.deliveryFeeLabel || "Au devis"}
                </Text>
              </View>
              <View className="flex-1 rounded-2xl border border-cream-border bg-cream-card px-3 py-3" style={softShadow}>
                <View className="mb-1.5 flex-row items-center justify-center gap-1">
                  <Clock size={13} color="#8C8279" />
                  <Text className="text-[13px] font-semibold text-ink-muted">Temps</Text>
                </View>
                <Text className="text-center text-[16px] font-extrabold text-ink">
                  {restaurant.etaMin > 0
                    ? restaurant.etaMin === restaurant.etaMax
                      ? `${restaurant.etaMin} min`
                      : `${restaurant.etaMin}–${restaurant.etaMax} min`
                    : "—"}
                </Text>
              </View>
              <View className="flex-1 rounded-2xl border border-cream-border bg-cream-card px-3 py-3" style={softShadow}>
                <Text className="mb-1.5 text-center text-[13px] font-semibold text-ink-muted">
                  Min. commande
                </Text>
                <Text className="text-center text-[16px] font-extrabold text-ink">
                  {restaurant.minOrder} XAF
                </Text>
              </View>
            </View>
          </View>

          <View className="border-b border-cream-border bg-white">
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{
                gap: 4,
                paddingHorizontal: 14,
                paddingTop: 4,
                alignItems: "flex-end",
              }}
            >
              {availableCategories.map((cat) => {
                const active = activeCategory === cat;
                return (
                  <Pressable
                    key={cat}
                    onPress={() => setCategory(cat)}
                    className="px-2"
                  >
                    <Text
                      className={`pb-3 text-[16px] ${
                        active
                          ? "font-extrabold text-ink"
                          : "font-semibold text-ink-muted"
                      }`}
                    >
                      {cat}
                    </Text>
                    <View
                      className={`h-[2.5px] rounded-full ${
                        active ? "bg-brand" : "bg-transparent"
                      }`}
                    />
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          <View className="gap-1 bg-white px-[22px] pt-2">
            {menuLoading ? (
              <View className="items-center py-16">
                <ActivityIndicator color="#EE5A24" />
                <Text className="mt-3 text-[15px] font-medium text-ink-muted">
                  Chargement du menu…
                </Text>
              </View>
            ) : null}
            {menuError && !menuLoading ? (
              <Text className="py-8 text-center text-[16px] font-medium text-ink-muted">
                {menuError}
              </Text>
            ) : null}
            {!menuLoading
              ? dishes.map((dish, i) => (
              <View key={dish.id}>
                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: "/(customer)/dish/[id]",
                      params: { id: dish.id, restaurantId: restaurant.id },
                    })
                  }
                  className="flex-row gap-4 py-4 active:opacity-90"
                >
                  <View className="min-w-0 flex-1 justify-between py-0.5">
                    <View>
                      <Text className="text-[17px] font-extrabold tracking-tight text-ink">
                        {dish.name}
                      </Text>
                      <Text
                        numberOfLines={2}
                        className="mt-1.5 text-[15px] leading-[1.45] text-ink-muted"
                      >
                        {dish.description}
                      </Text>
                    </View>
                    <Text className="mt-3 text-[17px] font-extrabold text-ink">
                      {formatPrice(dish.price)}
                    </Text>
                  </View>
                  <View className="relative h-[112px] w-[112px]">
                    <View
                      className="h-full w-full overflow-hidden rounded-[18px]"
                      style={softShadow}
                    >
                      <Image
                        source={{ uri: dish.image }}
                        style={{ flex: 1 }}
                        contentFit="cover"
                      />
                    </View>
                    <Pressable
                      onPress={() => {
                        if (isClosed) return;
                        router.push({
                          pathname: "/(customer)/dish/[id]",
                          params: { id: dish.id, restaurantId: restaurant.id },
                        });
                      }}
                      className={`absolute -bottom-1.5 -right-1.5 h-9 w-9 items-center justify-center rounded-full ${
                        isClosed ? "bg-ink-muted" : "bg-brand active:bg-brand-dark"
                      }`}
                      style={styles.addShadow}
                    >
                      <Plus size={20} color="#fff" strokeWidth={2.6} />
                    </Pressable>
                  </View>
                </Pressable>
                {i < dishes.length - 1 ? (
                  <View className="h-px bg-cream-border" />
                ) : null}
              </View>
            ))
              : null}
            {!menuLoading && dishes.length === 0 && !menuError ? (
              <Text className="py-12 text-center text-[16px] font-medium text-ink-muted">
                Aucun plat dans cette catégorie.
              </Text>
            ) : null}
          </View>
        </ScrollView>
      </View>

      {restaurantId?.startsWith("REST-") ? (
        <View
          className="absolute left-[22px] right-[22px] rounded-2xl border border-cream-border bg-white px-3 py-3"
          style={{
            bottom: showCartBar
              ? Math.max(insets.bottom, 14) + 68
              : Math.max(insets.bottom, 14),
          }}
        >
          <Text className="mb-2 text-[14px] font-bold text-ink-muted">
            CODE TABLE
          </Text>
          <View className="flex-row items-center gap-2">
            <TextInput
              value={tableCode}
              onChangeText={(value) => {
                setTableCode(value.toUpperCase());
                if (codeNote) setCodeNote("");
              }}
              autoCapitalize="characters"
              placeholder="QR ou code"
              placeholderTextColor="#A79C8D"
              className="h-11 flex-1 rounded-xl bg-cream-bg px-3 text-[16px] font-bold text-ink"
            />
            <Pressable
              onPress={() => void openTableCode()}
              className="h-11 items-center justify-center rounded-xl bg-ink px-3"
            >
              <Text className="text-[15px] font-bold text-white">Ouvrir</Text>
            </Pressable>
            <Pressable
              onPress={() => void shareTableCode()}
              className="h-11 items-center justify-center rounded-xl bg-brand px-3"
            >
              <Text className="text-[15px] font-bold text-white">Créer</Text>
            </Pressable>
          </View>
          {codeNote ? (
            <Text className="mt-2 text-[14px] font-semibold text-ink-soft">
              {codeNote}
            </Text>
          ) : null}
        </View>
      ) : null}

      {showCartBar ? (
        <View
          className="absolute left-[22px] right-[22px]"
          style={{ bottom: Math.max(insets.bottom, 14) }}
        >
          <Pressable
            onPress={() => router.push("/(customer)/(tabs)/cart")}
            className="h-[56px] flex-row items-center justify-between rounded-2xl bg-ink px-5 active:bg-ink-soft"
            style={styles.cartShadow}
          >
            <View className="h-7 min-w-[28px] items-center justify-center rounded-full bg-brand px-2">
              <Text className="text-[15px] font-extrabold text-white">
                {cart.itemCount}
              </Text>
            </View>
            <Text className="text-[17px] font-extrabold text-white">
              Voir le panier
            </Text>
            <Text className="text-[16px] font-bold text-white">
              {formatPrice(cart.total)}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  addShadow: {
    shadowColor: "#EE5A24",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.45,
    shadowRadius: 10,
    elevation: 4,
  },
  cartShadow: {
    shadowColor: "#211C18",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.22,
    shadowRadius: 20,
    elevation: 8,
  },
});
