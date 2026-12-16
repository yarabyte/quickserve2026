import { Image } from "expo-image";
import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Bike, CheckCircle, Clock, MapPin } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import {
  formatArrivalWindow,
  useOrderTracking,
} from "@/context/OrderTrackingContext";
import { useCart } from "@/context/CartContext";
import { useProfile } from "@/context/ProfileContext";
import { getOrder } from "@/lib/api/orders";
import { settlePendingCart } from "@/lib/checkout/pendingCart";
import { useRepayOrder } from "@/lib/checkout/useRepayOrder";
import { formatPrice } from "@/lib/format";
import { isTerminalStatus, orderStatusLabel, orderTotalLabel } from "@/lib/orderStatus";
import { softShadow } from "@/lib/shadows";

const PENDING_TIMEOUT_MS = 2 * 60 * 1000;
const POLL_MS = 3000;

export default function OrderConfirmed() {
  const { lastOrder, startTracking, patchLastOrder } = useOrderTracking();
  const cart = useCart();
  const { clearPromo } = useProfile();
  const repay = useRepayOrder(lastOrder?.orderId);
  const [timedOut, setTimedOut] = useState(false);
  const [checking, setChecking] = useState(false);

  // Stable primitives: the tracker replaces `lastOrder` every few seconds.
  const orderId = lastOrder?.orderId;
  const status = lastOrder?.status;
  const isPending = status === "PAYMENT_PENDING";

  // Empty the cart once the order is paid (checkout kept it while pending).
  useEffect(() => {
    if (!orderId || !status) return;
    if (
      settlePendingCart(orderId, status, () => {
        cart.clearCart();
        clearPromo();
      })
    ) {
      return;
    }
    // cart/clearPromo are stable enough; re-running only matters on status.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId, status]);

  const checkOnce = useCallback(async () => {
    if (!orderId) return;
    try {
      const order = await getOrder(orderId);
      if (order.status !== statusRef.current) {
        patchLastOrder({ status: order.status }, orderId);
      }
    } catch {
      // The provider confirms the payment; keep the last known status.
    }
  }, [orderId, patchLastOrder]);
  const statusRef = useRef(status);
  statusRef.current = status;

  useEffect(() => {
    if (!orderId || !isPending) {
      setTimedOut(false);
      return;
    }
    setTimedOut(false);
    let cancelled = false;
    let inFlight = false;
    const startedAt = Date.now();
    const tick = async () => {
      if (inFlight || cancelled) return;
      inFlight = true;
      try {
        await checkOnce();
      } finally {
        inFlight = false;
      }
    };
    void tick();
    const timer = setInterval(() => {
      if (Date.now() - startedAt >= PENDING_TIMEOUT_MS) {
        clearInterval(timer);
        if (!cancelled) setTimedOut(true);
        return;
      }
      void tick();
    }, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [orderId, isPending, checkOnce]);

  const onCheckAgain = async () => {
    setChecking(true);
    await checkOnce();
    setChecking(false);
    if (statusRef.current === "PAYMENT_PENDING") setTimedOut(true);
  };

  const onRepay = async () => {
    const next = await repay.repay();
    if (next && next !== statusRef.current) patchLastOrder({ status: next }, orderId);
    if (next === "PAYMENT_PENDING") setTimedOut(false);
  };

  if (!lastOrder) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center bg-cream-bg px-8">
        <Text className="mb-4 text-center text-[18px] font-bold text-ink">
          Aucune commande à afficher
        </Text>
        <Button
          label="Retour à l’accueil"
          onPress={() => router.replace("/(customer)/(tabs)/home")}
        />
      </SafeAreaView>
    );
  }

  const pending = lastOrder.status === "PAYMENT_PENDING";
  const failed =
    lastOrder.status === "CANCELLED" || lastOrder.status === "DRAFT";
  const canRepay = pending || lastOrder.status === "DRAFT";
  const paid = !pending && !failed;

  const arrival = formatArrivalWindow(
    lastOrder.etaMin,
    lastOrder.etaMax,
    lastOrder.placedAt
  );

  const goTrack = () => {
    startTracking(lastOrder.orderId);
    router.replace(
      `/(customer)/tracking?id=${encodeURIComponent(lastOrder.orderId)}`
    );
  };

  return (
    <SafeAreaView className="flex-1 bg-cream-bg" edges={["top", "bottom"]}>
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 22, paddingBottom: 28 }}
        showsVerticalScrollIndicator={false}
      >
        <View className="mb-6 items-center pt-4">
          <View
            className={`mb-4 h-[72px] w-[72px] items-center justify-center rounded-full ${
              failed ? "bg-red-100" : pending ? "bg-brand-tint" : "bg-success/15"
            }`}
          >
            <CheckCircle
              size={36}
              color={failed ? "#C0392B" : pending ? "#EE5A24" : "#17B877"}
              strokeWidth={2.2}
            />
          </View>
          <Text className="text-center text-[26px] font-extrabold tracking-tight text-ink">
            {pending
              ? "Paiement en cours"
              : failed
                ? "Paiement non abouti"
                : "Commande confirmée"}
          </Text>
          <Text className="mt-1.5 text-center text-[16px] font-medium text-ink-muted">
            {lastOrder.orderNumber} · {lastOrder.restaurantName}
          </Text>
          <Text className="mt-1 text-center text-[15px] font-semibold text-brand">
            {orderStatusLabel(lastOrder.status)}
          </Text>
          {pending ? (
            <Text className="mt-3 text-center text-[15px] font-medium text-ink-muted">
              {lastOrder.redirectUrl
                ? "Terminez le paiement dans la page ouverte. Cette page se met à jour toute seule."
                : "Validez le paiement sur votre téléphone. Cette page se met à jour dès confirmation."}
            </Text>
          ) : null}
          {pending && timedOut ? (
            <Text className="mt-3 text-center text-[15px] font-semibold text-ink">
              Le paiement n’est toujours pas confirmé. Vérifiez à nouveau, payez de
              nouveau ou contactez le support. Votre panier est conservé.
            </Text>
          ) : null}
          {failed ? (
            <Text className="mt-3 text-center text-[15px] font-medium text-ink-muted">
              {lastOrder.status === "DRAFT"
                ? "Réessayez avec le même moyen de paiement ou un autre, par exemple les espèces. Votre panier est conservé."
                : "Cette commande est annulée. Votre panier est conservé : vous pouvez recommencer avec un autre moyen de paiement."}
            </Text>
          ) : null}
          {repay.error ? (
            <Text className="mt-3 text-center text-[15px] font-semibold text-red-500">
              {repay.error}
            </Text>
          ) : null}
        </View>

        {paid ? (
          <View
            style={softShadow}
            className="mb-4 overflow-hidden rounded-[22px] border border-cream-border bg-white"
          >
            <View className="flex-row items-center gap-3.5 border-b border-cream-border bg-brand-tint/60 px-4 py-4">
              <View className="h-11 w-11 items-center justify-center rounded-[13px] bg-white">
                <Clock size={22} color="#EE5A24" />
              </View>
              <View className="min-w-0 flex-1">
                <Text className="text-[14px] font-bold tracking-wide text-ink-muted">
                  LIVRAISON ESTIMÉE
                </Text>
                <Text className="mt-0.5 text-[22px] font-extrabold tracking-tight text-ink">
                  {lastOrder.etaMin}–{lastOrder.etaMax} min
                </Text>
                <Text className="mt-0.5 text-[15px] font-semibold text-brand">
                  Arrivée vers {arrival}
                </Text>
              </View>
              <Bike size={28} color="#EE5A24" />
            </View>

            <View className="flex-row items-start gap-3 px-4 py-4">
              <View className="h-10 w-10 items-center justify-center rounded-[12px] bg-brand-tint">
                <MapPin size={18} color="#EE5A24" />
              </View>
              <View className="min-w-0 flex-1">
                <Text className="text-[14px] font-bold tracking-wide text-ink-muted">
                  ADRESSE
                </Text>
                <Text className="mt-0.5 text-[16px] font-bold text-ink">
                  {lastOrder.address}
                </Text>
                {lastOrder.addressDetail ? (
                  <Text className="mt-0.5 text-[15px] font-medium text-ink-muted">
                    {lastOrder.addressDetail}
                  </Text>
                ) : null}
              </View>
            </View>
          </View>
        ) : null}

        {lastOrder.items.length > 0 ? (
          <>
            <Text className="mb-3 text-[14px] font-extrabold tracking-[1px] text-ink-muted">
              RÉCAPITULATIF
            </Text>
            <View
              style={softShadow}
              className="mb-4 overflow-hidden rounded-[22px] border border-cream-border bg-white"
            >
              {lastOrder.items.map((item, i) => (
                <View
                  key={`${item.name}-${i}`}
                  className={`flex-row items-center gap-3 px-3.5 py-3.5 ${
                    i < lastOrder.items.length - 1 ? "border-b border-cream-border" : ""
                  }`}
                >
                  <View className="h-12 w-12 overflow-hidden rounded-[12px]">
                    <Image
                      source={{ uri: item.image }}
                      style={{ width: "100%", height: "100%" }}
                      contentFit="cover"
                    />
                  </View>
                  <View className="min-w-0 flex-1">
                    <Text className="text-[16px] font-bold text-ink" numberOfLines={1}>
                      {item.quantity}× {item.name}
                    </Text>
                    {item.note ? (
                      <Text
                        className="mt-0.5 text-[14px] font-medium text-ink-muted"
                        numberOfLines={1}
                      >
                        {item.note}
                      </Text>
                    ) : null}
                  </View>
                  <Text className="text-[16px] font-bold text-ink">
                    {formatPrice(item.price * item.quantity)}
                  </Text>
                </View>
              ))}
            </View>
          </>
        ) : null}

        <View
          style={softShadow}
          className="rounded-[22px] border border-cream-border bg-white px-4 py-4"
        >
          <View className="mb-2 flex-row justify-between">
            <Text className="text-[16px] font-medium text-ink-muted">Sous-total</Text>
            <Text className="text-[16px] font-semibold text-ink">
              {formatPrice(lastOrder.subtotal)}
            </Text>
          </View>
          <View className="mb-2 flex-row justify-between">
            <Text className="text-[16px] font-medium text-ink-muted">Livraison</Text>
            <Text className="text-[16px] font-semibold text-ink">
              {lastOrder.deliveryFee === 0
                ? "Gratuit"
                : formatPrice(lastOrder.deliveryFee)}
            </Text>
          </View>
          <View className="mb-2 flex-row justify-between">
            <Text className="text-[16px] font-medium text-ink-muted">Frais de service</Text>
            <Text className="text-[16px] font-semibold text-ink">
              {formatPrice(lastOrder.serviceFee)}
            </Text>
          </View>
          {lastOrder.discount > 0 ? (
            <View className="mb-2 flex-row justify-between">
              <Text className="text-[16px] font-medium text-success">Réduction</Text>
              <Text className="text-[16px] font-semibold text-success">
                −{formatPrice(lastOrder.discount)}
              </Text>
            </View>
          ) : null}
          {lastOrder.tip > 0 ? (
            <View className="mb-2 flex-row justify-between">
              <Text className="text-[16px] font-medium text-ink-muted">Pourboire</Text>
              <Text className="text-[16px] font-semibold text-ink">
                {formatPrice(lastOrder.tip)}
              </Text>
            </View>
          ) : null}
          <View className="mt-2 flex-row justify-between border-t border-cream-border pt-3">
            <Text className="text-[18px] font-extrabold text-ink">
              {orderTotalLabel(lastOrder.paymentMethod, lastOrder.status)}
            </Text>
            <Text className="text-[18px] font-extrabold text-ink">
              {formatPrice(lastOrder.total)}
            </Text>
          </View>
          <Text className="mt-2 text-[14px] font-medium text-ink-faint">
            {lastOrder.paymentLabel} · {lastOrder.deliveryLabel}
          </Text>
        </View>
      </ScrollView>

      <View className="gap-2.5 border-t border-cream-border bg-cream-card px-[22px] pb-3 pt-3.5">
        {paid && !isTerminalStatus(lastOrder.status) ? (
          <Button label="Suivre ma commande" onPress={goTrack} />
        ) : null}
        {canRepay && (timedOut || failed) ? (
          <View className="gap-2.5">
            <Text className="text-[14px] font-semibold text-ink-muted">
              Paiement : {repay.selectedPayment.label}
            </Text>
            {repay.selectedPayment.needsPayerRef ? (
              <View className="h-12 flex-row items-center rounded-2xl border border-cream-border bg-white px-4">
                <TextInput
                  value={repay.payerRef}
                  onChangeText={repay.setPayerRef}
                  keyboardType="phone-pad"
                  placeholder="670000000"
                  placeholderTextColor="#A79C8D"
                  className="flex-1 text-[16px] font-semibold text-ink"
                />
              </View>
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
        {pending && timedOut ? (
          <>
            <Button
              label="Vérifier à nouveau"
              variant="outline"
              loading={checking}
              onPress={() => void onCheckAgain()}
            />
            <Button
              label="Contacter le support"
              variant="outline"
              onPress={() => router.push("/(customer)/help")}
            />
          </>
        ) : null}
        {lastOrder.status === "CANCELLED" ? (
          <Button
            label="Revenir au panier"
            onPress={() => router.replace("/(customer)/(tabs)/cart")}
          />
        ) : null}
        <Button
          label="Retour à l’accueil"
          variant={paid && !isTerminalStatus(lastOrder.status) ? "outline" : "primary"}
          onPress={() => {
            if (paid && !isTerminalStatus(lastOrder.status)) {
              startTracking(lastOrder.orderId);
            }
            router.replace("/(customer)/(tabs)/home");
          }}
        />
      </View>
    </SafeAreaView>
  );
}
