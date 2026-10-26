import { Image } from "expo-image";
import { router } from "expo-router";
import { useEffect } from "react";
import { ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Bike, CheckCircle, Clock, MapPin } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import {
  formatArrivalWindow,
  useOrderTracking,
} from "@/context/OrderTrackingContext";
import { getOrder } from "@/lib/api/orders";
import { formatPrice } from "@/lib/format";
import { isTerminalStatus, orderStatusLabel } from "@/lib/orderStatus";
import { softShadow } from "@/lib/shadows";

export default function OrderConfirmed() {
  const { lastOrder, startTracking, patchLastOrder } = useOrderTracking();

  useEffect(() => {
    if (!lastOrder || lastOrder.status !== "PAYMENT_PENDING") return;
    let cancelled = false;
    const tick = async () => {
      try {
        const order = await getOrder(lastOrder.orderId);
        if (cancelled || order.status === lastOrder.status) return;
        patchLastOrder({ status: order.status });
      } catch {
        // The provider confirms the payment; keep the last known status.
      }
    };
    void tick();
    const timer = setInterval(() => void tick(), 3000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [lastOrder, patchLastOrder]);

  if (!lastOrder) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center bg-cream-bg px-8">
        <Text className="mb-4 text-center text-[17px] font-bold text-ink">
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
          <Text className="mt-1.5 text-center text-[14px] font-medium text-ink-muted">
            {lastOrder.orderNumber} · {lastOrder.restaurantName}
          </Text>
          <Text className="mt-1 text-center text-[13px] font-semibold text-brand">
            {orderStatusLabel(lastOrder.status)}
          </Text>
          {pending ? (
            <Text className="mt-3 text-center text-[13px] font-medium text-ink-muted">
              {lastOrder.redirectUrl
                ? "Termine le paiement dans la page ouverte. Cette page se met à jour toute seule."
                : "Valide le paiement sur ton téléphone. Cette page se met à jour dès confirmation."}
            </Text>
          ) : null}
          {failed ? (
            <Text className="mt-3 text-center text-[13px] font-medium text-ink-muted">
              Réessaie avec un autre moyen de paiement, par exemple les espèces.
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
                <Text className="text-[12px] font-bold tracking-wide text-ink-muted">
                  LIVRAISON ESTIMÉE
                </Text>
                <Text className="mt-0.5 text-[22px] font-extrabold tracking-tight text-ink">
                  {lastOrder.etaMin}–{lastOrder.etaMax} min
                </Text>
                <Text className="mt-0.5 text-[13px] font-semibold text-brand">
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
                <Text className="text-[12px] font-bold tracking-wide text-ink-muted">
                  ADRESSE
                </Text>
                <Text className="mt-0.5 text-[15px] font-bold text-ink">
                  {lastOrder.address}
                </Text>
                {lastOrder.addressDetail ? (
                  <Text className="mt-0.5 text-[13px] font-medium text-ink-muted">
                    {lastOrder.addressDetail}
                  </Text>
                ) : null}
              </View>
            </View>
          </View>
        ) : null}

        {lastOrder.items.length > 0 ? (
          <>
            <Text className="mb-3 text-[12px] font-extrabold tracking-[1px] text-ink-muted">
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
                    <Text className="text-[15px] font-bold text-ink" numberOfLines={1}>
                      {item.quantity}× {item.name}
                    </Text>
                    {item.note ? (
                      <Text
                        className="mt-0.5 text-[12px] font-medium text-ink-muted"
                        numberOfLines={1}
                      >
                        {item.note}
                      </Text>
                    ) : null}
                  </View>
                  <Text className="text-[14px] font-bold text-ink">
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
            <Text className="text-[14px] font-medium text-ink-muted">Sous-total</Text>
            <Text className="text-[14px] font-semibold text-ink">
              {formatPrice(lastOrder.subtotal)}
            </Text>
          </View>
          <View className="mb-2 flex-row justify-between">
            <Text className="text-[14px] font-medium text-ink-muted">Livraison</Text>
            <Text className="text-[14px] font-semibold text-ink">
              {lastOrder.deliveryFee === 0
                ? "Gratuit"
                : formatPrice(lastOrder.deliveryFee)}
            </Text>
          </View>
          <View className="mb-2 flex-row justify-between">
            <Text className="text-[14px] font-medium text-ink-muted">Frais de service</Text>
            <Text className="text-[14px] font-semibold text-ink">
              {formatPrice(lastOrder.serviceFee)}
            </Text>
          </View>
          {lastOrder.discount > 0 ? (
            <View className="mb-2 flex-row justify-between">
              <Text className="text-[14px] font-medium text-success">Réduction</Text>
              <Text className="text-[14px] font-semibold text-success">
                −{formatPrice(lastOrder.discount)}
              </Text>
            </View>
          ) : null}
          {lastOrder.tip > 0 ? (
            <View className="mb-2 flex-row justify-between">
              <Text className="text-[14px] font-medium text-ink-muted">Pourboire</Text>
              <Text className="text-[14px] font-semibold text-ink">
                {formatPrice(lastOrder.tip)}
              </Text>
            </View>
          ) : null}
          <View className="mt-2 flex-row justify-between border-t border-cream-border pt-3">
            <Text className="text-[17px] font-extrabold text-ink">
              {paid ? "Total payé" : "Total"}
            </Text>
            <Text className="text-[17px] font-extrabold text-ink">
              {formatPrice(lastOrder.total)}
            </Text>
          </View>
          <Text className="mt-2 text-[12px] font-medium text-ink-faint">
            {lastOrder.paymentLabel} · {lastOrder.deliveryLabel}
          </Text>
        </View>
      </ScrollView>

      <View className="gap-2.5 border-t border-cream-border bg-cream-card px-[22px] pb-3 pt-3.5">
        {paid && !isTerminalStatus(lastOrder.status) ? (
          <Button label="Suivre ma commande" onPress={goTrack} />
        ) : null}
        {failed ? (
          <Button
            label="Changer de paiement"
            onPress={() =>
              router.replace(`/(customer)/order/${lastOrder.orderId}`)
            }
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
