import { Image } from "expo-image";
import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Bag, ChevronRight } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/EmptyState";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { useAuth } from "@/context/AuthContext";
import {
  confirmCartReplacement,
  notifyDroppedLines,
  useCart,
} from "@/context/CartContext";
import { useOrderTracking } from "@/context/OrderTrackingContext";
import { ApiError } from "@/lib/api/client";
import { listOrders, type OrderListItem } from "@/lib/api/orders";
import { authRoutes } from "@/lib/auth/appRoutes";
import { formatPrice } from "@/lib/format";
import {
  loadOrderSnapshots,
  type OrderSnapshot,
} from "@/lib/orderSnapshot";
import {
  isActiveOrderStatus,
  isTerminalStatus,
  orderStatusLabel,
  shortOrderNumber,
} from "@/lib/orderStatus";
import { getRestaurantMeta } from "@/lib/restaurantMetaCache";
import { cardShadow } from "@/lib/shadows";

type Filter = "all" | "active" | "delivered" | "cancelled";

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "Toutes" },
  { key: "active", label: "En cours" },
  { key: "delivered", label: "Livrées" },
  { key: "cancelled", label: "Annulées" },
];

function displayImage(uri?: string) {
  return uri?.trim() || "";
}

function statusTone(status: string) {
  if (status === "DELIVERED") {
    return { bg: "bg-success/15", text: "text-success" };
  }
  if (status === "CANCELLED" || status === "DELIVERY_FAILED") {
    return { bg: "bg-red-50", text: "text-red-700" };
  }
  if (status === "PAYMENT_PENDING") {
    return { bg: "bg-amber/20", text: "text-amber" };
  }
  return { bg: "bg-brand-tint", text: "text-brand-dark" };
}

function itemSummary(order: OrderListItem, snap?: OrderSnapshot) {
  const lines = snap?.items ?? [];
  if (!lines.length) {
    const count = order.item_count || 0;
    return count > 0
      ? `${count} article${count > 1 ? "s" : ""}`
      : "Détail dans la commande";
  }
  const shown = lines.slice(0, 2).map((line) =>
    line.quantity > 1 ? `${line.quantity}× ${line.name}` : line.name
  );
  const extra = lines.length - shown.length;
  return extra > 0 ? `${shown.join(" · ")} · +${extra}` : shown.join(" · ");
}

function matchesFilter(order: OrderListItem, filter: Filter) {
  if (filter === "all") return true;
  if (filter === "active") return isActiveOrderStatus(order.status);
  if (filter === "delivered") return order.status === "DELIVERED";
  return order.status === "CANCELLED" || order.status === "DELIVERY_FAILED";
}

export default function Orders() {
  const cart = useCart();
  const { session } = useAuth();
  const { startTracking } = useOrderTracking();
  const [filter, setFilter] = useState<Filter>("all");
  const [items, setItems] = useState<OrderListItem[]>([]);
  const [snapshots, setSnapshots] = useState<OrderSnapshot[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!session) {
      setItems([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const page = await listOrders({ limit: 40 });
      setItems(page.items ?? []);
      if (session.accountId) {
        setSnapshots(await loadOrderSnapshots(session.accountId));
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.problem.userMessage
          : "Impossible de charger vos commandes."
      );
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    void load();
  }, [load]);

  const orders = useMemo(
    () => items.filter((o) => matchesFilter(o, filter)),
    [items, filter]
  );
  const counts = useMemo(
    () =>
      Object.fromEntries(
        FILTERS.map((f) => [
          f.key,
          items.filter((o) => matchesFilter(o, f.key)).length,
        ])
      ) as Record<Filter, number>,
    [items]
  );

  const openOrder = (order: OrderListItem) => {
    if (!isTerminalStatus(order.status) && order.status !== "DRAFT" && order.status !== "PAYMENT_PENDING") {
      startTracking(order.id);
      router.push(`/(customer)/tracking?id=${encodeURIComponent(order.id)}`);
      return;
    }
    router.push(`/(customer)/order/${order.id}`);
  };

  const reorder = async (order: OrderListItem) => {
    const snap = snapshots.find((s) => s.orderId === order.id);
    if (!snap || snap.items.length === 0) {
      router.push(`/(customer)/restaurant/${order.restaurant_id}`);
      return;
    }
    const restaurantId = snap.restaurantId || order.restaurant_id;
    if (cart.wouldReplaceCart(restaurantId)) {
      const ok = await confirmCartReplacement(cart.restaurantName);
      if (!ok) return;
    }
    const { added, dropped } = cart.reorder({
      restaurantId,
      restaurantName: snap.restaurantName || order.restaurant_name,
      items: snap.items.map((it) => ({
        dishId: it.dishId ?? "",
        restaurantId,
        name: it.name,
        image: it.image,
        price: it.price,
        quantity: it.quantity,
        note: it.note,
      })),
    });
    notifyDroppedLines(dropped);
    if (added === 0) {
      router.push(`/(customer)/restaurant/${order.restaurant_id}`);
      return;
    }
    router.push("/(customer)/(tabs)/cart");
  };

  return (
    <View className="flex-1 bg-cream-bg">
      <ScreenHeader title="Mes commandes" />

      <View className="bg-cream-card pb-3">
        <Text className="px-[22px] text-[15px] font-medium text-ink-muted">
          {session && !loading
            ? `${orders.length} commande${orders.length > 1 ? "s" : ""}`
            : "Historique"}
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{
            paddingHorizontal: 22,
            paddingTop: 12,
            gap: 8,
          }}
        >
          {FILTERS.map((f) => (
            <Chip
              key={f.key}
              label={counts[f.key] ? `${f.label} ${counts[f.key]}` : f.label}
              selected={filter === f.key}
              onPress={() => setFilter(f.key)}
            />
          ))}
        </ScrollView>
      </View>

      <SafeAreaView className="flex-1" edges={["bottom"]}>
        {!session ? (
          <EmptyState
            icon={<Bag size={28} color="#EE5A24" strokeWidth={1.7} />}
            title="Connectez-vous"
            subtitle="Vos commandes apparaissent ici après connexion."
            actionLabel="Se connecter"
            onAction={() => router.push(authRoutes().login)}
          />
        ) : loading ? (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator color="#EE5A24" />
          </View>
        ) : error ? (
          <EmptyState
            icon={<Bag size={28} color="#EE5A24" strokeWidth={1.7} />}
            title="Erreur"
            subtitle={error}
            actionLabel="Réessayer"
            onAction={() => void load()}
          />
        ) : orders.length === 0 ? (
          <EmptyState
            icon={<Bag size={28} color="#EE5A24" strokeWidth={1.7} />}
            title="Aucune commande"
            subtitle="Aucune commande dans cette catégorie."
            actionLabel="Voir toutes"
            onAction={() => setFilter("all")}
          />
        ) : (
          <ScrollView
            className="flex-1"
            contentContainerStyle={{ padding: 22, paddingBottom: 36, gap: 14 }}
            showsVerticalScrollIndicator={false}
          >
            {orders.map((order) => {
              const delivered = order.status === "DELIVERED";
              const active =
                !isTerminalStatus(order.status) &&
                order.status !== "DRAFT" &&
                order.status !== "PAYMENT_PENDING";
              const snap = snapshots.find((s) => s.orderId === order.id);
              const image = displayImage(
                snap?.items.find((line) => displayImage(line.image))?.image ||
                  snap?.image ||
                  getRestaurantMeta(order.restaurant_id)?.image
              );
              const tone = statusTone(order.status);
              const dateLabel = new Date(order.created_at).toLocaleDateString(
                "fr-FR",
                { day: "numeric", month: "short" }
              );
              const mark = (order.restaurant_name || "Q").trim().charAt(0).toUpperCase();
              return (
                <View
                  key={order.id}
                  className="overflow-hidden rounded-[22px] border border-cream-border bg-white"
                  style={cardShadow}
                >
                  <Pressable
                    onPress={() => openOrder(order)}
                    className="flex-row items-center gap-3.5 p-3.5 active:opacity-90"
                  >
                    <View className="h-14 w-14 items-center justify-center overflow-hidden rounded-2xl bg-brand-tint">
                      {image ? (
                        <Image
                          source={{ uri: image }}
                          style={{ width: "100%", height: "100%" }}
                          contentFit="cover"
                        />
                      ) : (
                        <Text className="text-[20px] font-extrabold text-brand">
                          {mark}
                        </Text>
                      )}
                    </View>

                    <View className="min-w-0 flex-1">
                      <View className="flex-row items-center gap-2">
                        <Text
                          numberOfLines={1}
                          className="flex-1 text-[17px] font-extrabold tracking-tight text-ink"
                        >
                          {order.restaurant_name}
                        </Text>
                        <Text className="text-[14px] font-semibold text-ink-muted">
                          {dateLabel}
                        </Text>
                        <ChevronRight size={16} color="#B0A594" />
                      </View>
                      <Text
                        numberOfLines={1}
                        className="mt-0.5 text-[15px] font-medium text-ink-muted"
                      >
                        {itemSummary(order, snap)}
                      </Text>
                      <View className="mt-2 flex-row items-center justify-between gap-2">
                        <Text className="text-[16px] font-extrabold text-ink">
                          {formatPrice(order.total_charged)}
                        </Text>
                        <View className={`rounded-full px-2.5 py-1 ${tone.bg}`}>
                          <Text className={`text-[13px] font-extrabold ${tone.text}`}>
                            {orderStatusLabel(order.status)}
                          </Text>
                        </View>
                      </View>
                      <Text className="mt-1 text-[13px] font-semibold text-ink-faint">
                        {shortOrderNumber(order.id)}
                      </Text>
                    </View>
                  </Pressable>

                  {delivered ? (
                    <View className="border-t border-cream-border px-3.5 pb-3.5 pt-3">
                      <Button
                        label="Commander à nouveau"
                        variant="primary"
                        size="md"
                        onPress={() => reorder(order)}
                      />
                    </View>
                  ) : active ? (
                    <Pressable
                      onPress={() => openOrder(order)}
                      className="border-t border-cream-border px-3.5 py-3 active:opacity-80"
                    >
                      <Text className="text-center text-[15px] font-extrabold text-brand">
                        Suivre la commande
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              );
            })}
          </ScrollView>
        )}
      </SafeAreaView>
    </View>
  );
}
