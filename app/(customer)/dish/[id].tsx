import { logDev } from "@/lib/logDev";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { OverlayBack } from "@/components/ui/OverlayBack";
import { Button } from "@/components/ui/Button";
import { QuantityStepper } from "@/components/ui/QuantityStepper";
import { SelectableRow } from "@/components/ui/SelectableRow";
import { confirmCartReplacement, useCart } from "@/context/CartContext";
import type { Dish } from "@/data/mock";
import { trackDiscovery } from "@/lib/api/discovery";
import { getRestaurantMenu, likeMenuItem } from "@/lib/api/restaurants";
import { kvGet, kvSet } from "@/lib/auth/kvStore";
import { formatPrice } from "@/lib/format";
import { mapPublicMenuItem } from "@/lib/mapPublicMenuItem";
import { getRestaurantMeta } from "@/lib/restaurantMetaCache";

export default function DishScreen() {
  const { id, restaurantId } = useLocalSearchParams<{
    id: string;
    restaurantId?: string;
  }>();
  const dishId = Array.isArray(id) ? id[0] : id;
  const restoId = Array.isArray(restaurantId)
    ? restaurantId[0]
    : restaurantId;

  const [dish, setDish] = useState<Dish | undefined>();
  const [loading, setLoading] = useState(true);
  const cart = useCart();
  const insets = useSafeAreaInsets();
  const [quantity, setQuantity] = useState(1);
  const [liked, setLiked] = useState(false);

  useEffect(() => {
    if (!dishId) return;
    void kvGet("qs_menu_likes")
      .then((raw) => {
        const ids = raw ? (JSON.parse(raw) as unknown) : [];
        if (Array.isArray(ids) && ids.includes(dishId)) setLiked(true);
      })
      .catch((err) => logDev("dish", err));
  }, [dishId]);

  useEffect(() => {
    if (!dishId) return;
    if (!restoId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    void (async () => {
      setLoading(true);
      try {
        const page = await getRestaurantMenu(restoId);
        if (cancelled) return;
        const found = (page.items ?? []).find((item) => item.id === dishId);
        setDish(found ? mapPublicMenuItem(found, restoId) : undefined);
      } catch {
        if (!cancelled) setDish(undefined);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [dishId, restoId]);

  const optionGroups = dish?.optionGroups ?? [];
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>(
    {}
  );

  useEffect(() => {
    const initial: Record<string, string> = {};
    for (const group of dish?.optionGroups ?? []) {
      initial[group.id] = group.choices[0]?.label ?? "";
    }
    setSelectedOptions(initial);
  }, [dish?.id]);

  const note = useMemo(() => {
    const parts: string[] = [];
    for (const group of optionGroups) {
      const value = selectedOptions[group.id];
      if (value) parts.push(`${group.label} : ${value}`);
    }
    return parts.length ? parts.join(" · ") : undefined;
  }, [optionGroups, selectedOptions]);

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-cream-bg">
        <ActivityIndicator color="#EE5A24" size="large" />
      </View>
    );
  }

  if (!dish) {
    return (
      <View className="flex-1 items-center justify-center bg-cream-bg px-8">
        <Text className="mb-4 text-center text-[19px] font-extrabold text-ink">
          Plat introuvable
        </Text>
        <Button label="Retour" onPress={() => router.back()} />
      </View>
    );
  }

  const restaurantClosed =
    getRestaurantMeta(dish.restaurantId)?.openNow === false;

  const commitAdd = () => {
    cart.addItem(dish, quantity, note);
    trackDiscovery({ restaurantId: dish.restaurantId, kind: "add_to_cart" });
    router.back();
  };

  const handleAdd = async () => {
    if (restaurantClosed) return;
    if (cart.wouldReplaceCart(dish.restaurantId)) {
      const ok = await confirmCartReplacement(cart.restaurantName);
      if (!ok) return;
    }
    commitAdd();
  };

  return (
    <View className="flex-1 bg-cream-bg">
      <View className="h-[300px] bg-cream-border">
        {dish.image ? (
          <Image source={{ uri: dish.image }} style={{ flex: 1 }} contentFit="cover" />
        ) : null}
        <LinearGradient
          colors={["rgba(14,12,11,0.28)", "rgba(14,12,11,0)"]}
          style={{ position: "absolute", left: 0, right: 0, top: 0, height: 120 }}
        />
        <OverlayBack onPress={() => router.back()} />
      </View>

      <ScrollView
        className="-mt-6 flex-1 rounded-t-[28px] bg-cream-bg"
        contentContainerStyle={{ padding: 22, paddingBottom: 24 }}
        showsVerticalScrollIndicator={false}
      >
        <Text className="text-[26px] font-extrabold tracking-tight text-ink">
          {dish.name}
        </Text>
        <Text className="mt-2 text-[16px] font-extrabold text-brand">
          {formatPrice(dish.price)}
        </Text>
        {dish.description ? (
          <Text className="mt-3 text-[16px] leading-5 text-ink-muted">
            {dish.description}
          </Text>
        ) : null}

        {optionGroups.map((group) => (
          <View key={group.id} className="mt-6 gap-2">
            <Text className="text-[16px] font-extrabold text-ink">
              {group.label}
              {group.required ? " *" : ""}
            </Text>
            {group.choices.map((choice) => (
              <SelectableRow
                key={choice.label}
                label={choice.label}
                selected={selectedOptions[group.id] === choice.label}
                onPress={() =>
                  setSelectedOptions((prev) => ({
                    ...prev,
                    [group.id]: choice.label,
                  }))
                }
                left={
                  choice.image ? (
                    <View className="h-10 w-10 overflow-hidden rounded-xl">
                      <Image
                        source={{ uri: choice.image }}
                        style={{ width: "100%", height: "100%" }}
                        contentFit="cover"
                      />
                    </View>
                  ) : undefined
                }
              />
            ))}
          </View>
        ))}
      </ScrollView>

      <View
        className="border-t border-cream-border bg-cream-card px-[22px] pt-3.5"
        style={{ paddingBottom: Math.max(insets.bottom, 14) }}
      >
        {restoId && dishId ? (
          <Pressable
            onPress={() => {
              const next = !liked;
              setLiked(next);
              void kvGet("qs_menu_likes")
                .then((raw) => {
                  const ids = raw ? (JSON.parse(raw) as unknown) : [];
                  const set = new Set(Array.isArray(ids) ? ids.map(String) : []);
                  if (next) set.add(dishId);
                  else set.delete(dishId);
                  return kvSet("qs_menu_likes", JSON.stringify([...set]));
                })
                .catch((err) => logDev("dish", err));
              void likeMenuItem(restoId, dishId, next).catch(() => {
                setLiked(!next);
                Alert.alert("J’aime", "Impossible d’enregistrer ce j’aime.");
              });
            }}
            className="mb-3 self-start rounded-full bg-cream-bg px-3 py-1.5"
          >
            <Text className="text-[15px] font-bold text-ink">
              {liked ? "Aimé" : "J’aime"}
              {typeof dish?.likeCount === "number" ? ` · ${dish.likeCount}` : ""}
            </Text>
          </Pressable>
        ) : null}
        <View className="flex-row items-center gap-3.5">
          <QuantityStepper
            value={quantity}
            onIncrement={() => setQuantity((q) => q + 1)}
            onDecrement={() => setQuantity((q) => Math.max(1, q - 1))}
          />
          <Button
            label={
              restaurantClosed
                ? "Restaurant fermé"
                : `Ajouter · ${formatPrice(dish.price * quantity)}`
            }
            onPress={handleAdd}
            disabled={restaurantClosed}
            className="flex-1"
          />
        </View>
      </View>
    </View>
  );
}
