import { Image } from "expo-image";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button } from "@/components/ui/Button";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { useAuth } from "@/context/AuthContext";
import {
  confirmCartReplacement,
  notifyDroppedLines,
  useCart,
} from "@/context/CartContext";
import { useOrderTracking } from "@/context/OrderTrackingContext";
import { useProfile } from "@/context/ProfileContext";
import { settlePendingCart } from "@/lib/checkout/pendingCart";
import { useRepayOrder } from "@/lib/checkout/useRepayOrder";
import { CashNotice } from "@/components/CashNotice";
import { DeliveryCodeCard } from "@/components/DeliveryCodeCard";
import { ApiError } from "@/lib/api/client";
import {
  cancelOrder,
  claimOrder,
  decideItemAdjustment,
  getCancellation,
  getDeliveryCode,
  getOrder,
  rateOrder,
  updateDeliveryAddress,
  type CancellationPreview,
  type ClaimReason,
  type DeliveryCode,
  type Order,
} from "@/lib/api/orders";
import { canShowDeliveryCode } from "@/lib/orderStatus";
import { formatPrice } from "@/lib/format";
import {
  findOrderSnapshot,
  loadOrderSnapshots,
  type OrderSnapshot,
} from "@/lib/orderSnapshot";
import {
  isTerminalStatus,
  orderStatusLabel,
  shortOrderNumber,
} from "@/lib/orderStatus";
import { softShadow } from "@/lib/shadows";

function ScorePicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <View className="mb-3">
      <Text className="mb-2 text-[15px] font-bold text-ink">{label}</Text>
      <View className="flex-row gap-2">
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable
            key={n}
            onPress={() => onChange(n)}
            className={`h-10 flex-1 items-center justify-center rounded-xl ${
              value === n ? "bg-brand" : "bg-cream-bg"
            }`}
          >
            <Text
              className={`text-[16px] font-extrabold ${
                value === n ? "text-white" : "text-ink"
              }`}
            >
              {n}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export default function OrderDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const cart = useCart();
  const { lastOrder, startTracking, deliveryCode, patchLastOrder } =
    useOrderTracking();
  const { clearPromo } = useProfile();
  const repay = useRepayOrder(id);
  const [localCode, setLocalCode] = useState<DeliveryCode | null>(null);
  const [codeExpired, setCodeExpired] = useState(false);
  const [order, setOrder] = useState<Order | null>(null);
  const [snapshot, setSnapshot] = useState<OrderSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [cancellation, setCancellation] = useState<CancellationPreview | null>(
    null
  );
  const [cancelling, setCancelling] = useState(false);
  const [rating, setRating] = useState({
    punctuality: 5,
    respect: 5,
    communication: 5,
    orderCare: 5,
    restaurant_rating: 5,
    comment: "",
  });
  const [ratingBusy, setRatingBusy] = useState(false);
  const [rated, setRated] = useState(false);
  const [addressDraft, setAddressDraft] = useState("");
  const [addressBusy, setAddressBusy] = useState(false);
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimNote, setClaimNote] = useState("");

  const load = useCallback(async (silent = false) => {
    if (!id) return;
    if (!silent) setLoading(true);
    setError("");
    try {
      const next = await getOrder(id);
      setOrder(next);
      setAddressDraft(next.dropoff_address || "");
      setRated(!!next.rated);
      if (session?.accountId) {
        const snaps = await loadOrderSnapshots(session.accountId);
        setSnapshot(findOrderSnapshot(snaps, id) ?? null);
      }
      try {
        const preview = await getCancellation(id);
        setCancellation(preview);
      } catch {
        setCancellation(null);
      }
      if (canShowDeliveryCode(next.status)) {
        try {
          setLocalCode(await getDeliveryCode(id));
          setCodeExpired(false);
        } catch (codeErr) {
          setLocalCode(null);
          setCodeExpired(
            codeErr instanceof ApiError &&
              codeErr.problem.code === "delivery_code_expired"
          );
        }
      } else {
        setLocalCode(null);
        setCodeExpired(false);
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.problem.userMessage
          : "Commande introuvable."
      );
    } finally {
      setLoading(false);
    }
  }, [id, session?.accountId]);

  useEffect(() => {
    void load();
  }, [load]);

  // A card/Mobile Money payment confirms out of band (return_url deep link):
  // while the order is pending, refresh on focus, on return to foreground and
  // every few seconds.
  const pendingPay = order?.status === "PAYMENT_PENDING";
  const refreshing = useRef(false);
  const silentRefresh = useCallback(async () => {
    if (!id || refreshing.current) return;
    refreshing.current = true;
    try {
      const next = await getOrder(id);
      setOrder((prev) => (prev && prev.status === next.status ? prev : next));
      if (next.status !== "PAYMENT_PENDING") patchLastOrder({ status: next.status }, id);
    } catch {
      // keep the last known state
    } finally {
      refreshing.current = false;
    }
  }, [id, patchLastOrder]);

  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      if (pendingPay) void silentRefresh();
    }, [pendingPay, silentRefresh])
  );

  useEffect(() => {
    if (!pendingPay) return;
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void silentRefresh();
    });
    const timer = setInterval(() => void silentRefresh(), 5000);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, [pendingPay, silentRefresh]);

  // Checkout kept the cart while this order was unpaid: empty it once paid.
  useEffect(() => {
    if (!order) return;
    settlePendingCart(order.id, order.status, () => {
      cart.clearCart();
      clearPromo();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order?.id, order?.status]);

  const onRepay = async () => {
    const next = await repay.repay();
    if (next) await silentRefresh();
  };

  const items =
    (lastOrder?.orderId === id ? lastOrder.items : null) ?? snapshot?.items ?? [];

  const onCancel = () => {
    if (!id || !cancellation?.cancelable) return;
    Alert.alert(
      "Annuler la commande",
      cancellation.fee > 0
        ? `Frais ${formatPrice(cancellation.fee)} · remboursement ${formatPrice(cancellation.refund)}.${
            order?.payment_method === "wallet"
              ? " Ce montant est recrédité tout de suite sur le portefeuille."
              : " Pour les espèces, le Mobile Money et la carte, aucun remboursement automatique n’est lancé."
          }`
        : order?.payment_method === "wallet"
          ? "L’annulation est gratuite. Le montant payé revient sur le portefeuille."
          : "L’annulation est gratuite à ce stade.",
      [
        { text: "Garder", style: "cancel" },
        {
          text: "Annuler",
          style: "destructive",
          onPress: () => {
            void (async () => {
              setCancelling(true);
              try {
                const next = await cancelOrder(id, "changement d'avis");
                setOrder(next);
                setCancellation({ ...cancellation, cancelable: false });
                patchLastOrder({ status: next.status }, id);
              } catch (err) {
                if (err instanceof ApiError && err.problem.code === "order_modified") {
                  await load();
                  Alert.alert(
                    "Commande mise à jour",
                    "L’état a changé. Vérifiez les frais, puis réessayez."
                  );
                } else if (
                  err instanceof ApiError &&
                  err.problem.code === "transition_forbidden"
                ) {
                  // Often the first attempt went through and only its answer
                  // was lost: read the order before telling the customer no.
                  const fresh = await getOrder(id).catch(() => null);
                  if (fresh) {
                    setOrder(fresh);
                    patchLastOrder({ status: fresh.status }, id);
                  }
                  if (fresh?.status === "CANCELLED") {
                    setCancellation({ ...cancellation, cancelable: false });
                  } else {
                    await load();
                    Alert.alert(
                      "Annulation impossible",
                      "Cette commande ne peut plus être annulée."
                    );
                  }
                } else {
                  Alert.alert(
                    "Annulation impossible",
                    err instanceof ApiError
                      ? err.problem.userMessage
                      : "Réessayez plus tard."
                  );
                }
              } finally {
                setCancelling(false);
              }
            })();
          },
        },
      ]
    );
  };

  const onRate = async () => {
    if (!id) return;
    setRatingBusy(true);
    try {
      await rateOrder(id, {
        punctuality: rating.punctuality,
        respect: rating.respect,
        communication: rating.communication,
        orderCare: rating.orderCare,
        restaurant_rating: rating.restaurant_rating,
        comment: rating.comment.trim().slice(0, 1000) || undefined,
      });
      setRated(true);
      patchLastOrder({ rated: true });
    } catch (err) {
      const code = err instanceof ApiError ? err.problem.code : "";
      Alert.alert(
        "Avis non envoyé",
        code === "order_not_delivered"
          ? "Vous pourrez noter après la livraison."
          : code === "already_rated"
            ? "Cette commande est déjà notée."
            : code === "courier_unassigned"
              ? "Aucun livreur n’est associé à cette commande."
              : code === "rating_comment_too_long"
                ? "Le commentaire dépasse 1000 caractères."
                : err instanceof ApiError
                  ? err.problem.userMessage
                  : "Réessayez plus tard."
      );
    } finally {
      setRatingBusy(false);
    }
  };

  const saveAddress = async () => {
    if (!id || !addressDraft.trim()) return;
    setAddressBusy(true);
    try {
      const change = await updateDeliveryAddress(id, {
        lat: order?.dropoff_lat,
        lng: order?.dropoff_lng,
        address: addressDraft.trim(),
        notes: order?.dropoff_notes,
      });
      setOrder(change.order);
      const totals =
        change.new_total != null
          ? `Nouveau total ${formatPrice(change.new_total)}${
              change.previous_total != null
                ? ` (avant ${formatPrice(change.previous_total)})`
                : ""
            }${
              change.delivery_fee != null
                ? ` · livraison ${formatPrice(change.delivery_fee)}`
                : ""
            }`
          : change.order.dropoff_address || addressDraft.trim();
      Alert.alert("Adresse mise à jour", totals);
    } catch (err) {
      const code = err instanceof ApiError ? err.problem.code : "";
      Alert.alert(
        "Adresse non modifiée",
        code === "different_city"
          ? "Cette adresse est dans une autre ville. Le restaurant ne livre pas là."
          : code === "payment_adjustment_required"
            ? "La commande est déjà payée. Une régularisation est nécessaire avant de changer l’adresse."
            : code === "address_not_editable"
              ? "Il est trop tard pour changer l’adresse : le livreur est déjà proche."
              : err instanceof ApiError
                ? err.problem.userMessage
                : "Réessayez plus tard."
      );
    } finally {
      setAddressBusy(false);
    }
  };

  const onClaim = (reason: ClaimReason) => {
    if (!id) return;
    const itemIds = items
      .map((item) => item.dishId)
      .filter((value): value is string => !!value);
    setClaimBusy(true);
    void claimOrder(id, {
      kind: reason,
      description: claimNote.trim() || undefined,
      item_ids: itemIds.length ? itemIds : undefined,
    })
      .then(() => {
        Alert.alert(
          "Réclamation envoyée",
          "Le montant est recalculé côté serveur. Le suivi de la réclamation n’est pas encore consultable."
        );
      })
      .catch((err) => {
        Alert.alert(
          "Réclamation impossible",
          err instanceof ApiError
            ? err.problem.code === "invalid_claim_kind"
              ? "Ce motif de réclamation n’est pas reconnu."
              : err.problem.userMessage
            : "Réessayez plus tard."
        );
      })
      .finally(() => setClaimBusy(false));
  };

  const reorder = async () => {
    const restaurantId = order?.restaurant_id ?? snapshot?.restaurantId;
    const restaurantName =
      order?.restaurant_name ?? snapshot?.restaurantName ?? "Restaurant";
    if (!restaurantId || items.length === 0) {
      Alert.alert(
        "Recommande impossible",
        "Le détail des articles n’est plus disponible pour cette commande."
      );
      return;
    }
    // Same rules as the order list: ask before replacing another restaurant's
    // cart, and say which lines could not be added.
    if (cart.wouldReplaceCart(restaurantId)) {
      const ok = await confirmCartReplacement(cart.restaurantName);
      if (!ok) return;
    }
    const { added, dropped } = cart.reorder({
      restaurantId,
      restaurantName,
      items: items.map((it) => ({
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
      router.push(`/(customer)/restaurant/${restaurantId}`);
      return;
    }
    router.push("/(customer)/(tabs)/cart");
  };

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-cream-bg">
        <ActivityIndicator color="#EE5A24" />
      </View>
    );
  }

  if (!order) {
    return (
      <View className="flex-1 bg-cream-bg">
        <ScreenHeader title="Commande" />
        <View className="flex-1 items-center justify-center px-8">
          <Text className="mb-4 text-center text-[17px] font-bold text-ink">
            {error || "Commande introuvable"}
          </Text>
          <Button label="Mes commandes" onPress={() => router.replace("/(customer)/orders")} />
        </View>
      </View>
    );
  }

  const canTrack = !isTerminalStatus(order.status) && order.status !== "DRAFT";
  const canEditAddress =
    order.status === "PAID" ||
    order.status === "ACCEPTED" ||
    order.status === "PREPARING" ||
    order.status === "READY" ||
    order.status === "COURIER_ASSIGNED" ||
    order.status === "AT_RESTAURANT" ||
    order.status === "PICKED_UP" ||
    order.status === "DELIVERING";
  const canClaim =
    order.status === "DELIVERED" || order.status === "DELIVERY_FAILED";
  const canRate = order.status === "DELIVERED" && !rated;
  // Deux sources : le suivi en direct et la lecture de cet écran. Après une
  // régénération, la plus récente (expiration la plus lointaine) est la bonne.
  const trackedCode = lastOrder?.orderId === order.id ? deliveryCode : null;
  const code =
    trackedCode && localCode
      ? Date.parse(localCode.expires_at) > Date.parse(trackedCode.expires_at)
        ? localCode
        : trackedCode
      : (trackedCode ?? localCode);
  const showCode = !!code || codeExpired;

  return (
    <View className="flex-1 bg-cream-bg">
      <ScreenHeader title={shortOrderNumber(order.id)} />
      <SafeAreaView className="flex-1" edges={["bottom"]}>
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ padding: 22, paddingBottom: 36 }}
          showsVerticalScrollIndicator={false}
        >
          <View
            style={softShadow}
            className="mb-4 rounded-[22px] border border-cream-border bg-white px-4 py-4"
          >
            <Text className="text-[14px] font-bold tracking-wide text-ink-muted">
              STATUT
            </Text>
            <Text className="mt-1 text-[22px] font-extrabold text-ink">
              {orderStatusLabel(order.status)}
            </Text>
            <Text className="mt-1 text-[16px] font-semibold text-ink-muted">
              {order.restaurant_name || snapshot?.restaurantName || "Restaurant"}
            </Text>
            {order.dropoff_address ? (
              <Text className="mt-2 text-[15px] font-medium text-ink-muted">
                {order.dropoff_address}
              </Text>
            ) : null}
            {canEditAddress ? (
              <View className="mt-3 gap-2">
                <TextInput
                  value={addressDraft}
                  onChangeText={setAddressDraft}
                  placeholder="Nouvelle adresse de livraison"
                  placeholderTextColor="#A79C8D"
                  className="h-12 rounded-2xl border border-cream-border bg-cream-bg px-3 text-[16px] font-medium text-ink"
                />
                <Button
                  label="Mettre à jour l’adresse"
                  variant="outline"
                  loading={addressBusy}
                  onPress={() => void saveAddress()}
                />
              </View>
            ) : null}
          </View>

          {order.status === "PAYMENT_PENDING" || order.status === "DRAFT" ? (
            <View
              style={softShadow}
              className="mb-4 gap-2.5 rounded-[22px] border border-cream-border bg-white px-4 py-4"
            >
              <Text className="text-[16px] font-extrabold text-ink">
                {order.status === "DRAFT"
                  ? "Cette commande n’est pas payée"
                  : "Paiement en attente"}
              </Text>
              <Text className="text-[14px] font-medium text-ink-muted">
                Paiement : {repay.selectedPayment.label}
              </Text>
              {repay.selectedPayment.needsPayerRef ? (
                <TextInput
                  value={repay.payerRef}
                  onChangeText={repay.setPayerRef}
                  keyboardType="phone-pad"
                  placeholder="670000000"
                  placeholderTextColor="#A79C8D"
                  className="h-12 rounded-2xl border border-cream-border bg-cream-bg px-3 text-[16px] font-semibold text-ink"
                />
              ) : null}
              {repay.error ? (
                <Text className="text-[14px] font-semibold text-red-500">
                  {repay.error}
                </Text>
              ) : null}
              <Button
                label="Payer à nouveau"
                loading={repay.busy}
                onPress={() => void onRepay()}
              />
              <Button
                label="Changer de moyen de paiement"
                variant="outline"
                onPress={() => router.push("/(customer)/payment-methods")}
              />
            </View>
          ) : null}

          <CashNotice order={order} />

          {showCode ? (
            <DeliveryCodeCard
              orderId={order.id}
              code={code}
              expired={codeExpired}
              onChange={(next) => {
                setLocalCode(next);
                setCodeExpired(false);
              }}
            />
          ) : null}

          {items.length > 0 ? (
            <View
              style={softShadow}
              className="mb-4 overflow-hidden rounded-[22px] border border-cream-border bg-white"
            >
              {items.map((item, i) => (
                <View
                  key={`${item.name}-${i}`}
                  className={`flex-row items-center gap-3 px-3.5 py-3.5 ${
                    i < items.length - 1 ? "border-b border-cream-border" : ""
                  }`}
                >
                  <View className="h-12 w-12 overflow-hidden rounded-[12px] bg-cream-bg">
                    {item.image ? (
                      <Image
                        source={{ uri: item.image }}
                        style={{ width: "100%", height: "100%" }}
                        contentFit="cover"
                      />
                    ) : null}
                  </View>
                  <Text className="min-w-0 flex-1 text-[16px] font-bold text-ink">
                    {item.quantity}× {item.name}
                  </Text>
                  <Text className="text-[16px] font-bold text-ink">
                    {formatPrice(item.price * item.quantity)}
                  </Text>
                </View>
              ))}
            </View>
          ) : (
            <Text className="mb-4 text-[15px] font-medium text-ink-muted">
              {order.item_count
                ? `${order.item_count} article${order.item_count > 1 ? "s" : ""}`
                : "Détail des articles indisponible."}
            </Text>
          )}

          <View
            style={softShadow}
            className="mb-4 rounded-[22px] border border-cream-border bg-white px-4 py-4"
          >
            <View className="mb-2 flex-row justify-between">
              <Text className="text-[16px] text-ink-muted">Articles</Text>
              <Text className="text-[16px] font-semibold text-ink">
                {formatPrice(order.items_net)}
              </Text>
            </View>
            <View className="mb-2 flex-row justify-between">
              <Text className="text-[16px] text-ink-muted">Livraison</Text>
              <Text className="text-[16px] font-semibold text-ink">
                {formatPrice(order.delivery_fee)}
              </Text>
            </View>
            <View className="mb-2 flex-row justify-between">
              <Text className="text-[16px] text-ink-muted">Service</Text>
              <Text className="text-[16px] font-semibold text-ink">
                {formatPrice(order.service_fee)}
              </Text>
            </View>
            {order.promo_discount > 0 ? (
              <View className="mb-2 flex-row justify-between">
                <Text className="text-[16px] text-success">Promo</Text>
                <Text className="text-[16px] font-semibold text-success">
                  −{formatPrice(order.promo_discount)}
                </Text>
              </View>
            ) : null}
            {order.tip > 0 ? (
              <View className="mb-2 flex-row justify-between">
                <Text className="text-[16px] text-ink-muted">Pourboire</Text>
                <Text className="text-[16px] font-semibold text-ink">
                  {formatPrice(order.tip)}
                </Text>
              </View>
            ) : null}
            <View className="mt-2 flex-row justify-between border-t border-cream-border pt-3">
              <Text className="text-[18px] font-extrabold text-ink">Total</Text>
              <Text className="text-[18px] font-extrabold text-ink">
                {formatPrice(order.total_charged)}
              </Text>
            </View>
          </View>

          {canRate ? (
            <View
              style={softShadow}
              className="mb-4 rounded-[22px] border border-cream-border bg-white px-4 py-4"
            >
              <Text className="mb-3 text-[18px] font-extrabold text-ink">
                Noter la commande
              </Text>
              <ScorePicker
                label="Ponctualité"
                value={rating.punctuality}
                onChange={(n) => setRating((r) => ({ ...r, punctuality: n }))}
              />
              <ScorePicker
                label="Respect"
                value={rating.respect}
                onChange={(n) => setRating((r) => ({ ...r, respect: n }))}
              />
              <ScorePicker
                label="Communication"
                value={rating.communication}
                onChange={(n) => setRating((r) => ({ ...r, communication: n }))}
              />
              <ScorePicker
                label="Soin de la commande"
                value={rating.orderCare}
                onChange={(n) => setRating((r) => ({ ...r, orderCare: n }))}
              />
              <ScorePicker
                label="Restaurant"
                value={rating.restaurant_rating}
                onChange={(n) =>
                  setRating((r) => ({ ...r, restaurant_rating: n }))
                }
              />
              <TextInput
                value={rating.comment}
                onChangeText={(comment) =>
                  setRating((r) => ({ ...r, comment: comment.slice(0, 1000) }))
                }
                maxLength={1000}
                placeholder="Commentaire (optionnel, 1000 caractères)"
                placeholderTextColor="#A79C8D"
                multiline
                className="mt-1 min-h-[88px] rounded-2xl border border-cream-border bg-cream-bg px-3 py-3 text-[16px] font-medium text-ink"
              />
              <View className="mt-3">
                <Button
                  label="Envoyer l’avis"
                  onPress={() => void onRate()}
                  loading={ratingBusy}
                />
              </View>
            </View>
          ) : order.status === "DELIVERED" && rated ? (
            <Text className="mb-4 text-[15px] font-semibold text-success">
              Merci, votre avis a été envoyé.
            </Text>
          ) : null}

          {canTrack ? (
            <Button
              label="Suivre la commande"
              onPress={() => {
                startTracking(order.id);
                router.push(`/(customer)/tracking?id=${encodeURIComponent(order.id)}`);
              }}
            />
          ) : null}

          {cancellation?.cancelable ? (
            <View className="mt-3">
              <Button
                label={
                  cancellation.fee > 0
                    ? `Annuler · frais ${formatPrice(cancellation.fee)}`
                    : "Annuler la commande"
                }
                variant="outline"
                loading={cancelling}
                onPress={onCancel}
              />
            </View>
          ) : null}

          {order.item_adjustments
            ?.filter(
              (row) =>
                !row.status ||
                row.status === "pending" ||
                row.status === "proposed"
            )
            .map((row) => (
            <View
              key={row.id}
              className="mb-3 rounded-[20px] border border-cream-border bg-white p-4"
            >
              <Text className="text-[16px] font-extrabold text-ink">
                Article indisponible
              </Text>
              <Text className="mt-1 text-[15px] font-medium text-ink-muted">
                {row.proposal || row.item_name || "Le restaurant propose un remplacement."}
              </Text>
              <View className="mt-3 flex-row gap-2">
                <Button
                  label="Accepter"
                  className="flex-1"
                  onPress={() =>
                    void decideItemAdjustment(id!, row.id, "accept")
                      .then(setOrder)
                      .catch((err) =>
                        Alert.alert(
                          "Ajustement",
                          err instanceof ApiError &&
                            err.problem.code === "payment_adjustment_required"
                            ? "Cette commande est déjà payée en ligne. Le remplacement ne peut pas modifier le montant automatiquement."
                            : err instanceof ApiError
                              ? err.problem.userMessage
                              : "Réessayez."
                        )
                      )
                  }
                />
                <Button
                  label="Refuser"
                  variant="outline"
                  className="flex-1"
                  onPress={() =>
                    void decideItemAdjustment(id!, row.id, "reject")
                      .then(setOrder)
                      .catch((err) =>
                        Alert.alert(
                          "Ajustement",
                          err instanceof ApiError
                            ? err.problem.userMessage
                            : "Réessayez."
                        )
                      )
                  }
                />
              </View>
            </View>
          ))}

          {canClaim ? (
            <View className="mt-3 gap-2">
              <Text className="text-[15px] font-bold text-ink">Réclamation</Text>
              <TextInput
                value={claimNote}
                onChangeText={setClaimNote}
                placeholder="Décris le problème"
                placeholderTextColor="#A79C8D"
                className="h-11 rounded-xl border border-cream-border bg-white px-3 text-[16px] font-medium text-ink"
              />
              <Text className="text-[14px] font-medium text-ink-muted">
                Le montant est calculé par le serveur à partir des articles. Le
                suivi de la réclamation n’est pas consultable ici.
              </Text>
              <View className="flex-row flex-wrap gap-2">
                {(
                  [
                    ["missing_item", "Article manquant"],
                    ["wrong_item", "Mauvais article"],
                    ["quality", "Qualité"],
                    ["late", "Retard"],
                    ["damaged", "Abîmé"],
                    ["not_delivered", "Non livré"],
                    ["other", "Autre"],
                  ] as const
                ).map(([reason, label]) => (
                  <Pressable
                    key={reason}
                    disabled={claimBusy}
                    onPress={() => onClaim(reason)}
                    className="rounded-full border border-cream-border bg-white px-3 py-1.5"
                  >
                    <Text className="text-[14px] font-bold text-ink">{label}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}

          {order.status === "DELIVERED" ? (
            <View className="mt-3">
              <Button
                label="Commander à nouveau"
                variant="outline"
                onPress={() => void reorder()}
              />
            </View>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
