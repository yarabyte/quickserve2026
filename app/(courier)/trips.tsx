import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import {
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { CourierTabBar } from "@/components/CourierTabBar";
import { Bike, Clock, MapPin } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/EmptyState";
import { SectionLabel } from "@/components/ui/SectionLabel";
import { useCourierSession } from "@/context/CourierSessionContext";
import {
  dropoffStatuses,
  pickupStatuses,
} from "@/lib/api/courier";
import { formatDistanceM, formatPrice } from "@/lib/format";
import { orderStatusLabel, shortOrderNumber } from "@/lib/orderStatus";
import type { LocalTrip } from "@/lib/courier/types";
import { nightCardShadow } from "@/lib/shadows";

type Filter = "all" | "completed" | "failed" | "available";

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "Toutes" },
  { key: "available", label: "En cours" },
  { key: "completed", label: "Terminées" },
  { key: "failed", label: "Échecs" },
];

function tripLabel(status: LocalTrip["status"]) {
  if (status === "completed") return "Terminée";
  if (status === "cancelled") return "Annulée";
  if (status === "active") return "En cours";
  return "Échec";
}

export default function CourierTrips() {
  const {
    incomingOffer,
    availableOrders,
    serverActiveTrips,
    mission,
    trips,
    acceptOffer,
    claimAvailableOrder,
    actionBusy,
    refreshAll,
  } = useCourierSession();
  const [filter, setFilter] = useState<Filter>("all");
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refreshAll();
    } finally {
      setRefreshing(false);
    }
  }, [refreshAll]);

  const history = useMemo(() => {
    if (filter === "available") return [];
    if (filter === "failed") {
      return trips.filter(
        (t) => t.status === "failed" || t.status === "cancelled"
      );
    }
    if (filter === "completed") {
      return trips.filter((t) => t.status === "completed");
    }
    return trips.filter((t) => t.status !== "active");
  }, [filter, trips]);

  const showAvailable = filter === "all" || filter === "available";
  const showHistory = filter !== "available";
  const doneCount = trips.filter((t) => t.status === "completed").length;
  const resumeHref = pickupStatuses(mission?.status)
    ? "/(courier)/pickup"
    : dropoffStatuses(mission?.status)
      ? "/(courier)/dropoff"
      : null;

  const empty =
    !incomingOffer &&
    !mission &&
    availableOrders.length === 0 &&
    serverActiveTrips.length === 0 &&
    history.length === 0;

  return (
    <View className="flex-1 bg-night-bg">
      <SafeAreaView className="flex-1" edges={["top"]}>
        <View className="px-[22px] pb-4 pt-1.5">
          <Text className="text-[24px] font-extrabold tracking-tight text-cloud">
            Courses
          </Text>
          <Text className="mt-0.5 text-[15px] font-medium text-cloud-muted">
            {incomingOffer || mission || serverActiveTrips.length
              ? "1 en cours · "
              : ""}
            {doneCount} terminée{doneCount > 1 ? "s" : ""}
          </Text>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            className="mt-4"
            contentContainerStyle={{ gap: 8 }}
          >
            {FILTERS.map((f) => (
              <Chip
                key={f.key}
                label={f.label}
                tone="night"
                selected={filter === f.key}
                onPress={() => setFilter(f.key)}
              />
            ))}
          </ScrollView>
        </View>

        <ScrollView
          className="flex-1 px-[22px]"
          contentContainerStyle={{ paddingBottom: 24, gap: 12 }}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void onRefresh()}
              tintColor="#EE5A24"
            />
          }
        >
          {showAvailable && availableOrders.length ? (
            <>
              {availableOrders.map((order) => (
                <AvailableTripCard
                  key={order.id}
                  fare={order.total_charged}
                  pickup={shortOrderNumber(order.id)}
                  dropoff={orderStatusLabel(order.status)}
                  busy={actionBusy}
                  onView={() =>
                    void claimAvailableOrder(order).catch(() => {})
                  }
                  onTake={() =>
                    void claimAvailableOrder(order).catch(() => {})
                  }
                />
              ))}
            </>
          ) : null}

          {showAvailable && incomingOffer && !mission ? (
            <AvailableTripCard
              fare={incomingOffer.fare ?? incomingOffer.estEarningsXaf}
              pickup={incomingOffer.pickupName || "Restaurant"}
              pickupDistance={incomingOffer.pickupDistanceM}
              dropoff={incomingOffer.dropoffAddress || "Client"}
              dropoffDistance={incomingOffer.dropoffDistanceM}
              eta={incomingOffer.etaMinutes}
              busy={actionBusy}
              onView={() => router.push("/(courier)/offer")}
              onTake={() => void acceptOffer().catch(() => {})}
            />
          ) : null}

          {showAvailable && mission && resumeHref ? (
            <View
              className="overflow-hidden rounded-[22px] border border-success/40"
              style={nightCardShadow}
            >
              <LinearGradient
                colors={["#143326", "#241D16"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={{ paddingHorizontal: 20, paddingVertical: 20 }}
              >
                <Text className="text-[13px] font-extrabold tracking-wide text-success">
                  MISSION · {mission.status.toUpperCase()}
                </Text>
                <Text className="mt-2 text-[18px] font-extrabold text-cloud">
                  {incomingOffer?.pickupName || "Course en cours"}
                </Text>
                <Text className="mt-1 text-[15px] font-medium text-cloud-muted">
                  {incomingOffer?.dropoffAddress || "Reprendre la navigation"}
                </Text>
                <Button
                  label="Reprendre"
                  variant="success"
                  size="md"
                  className="mt-4"
                  onPress={() => router.push(resumeHref)}
                />
              </LinearGradient>
            </View>
          ) : null}

          {showAvailable &&
            !mission &&
            serverActiveTrips.map((trip) => (
              <TripCard key={`active-${trip.id}`} trip={trip} />
            ))}

          {showHistory ? (
            <>
              {filter === "all" && history.length > 0 ? (
                <View className="mt-1">
                  <SectionLabel tone="night">HISTORIQUE</SectionLabel>
                </View>
              ) : null}
              {history.map((trip) => (
                <TripCard key={trip.id} trip={trip} />
              ))}
              {empty ? (
                <EmptyState
                  tone="night"
                  icon={<Bike size={26} color="#EE5A24" />}
                  title="Pas encore de courses"
                  subtitle="Passe en ligne pour recevoir des offres. Tes courses synchronisées s’affichent ici."
                />
              ) : null}
            </>
          ) : null}
        </ScrollView>
      </SafeAreaView>
      <CourierTabBar />
    </View>
  );
}

function AvailableTripCard({
  fare,
  pickup,
  pickupDistance,
  dropoff,
  dropoffDistance,
  eta,
  busy,
  onView,
  onTake,
}: {
  fare?: number;
  pickup: string;
  pickupDistance?: number;
  dropoff: string;
  dropoffDistance?: number;
  eta?: number;
  busy: boolean;
  onView: () => void;
  onTake: () => void;
}) {
  return (
    <View
      className="overflow-hidden rounded-[22px] border border-brand/40"
      style={nightCardShadow}
    >
      <LinearGradient
        colors={["#3A1D10", "#241D16"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ paddingHorizontal: 20, paddingVertical: 20 }}
      >
        <View className="mb-4 flex-row items-center justify-between">
          <View className="rounded-full bg-brand px-3 py-1.5">
            <Text className="text-[13px] font-extrabold tracking-wide text-white">
              À PRENDRE
            </Text>
          </View>
          <Text className="text-[22px] font-extrabold text-cloud">
            {fare != null ? formatPrice(fare) : "—"}
          </Text>
        </View>

        <View
          className="mb-4 flex-row items-start gap-3 rounded-[16px] bg-night-card/80"
          style={{ paddingHorizontal: 14, paddingVertical: 14 }}
        >
          <View className="items-center pt-1.5">
            <View className="h-2.5 w-2.5 rounded-full bg-brand" />
            <View className="my-1.5 h-6 w-0.5 bg-night-border" />
            <View className="h-2.5 w-2.5 rounded-[3px] bg-cloud" />
          </View>
          <View className="min-w-0 flex-1">
            <Text className="text-[16px] font-extrabold text-cloud">{pickup}</Text>
            <Text className="mt-1 text-[14px] font-medium text-cloud-muted">
              Récupération
              {pickupDistance != null ? ` · ${formatDistanceM(pickupDistance)}` : ""}
            </Text>
            <Text className="mt-3.5 text-[16px] font-extrabold text-cloud">
              {dropoff}
            </Text>
            <Text className="mt-1 text-[14px] font-medium text-cloud-muted">
              Livraison
              {dropoffDistance != null
                ? ` · ${formatDistanceM(dropoffDistance)}`
                : ""}
            </Text>
          </View>
        </View>

        {eta != null ? (
          <View className="mb-5 flex-row items-center gap-1.5">
            <Clock size={14} color="#A99C89" />
            <Text className="text-[15px] font-semibold text-cloud-muted">
              ≈ {eta} min
            </Text>
          </View>
        ) : null}

        <View className="flex-row gap-3">
          <Button
            label="Voir l’offre"
            variant="nightOutline"
            size="md"
            className="flex-1"
            onPress={onView}
          />
          <Button
            label="Prendre"
            variant="success"
            size="md"
            className="flex-1"
            loading={busy}
            disabled={busy}
            onPress={onTake}
          />
        </View>
      </LinearGradient>
    </View>
  );
}

function TripCard({ trip }: { trip: LocalTrip }) {
  const done = trip.status === "completed";
  const active = trip.status === "active";
  return (
    <View
      className="overflow-hidden rounded-[20px] border border-night-border bg-night-card p-3.5"
      style={nightCardShadow}
    >
      <View className="flex-row gap-3.5">
        <View className="h-[72px] w-[72px] items-center justify-center rounded-[14px] bg-night-well">
          <MapPin size={22} color="#F79256" />
        </View>
        <View className="min-w-0 flex-1 justify-center">
          <View
            className={`mb-1.5 self-start rounded-full px-2 py-0.5 ${
              done ? "bg-success/20" : active ? "bg-brand/20" : "bg-night-well"
            }`}
          >
            <Text
              className={`text-[12px] font-extrabold ${
                done
                  ? "text-success"
                  : active
                    ? "text-brand"
                    : "text-cloud-muted"
              }`}
            >
              {trip.orderStatus
                ? orderStatusLabel(trip.orderStatus)
                : tripLabel(trip.status)}
            </Text>
          </View>
          <Text className="text-[16px] font-extrabold text-cloud">
            {trip.restaurantName}
          </Text>
          {trip.address ? (
            <Text className="mt-0.5 text-[14px] font-medium text-cloud-muted">
              {trip.address}
            </Text>
          ) : null}
          <View className="mt-2 flex-row items-center justify-between">
            <Text className="text-[16px] font-extrabold text-brand">
              {trip.fare != null ? formatPrice(trip.fare) : "—"}
            </Text>
            <Text className="text-[13px] font-semibold text-cloud-faint">
              {new Date(trip.endedAt).toLocaleDateString("fr-FR", {
                day: "numeric",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </Text>
          </View>
        </View>
      </View>
    </View>
  );
}
