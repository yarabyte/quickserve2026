import { LinearGradient } from "expo-linear-gradient";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CourierMap } from "@/components/CourierMap";
import { CashNotice } from "@/components/CashNotice";
import { DeliveryCodeCard } from "@/components/DeliveryCodeCard";
import { SearchRadar } from "@/components/map/SearchRadar";
import { AnimatedDots } from "@/components/tracking/AnimatedDots";
import { LiveArrival } from "@/components/tracking/LiveArrival";
import { StepProgress } from "@/components/tracking/StepProgress";
import { OverlayBack } from "@/components/ui/OverlayBack";
import { useOrderTracking } from "@/context/OrderTrackingContext";
import { getCourierReputation } from "@/lib/api/courier";
import {
  courierAssignmentHint,
  isLiveTrackingStatus,
  isWaitingStatus,
} from "@/lib/orderStatus";
import { formatPrice } from "@/lib/format";
import { badgeShadow, sheetShadow, softShadow } from "@/lib/shadows";

const STALE_POSITION_MS = 30_000;

function mapChip(status: string): { label: string; tone: "info" | "success" | "danger" } | null {
  switch (status) {
    case "PAYMENT_PENDING":
    case "PAID":
    case "ACCEPTED":
    case "PREPARING":
    case "READY":
      return { label: "En préparation", tone: "info" };
    case "COURIER_ASSIGNED":
    case "AT_RESTAURANT":
      return { label: "Livreur en route vers le restaurant", tone: "info" };
    case "PICKED_UP":
    case "DELIVERING":
      return { label: "Livreur en route vers vous", tone: "info" };
    case "AT_CLIENT":
      return { label: "Votre livreur est arrivé", tone: "success" };
    case "DELIVERED":
      return { label: "Livrée", tone: "success" };
    case "DELIVERY_FAILED":
      return { label: "Livraison non aboutie", tone: "danger" };
    case "CANCELLED":
      return { label: "Commande annulée", tone: "danger" };
    default:
      return null;
  }
}

function tsToMs(ts: number) {
  return ts < 1e12 ? ts * 1000 : ts;
}

export default function Tracking() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const {
    active,
    phase,
    totalSteps,
    lastOrder,
    order,
    tracking,
    courierPosition,
    deliveryCode,
    deliveryCodeExpired,
    adoptDeliveryCode,
    etaLabel,
    etaAttribution,
    etaDetail,
    trackingLink,
    usingNativeIsland,
    startTracking,
  } = useOrderTracking();
  const [reputation, setReputation] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    startTracking(typeof id === "string" ? id : undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    const courierId = tracking?.courier_id;
    if (!courierId) {
      setReputation(null);
      return;
    }
    let cancelled = false;
    getCourierReputation(courierId)
      .then((rep) => {
        if (cancelled) return;
        const level =
          rep.qualityLevel === "not_rated"
            ? "Pas encore noté"
            : rep.qualityLevel;
        setReputation(level ? `Réputation · ${level}` : null);
      })
      .catch(() => {
        if (!cancelled) setReputation(null);
      });
    return () => {
      cancelled = true;
    };
  }, [tracking?.courier_id]);

  useEffect(() => {
    if (tracking?.status !== "AT_CLIENT" || !tracking.waiting_since) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [tracking?.status, tracking?.waiting_since]);

  const status = lastOrder?.status ?? tracking?.status ?? "";
  const live = isLiveTrackingStatus(status);
  const waiting = isWaitingStatus(status);
  const hasMap =
    courierPosition != null ||
    (order?.dropoff_lat != null && order?.dropoff_lng != null) ||
    (tracking?.dropoff_lat != null && tracking?.dropoff_lng != null);

  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(timer);
  }, [live]);

  const chip = mapChip(status);
  const stalePosition =
    live &&
    courierPosition != null &&
    courierPosition.ts > 0 &&
    now - tsToMs(courierPosition.ts) > STALE_POSITION_MS;
  const connectionLost = live && (trackingLink === "reconnecting" || stalePosition);
  const delivered = status === "DELIVERED";
  const failed = status === "DELIVERY_FAILED";
  const message =
    tracking?.message ||
    (delivered
      ? "Commande livrée. Merci et bon appétit !"
      : failed
        ? "Livraison non aboutie"
        : lastOrder
          ? courierAssignmentHint(lastOrder.status)
          : phase.status);
  const waitingLeftSec = (() => {
    if (delivered || failed || tracking?.status !== "AT_CLIENT") return null;
    if (!tracking.waiting_since || !tracking.waiting_limit_sec) return null;
    const started = Date.parse(tracking.waiting_since);
    if (Number.isNaN(started)) return tracking.waiting_limit_sec;
    return Math.max(
      0,
      Math.ceil(tracking.waiting_limit_sec - (now - started) / 1000)
    );
  })();

  return (
    <View className="flex-1 bg-cream-bg">
      <View className="flex-1">
        {hasMap ? (
          <CourierMap
            courier={
              courierPosition
                ? {
                    lat: courierPosition.lat,
                    lng: courierPosition.lng,
                    heading: courierPosition.heading,
                    ts: courierPosition.ts,
                  }
                : null
            }
            destination={
              order?.dropoff_lat != null && order?.dropoff_lng != null
                ? { lat: order.dropoff_lat, lng: order.dropoff_lng }
                : tracking?.dropoff_lat != null && tracking?.dropoff_lng != null
                  ? { lat: tracking.dropoff_lat, lng: tracking.dropoff_lng }
                  : null
            }
            tone="light"
            showCourier={live}
            trailKey={lastOrder?.orderId ?? order?.id}
            insets={{ top: insets.top + 110, bottom: 80 }}
            routePath={live ? etaDetail?.route?.path : null}
            straightFallback={!etaDetail?.route}
          />
        ) : (
          <View className="flex-1 bg-[#D7E4D4]" />
        )}
        {waiting ? (
          <SearchRadar top={insets.top + 110} bottom={80} withIcon={!hasMap} />
        ) : null}
        <LinearGradient
          colors={["rgba(14,12,11,0.28)", "rgba(14,12,11,0)"]}
          style={{ position: "absolute", left: 0, right: 0, top: 0, height: 140 }}
          pointerEvents="none"
        />
        <OverlayBack onPress={() => router.replace("/(customer)/(tabs)/home")} />
        {chip ? (
          <View
            pointerEvents="none"
            className="absolute right-5 h-10 flex-row items-center rounded-full bg-white/95 px-3.5"
            style={[badgeShadow, { top: insets.top + 6, left: 72 }]}
          >
            <View
              className={`mr-2 h-2 w-2 rounded-full ${
                chip.tone === "success"
                  ? "bg-success"
                  : chip.tone === "danger"
                    ? "bg-red-500"
                    : "bg-brand"
              }`}
            />
            <Text numberOfLines={1} className="flex-1 text-[15px] font-extrabold text-ink">
              {chip.label}
            </Text>
          </View>
        ) : null}
        {connectionLost ? (
          <View
            pointerEvents="none"
            className="absolute left-5 right-5 rounded-2xl bg-ink/90 px-3.5 py-2.5"
            style={{ top: insets.top + 56 }}
          >
            <Text className="text-center text-[14px] font-bold text-white">
              Connexion perdue, reconnexion…
            </Text>
          </View>
        ) : null}
      </View>

      <View
        className="-mt-7 rounded-t-[28px] bg-white px-[22px] pt-[22px]"
        style={[sheetShadow, { paddingBottom: Math.max(insets.bottom, 22) }]}
      >
        {usingNativeIsland ? (
          <View className="mb-3.5 self-start rounded-full bg-brand-tint px-3 py-1.5">
            <Text className="text-[14px] font-bold text-brand">
              Suivi actif dans Dynamic Island
            </Text>
          </View>
        ) : null}

        <LiveArrival
          live={live}
          hidden={delivered || failed || tracking?.status === "AT_CLIENT"}
          fallbackLabel={etaLabel || `${phase.etaMinutes} min`}
          statusLabel={delivered ? "Livrée" : phase.status}
          detail={etaDetail}
          courier={courierPosition}
        />

        <View className="mb-4">
          <StepProgress total={totalSteps} step={phase.progressStep} finished={delivered} />
        </View>

        <View className="mb-4 flex-row flex-wrap items-center">
          <Text className="text-[16px] font-medium text-ink-muted">{message}</Text>
          {waiting ? (
            <View className="ml-1.5">
              <AnimatedDots />
            </View>
          ) : null}
        </View>

        {waitingLeftSec != null ? (
          <View className="mb-4 rounded-2xl bg-brand-tint px-3.5 py-3">
            <Text className="text-[15px] font-bold text-brand-dark">
              {waitingLeftSec > 0
                ? `Votre livreur vous attend encore ${Math.floor(waitingLeftSec / 60)} min ${String(waitingLeftSec % 60).padStart(2, "0")} s. Présentez-vous pour réceptionner.`
                : "Le délai d’attente de 8 minutes est dépassé."}
            </Text>
          </View>
        ) : null}

        <CashNotice order={order} />

        {delivered ? (
          <View className="mb-4 rounded-[20px] border border-success/25 bg-success/10 px-4 py-4">
            <Text className="text-[17px] font-extrabold text-success">
              Commande livrée
            </Text>
            <Text className="mt-1 text-[15px] font-medium leading-5 text-ink-soft">
              Le code a été validé. Votre commande {lastOrder?.orderNumber} a bien été remise.
            </Text>
          </View>
        ) : lastOrder ? (
          <DeliveryCodeCard
            orderId={lastOrder.orderId}
            code={deliveryCode}
            expired={deliveryCodeExpired}
            onChange={adoptDeliveryCode}
          />
        ) : null}

        <View className="flex-row items-center gap-3.5 rounded-[20px] border border-cream-border bg-cream-card p-3.5">
          <View className="h-[52px] w-[52px] items-center justify-center rounded-full bg-ink">
            <Text className="text-[17px] font-extrabold text-white">QS</Text>
          </View>
          <View className="flex-1">
            <Text className="text-[17px] font-extrabold text-ink">Votre livreur</Text>
            <Text className="mt-0.5 text-[15px] text-ink-muted">
              {lastOrder || tracking
                ? courierAssignmentHint(lastOrder?.status ?? tracking?.status ?? "")
                : "Aucune commande à suivre"}
            </Text>
            {reputation ? (
              <Text className="mt-1 text-[14px] font-semibold text-ink-soft">
                {reputation}
              </Text>
            ) : null}
            {etaAttribution && !delivered ? (
              <Text className="mt-1 text-[14px] font-medium text-ink-muted">
                {etaAttribution}
              </Text>
            ) : null}
          </View>
        </View>

        {lastOrder ? (
          <Pressable
            onPress={() =>
              router.push(`/(customer)/order/${lastOrder.orderId}`)
            }
            className="mt-4 items-center"
          >
            <Text className="text-[15px] font-bold text-brand">
              Détail · {lastOrder.orderNumber}
              {lastOrder.total ? ` · ${formatPrice(lastOrder.total)}` : ""}
            </Text>
          </Pressable>
        ) : !active ? (
          <Text className="mt-4 text-center text-[15px] font-medium text-ink-muted">
            Aucune commande en cours.
          </Text>
        ) : null}
      </View>
    </View>
  );
}
