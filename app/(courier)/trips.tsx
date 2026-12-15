import { router } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Alert, FlatList, RefreshControl, View } from "react-native";
import { AvailableTripCard } from "@/components/courier/AvailableTripCard";
import { CourierScreen } from "@/components/courier/CourierScreen";
import { FilterChips } from "@/components/courier/FilterChips";
import { NoticeCard } from "@/components/courier/NoticeCard";
import { SectionHeader } from "@/components/courier/SectionHeader";
import { TripCard } from "@/components/courier/TripCard";
import { Bike } from "@/components/icons";
import { Text } from "@/components/ui/Text";
import { getErrorMessage } from "@/context/AuthContext";
import { useCourierSession } from "@/context/CourierSessionContext";
import { dropoffStatuses, pickupStatuses } from "@/lib/api/courier";
import { missionStatusLabel } from "@/lib/courier/missionLabel";
import type { LocalTrip } from "@/lib/courier/types";
import { colors } from "@/lib/design/tokens";
import { orderStatusLabel, shortOrderNumber } from "@/lib/orderStatus";

type Filter = "all" | "completed" | "failed" | "available";

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "Toutes" },
  { key: "available", label: "En cours" },
  { key: "completed", label: "Terminées" },
  { key: "failed", label: "Échecs" },
];

const EMPTY: Record<Filter, { title: string; body: string }> = {
  all: {
    title: "Pas encore de courses",
    body: "Passez en ligne pour recevoir des offres. Vos courses terminées s’affichent ici.",
  },
  available: {
    title: "Aucune course en cours",
    body: "Les courses à prendre et votre course active s’affichent ici.",
  },
  completed: {
    title: "Aucune course terminée",
    body: "Vos livraisons terminées s’affichent ici.",
  },
  failed: {
    title: "Aucun échec ni annulation",
    body: "Les courses annulées ou échouées s’affichent ici.",
  },
};

export default function CourierTrips() {
  const {
    incomingOffer,
    availableOrders,
    serverActiveTrips,
    mission,
    trips,
    acceptOffer,
    claimAvailableOrder,
    dispatchHint,
    actionBusy,
    refreshAll,
  } = useCourierSession();
  const [filter, setFilter] = useState<Filter>("all");
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const claim = useCallback(
    (order: Parameters<typeof claimAvailableOrder>[0]) => {
      void claimAvailableOrder(order).catch((err) =>
        Alert.alert("Commande", getErrorMessage(err))
      );
    },
    [claimAvailableOrder]
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    setLoadError(false);
    try {
      await refreshAll();
    } catch {
      setLoadError(true);
    } finally {
      setRefreshing(false);
    }
  }, [refreshAll]);

  const history = useMemo(() => {
    if (filter === "available") return [];
    if (filter === "failed") {
      return trips.filter((t) => t.status === "failed" || t.status === "cancelled");
    }
    if (filter === "completed") {
      return trips.filter((t) => t.status === "completed");
    }
    return trips.filter((t) => t.status !== "active");
  }, [filter, trips]);

  const showAvailable = filter === "all" || filter === "available";
  const doneCount = trips.filter((t) => t.status === "completed").length;
  const liveCount =
    (mission ? 1 : 0) + (!mission ? serverActiveTrips.length : 0) + (incomingOffer && !mission ? 1 : 0);
  const resumeHref = pickupStatuses(mission?.status)
    ? "/(courier)/pickup"
    : dropoffStatuses(mission?.status)
      ? "/(courier)/dropoff"
      : null;

  const hasLive =
    showAvailable &&
    (availableOrders.length > 0 ||
      (!!incomingOffer && !mission) ||
      (!!mission && !!resumeHref) ||
      (!mission && serverActiveTrips.length > 0));

  const subtitle = `${liveCount > 0 ? `${liveCount} en cours · ` : ""}${doneCount} terminée${
    doneCount > 1 ? "s" : ""
  }`;

  const header = (
    <View className="gap-3.5 pb-3.5">
      {loadError ? (
        <NoticeCard
          tone="warning"
          title="Actualisation impossible"
          body="Vérifiez votre connexion, puis réessayez."
          action={{ label: "Réessayer", onPress: () => void onRefresh() }}
        />
      ) : null}

      {showAvailable && dispatchHint ? (
        <View accessibilityRole="alert">
          <NoticeCard tone="warning" title="Recherche de course" body={dispatchHint} />
        </View>
      ) : null}

      {showAvailable && availableOrders.length > 0 ? (
        <>
          <SectionHeader title="À prendre" />
          {availableOrders.map((order) => (
            <AvailableTripCard
              key={order.id}
              fare={order.total_charged}
              pickup={`Commande ${shortOrderNumber(order.id)}`}
              dropoff={orderStatusLabel(order.status)}
              busy={actionBusy}
              onView={() => claim(order)}
              onTake={() => claim(order)}
            />
          ))}
        </>
      ) : null}

      {showAvailable && incomingOffer && !mission ? (
        <>
          <SectionHeader title="Offre reçue" />
          <AvailableTripCard
            fare={incomingOffer.fare ?? incomingOffer.estEarningsXaf}
            pickup={incomingOffer.pickupName || "Restaurant"}
            pickupDistance={incomingOffer.pickupDistanceM}
            dropoff={incomingOffer.dropoffAddress || "Client"}
            dropoffDistance={incomingOffer.dropoffDistanceM}
            eta={incomingOffer.etaMinutes}
            busy={actionBusy}
            onView={() => router.push("/(courier)/offer")}
            onTake={() =>
              void acceptOffer().catch((err) =>
                Alert.alert("Course", getErrorMessage(err))
              )
            }
          />
        </>
      ) : null}

      {showAvailable && mission && resumeHref ? (
        <>
          <SectionHeader title="Course en cours" />
          <NoticeCard
            tone="success"
            title={incomingOffer?.pickupName || "Course en cours"}
            body={`${missionStatusLabel(mission.status)}${
              incomingOffer?.dropoffAddress ? ` · ${incomingOffer.dropoffAddress}` : ""
            }`}
            action={{ label: "Reprendre", onPress: () => router.push(resumeHref) }}
          />
        </>
      ) : null}

      {showAvailable && !mission && serverActiveTrips.length > 0 ? (
        <>
          <SectionHeader title="Courses actives" />
          {serverActiveTrips.map((trip) => (
            <TripCard
              key={`active-${trip.id}`}
              trip={trip}
              statusLabel={trip.orderStatus ? orderStatusLabel(trip.orderStatus) : undefined}
            />
          ))}
        </>
      ) : null}

      {filter === "all" && history.length > 0 ? (
        <SectionHeader title="Historique" />
      ) : null}
    </View>
  );

  const empty = EMPTY[filter];

  return (
    <CourierScreen title="Courses" subtitle={subtitle} tabBar scroll={false}>
      <FilterChips options={FILTERS} value={filter} onChange={setFilter} />
      <FlatList<LocalTrip>
        className="flex-1"
        data={history}
        keyExtractor={(t) => t.id}
        renderItem={({ item }) => (
          <TripCard
            trip={item}
            statusLabel={
              item.orderStatus && item.status === "active"
                ? orderStatusLabel(item.orderStatus)
                : undefined
            }
          />
        )}
        ItemSeparatorComponent={() => <View className="h-3" />}
        ListHeaderComponent={header}
        ListEmptyComponent={
          hasLive ? null : (
            <View className="items-center rounded-card border border-night-border bg-night-card px-6 py-8">
              <View className="h-14 w-14 items-center justify-center rounded-tile bg-night-well">
                <Bike size={26} color={colors.brand} />
              </View>
              <Text className="mt-4 text-center text-title font-extrabold text-cloud">
                {empty.title}
              </Text>
              <Text className="mt-1.5 text-center text-body font-medium leading-5 text-cloud-muted">
                {empty.body}
              </Text>
            </View>
          )
        }
        contentContainerStyle={{ paddingHorizontal: 22, paddingTop: 12, paddingBottom: 28 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            tintColor={colors.brand}
            colors={[colors.brand]}
            progressBackgroundColor={colors.nightCard}
          />
        }
      />
    </CourierScreen>
  );
}
