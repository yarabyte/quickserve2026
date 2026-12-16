import { Image } from "expo-image";
import * as Location from "expo-location";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Alert, Linking, Pressable, useWindowDimensions, View } from "react-native";
import { useAuth, getErrorMessage } from "@/context/AuthContext";
import { useBootstrap } from "@/context/BootstrapContext";
import { useCourierSession } from "@/context/CourierSessionContext";
import { useProfile } from "@/context/ProfileContext";
import { ApiError } from "@/lib/api/client";
import { courierTotals, localEarningsFromTrips } from "@/lib/courier/payout";
import { missionStatusLabel } from "@/lib/courier/missionLabel";
import { dropoffStatuses, pickupStatuses } from "@/lib/api/courier";
import {
  loadCourierKycStatus,
  saveCourierKycStatus,
} from "@/lib/auth/courierKycStorage";
import { CashTile } from "@/components/courier/CashGauge";
import { CourierScreen } from "@/components/courier/CourierScreen";
import { GoButton } from "@/components/courier/GoButton";
import { ListRow } from "@/components/courier/ListRow";
import { NoticeCard } from "@/components/courier/NoticeCard";
import { SectionHeader } from "@/components/courier/SectionHeader";
import { StatStrip } from "@/components/courier/StatStrip";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { Bike, MapPin, Pause, Settings } from "@/components/icons";
import { colors } from "@/lib/design/tokens";
import { formatAmount, formatDurationSec, formatPrice } from "@/lib/format";
import { confirmAction } from "@/lib/ui/confirm";
import { orderStatusLabel, shortOrderNumber } from "@/lib/orderStatus";

function isKycValidated(status: string | null | undefined) {
  return status === "validated" || status === "approved";
}

function firstName(full: string) {
  return full.trim().split(/\s+/)[0] || "Livreur";
}

function vehicleLabel(vehicle?: string | null) {
  switch (vehicle) {
    case "motorcycle":
    case "moto":
      return "Moto";
    case "bike":
    case "bicycle":
      return "Vélo";
    case "car":
      return "Voiture";
    case "scooter":
      return "Scooter";
    case "foot":
      return "À pied";
    default:
      return vehicle?.trim() || "Livreur";
  }
}

function tripStatusLabel(status: string) {
  switch (status) {
    case "completed":
      return "Terminée";
    case "cancelled":
      return "Annulée";
    case "active":
      return "En cours";
    default:
      return "Échec";
  }
}

/** Alert text for a failed rest/pause call. */
function restError(title: string, err: unknown) {
  Alert.alert(
    title,
    err instanceof ApiError ? err.problem.userMessage : "Réessayez dans un instant."
  );
}

export default function CourierHome() {
  const { session } = useAuth();
  const { zone, testDispatch } = useBootstrap();
  const { profile } = useProfile();
  const {
    online,
    shiftBusy,
    shiftStartedAt,
    kycStatus,
    vehicle,
    cash,
    rest,
    liftRest,
    pauseRest,
    resumeRest,
    earnings,
    trips,
    mission,
    incomingOffer,
    availableOrders,
    dispatchHint,
    actionBusy,
    claimAvailableOrder,
    goOnline,
    goOffline,
    setKycStatus,
    refreshAll,
  } = useCourierSession();

  const [now, setNow] = useState(Date.now());
  const [pauseOpen, setPauseOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const { width } = useWindowDimensions();
  const goSize = Math.round(Math.min(216, Math.max(164, width * 0.5)));

  useFocusEffect(
    useCallback(() => {
      void refreshAll();
    }, [refreshAll])
  );

  useEffect(() => {
    if (!online) return;
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [online]);

  const toggleOnline = async () => {
    if (shiftBusy) return;
    if (!online) {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        Alert.alert(
          "GPS requis",
          "Activez la localisation pour passer en ligne et recevoir des courses.",
          [
            { text: "Plus tard", style: "cancel" },
            {
              text: "Réglages",
              onPress: () => {
                void Linking.openSettings().catch(() => {});
              },
            },
          ]
        );
        return;
      }
    }
    const zoneId = zone?.zone_id;
    if (!online && !zoneId) {
      Alert.alert(
        "Zone inconnue",
        "Impossible de déterminer votre zone. Réessayez dans un instant."
      );
      return;
    }
    if (!online && zone && !zone.covered && !testDispatch) {
      Alert.alert(
        "Hors zone",
        "Vous n’êtes pas dans une zone couverte. Rapprochez-vous d’une zone Quick Serve pour passer en ligne."
      );
      return;
    }

    const accountId = session?.accountId;
    const status =
      kycStatus ?? (accountId ? await loadCourierKycStatus(accountId) : null);

    if (!online && !__DEV__ && (!status || status === "pending")) {
      Alert.alert(
        "KYC requis",
        "Soumettez votre dossier livreur avant de passer en ligne.",
        [
          { text: "Plus tard", style: "cancel" },
          { text: "Ouvrir KYC", onPress: () => router.push("/(courier)/kyc") },
        ]
      );
      return;
    }

    if (online) {
      const ok = await confirmAction({
        title: "Passer hors ligne ?",
        message: "Vous ne recevrez plus de nouvelles offres de course.",
        confirmLabel: "Passer hors ligne",
        cancelLabel: "Rester en ligne",
        destructive: true,
      });
      if (!ok) return;
    }

    try {
      if (!online) {
        await goOnline(zoneId!);
      } else {
        await goOffline();
      }
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.problem.code === "kyc_required") {
          const demoted =
            isKycValidated(status) || status === "submitted"
              ? "submitted"
              : "pending";
          setKycStatus(demoted);
          if (accountId) {
            await saveCourierKycStatus(accountId, demoted);
          }
          Alert.alert(
            "KYC requis",
            err.problem.userMessage ||
              "Votre dossier doit être validé avant de prendre des courses.",
            [
              { text: "Plus tard", style: "cancel" },
              {
                text: "Ouvrir KYC",
                onPress: () => router.push("/(courier)/kyc"),
              },
            ]
          );
          return;
        }
        if (err.problem.code === "not_found") {
          Alert.alert(
            "Compte coursier introuvable",
            "Ce compte n’a pas de profil livreur. Reconnectez-vous avec le bon rôle."
          );
          return;
        }
      }
      Alert.alert("Erreur", getErrorMessage(err));
    }
  };

  const onlineLabel =
    online && shiftStartedAt
      ? formatDurationSec((now - shiftStartedAt) / 1000)
      : "—";
  const completedCount = localEarningsFromTrips(trips).courses;
  const totals = courierTotals({ earnings, cash, trips });
  const recentTrips = trips.slice(0, 3);
  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshAll();
    } finally {
      setRefreshing(false);
    }
  };
  const resumeHref = pickupStatuses(mission?.status)
    ? "/(courier)/pickup"
    : dropoffStatuses(mission?.status)
      ? "/(courier)/dropoff"
      : null;

  const resting =
    rest != null &&
    (rest.state === "recovery" || rest.state === "paused" || rest.pause_after_ride);
  const inPause = rest?.state === "recovery" || rest?.state === "paused";
  const zoneName = zone?.name || zone?.city || "Zone à détecter";

  let heroTitle: string;
  let heroSubtitle: string;
  if (!online) {
    heroTitle = "Vous êtes hors ligne";
    heroSubtitle = "Appuyez sur GO pour recevoir des courses.";
  } else if (mission) {
    heroTitle = "Course en cours";
    heroSubtitle = "Votre position GPS est partagée pendant la mission.";
  } else if (availableOrders.length > 0) {
    heroTitle = "Des commandes vous attendent";
    heroSubtitle = `${availableOrders.length} ${
      availableOrders.length > 1 ? "commandes prêtes" : "commande prête"
    } à récupérer.`;
  } else {
    heroTitle = "En attente d’une course";
    heroSubtitle = dispatchHint || "Répondez vite à l’offre dès qu’elle arrive.";
  }

  const header = (
    <View className="flex-row items-center gap-3 px-screen pb-2 pt-2">
      <Pressable
        onPress={() => router.push("/(courier)/profile")}
        accessibilityRole="button"
        accessibilityLabel={`Profil de ${firstName(profile.name)}`}
        className="min-w-0 flex-1 flex-row items-center gap-3 active:opacity-80"
      >
        <View className="h-11 w-11 overflow-hidden rounded-full bg-night-well">
          {profile.avatar ? (
            <Image source={{ uri: profile.avatar }} style={{ flex: 1 }} contentFit="cover" />
          ) : (
            <View className="flex-1 items-center justify-center">
              <Text className="text-title font-extrabold text-brand">
                {(profile.name.trim()[0] || "L").toUpperCase()}
              </Text>
            </View>
          )}
        </View>
        <View className="min-w-0 flex-1">
          <Text numberOfLines={1} className="text-title font-extrabold tracking-tight text-cloud">
            Bonjour, {firstName(profile.name)}
          </Text>
          <View className="mt-0.5 flex-row items-center gap-1.5">
            <Bike size={13} color={colors.cloudMuted} />
            <Text className="text-caption font-medium text-cloud-muted">{vehicleLabel(vehicle)}</Text>
            <View className="h-1 w-1 rounded-full bg-cloud-faint" />
            <MapPin size={12} color={colors.cloudMuted} />
            <Text numberOfLines={1} className="min-w-0 flex-shrink text-caption font-medium text-cloud-muted">
              {zoneName}
            </Text>
          </View>
        </View>
      </Pressable>
      <Pressable
        onPress={() => router.push("/(courier)/settings")}
        accessibilityRole="button"
        accessibilityLabel="Réglages"
        className="h-11 w-11 items-center justify-center rounded-full bg-night-card active:opacity-70"
      >
        <Settings size={20} color={colors.cloudMuted} />
      </Pressable>
    </View>
  );

  return (
    <CourierScreen header={header} tabBar refreshing={refreshing} onRefresh={() => void onRefresh()}>
      {mission && resumeHref ? (
        <NoticeCard
          tone="success"
          title="Course en cours"
          body={`${incomingOffer?.pickupName || "Mission"} · ${missionStatusLabel(
            mission.status
          )}. Touchez pour reprendre.`}
          onPress={() => router.push(resumeHref)}
        />
      ) : incomingOffer ? (
        <NoticeCard
          tone="warning"
          title="Offre en attente"
          body={`${incomingOffer.pickupName || "Nouvelle course"}${
            incomingOffer.fare != null ? ` · ${formatPrice(incomingOffer.fare)}` : ""
          }`}
          onPress={() => router.push("/(courier)/offer")}
        />
      ) : null}

      <StatStrip
        onPress={() => router.push("/(courier)/earnings")}
        accessibilityLabel={`Gains ${formatAmount(totals.gains)} francs CFA, ${completedCount} ${
          completedCount > 1 ? "courses terminées" : "course terminée"
        }, ${online ? `en ligne depuis ${onlineLabel}` : "hors ligne"}. Ouvrir les gains.`}
        items={[
          {
            label: totals.source === "local" && trips.length > 0 ? "Gains (estim.)" : "Gains XAF",
            value: formatAmount(totals.gains),
            tone: "brand",
            weight: 1.5,
          },
          { label: completedCount > 1 ? "Courses" : "Course", value: String(completedCount) },
          { label: "En ligne", value: onlineLabel },
        ]}
      />

      <View className="items-center">
        <GoButton
          online={online}
          busy={shiftBusy}
          size={goSize}
          elapsedLabel={online && shiftStartedAt ? onlineLabel : null}
          onPress={() => void toggleOnline()}
        />
        <Text accessibilityRole="header" className="-mt-1 text-center text-headingLg font-extrabold tracking-tight text-cloud">
          {heroTitle}
        </Text>
        <Text className="mt-1.5 max-w-[320px] text-center text-body font-medium leading-[21px] text-cloud-muted">
          {heroSubtitle}
        </Text>
      </View>

      {resting ? (
        <NoticeCard
          tone="warning"
          title={rest?.message?.title || (rest?.state === "recovery" ? "Repos en cours" : "Pause")}
          body={[
            rest?.message?.body || "Aucune pénalité sur votre classement, vos offres ou vos gains.",
            rest?.rest_until
              ? `Jusqu’à ${new Date(rest.rest_until).toLocaleTimeString("fr-FR", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}${
                  rest.lift_wait_sec
                    ? ` · encore ${Math.ceil(rest.lift_wait_sec / 60)} min avant de lever.`
                    : "."
                }`
              : null,
          ]
            .filter(Boolean)
            .join(" ")}
          action={
            rest?.state === "recovery"
              ? {
                  label: "Je me sens bien",
                  onPress: () => void liftRest().catch((e) => restError("Repos", e)),
                }
              : rest?.state === "paused"
                ? {
                    label: "Reprendre",
                    onPress: () => void resumeRest().catch((e) => restError("Pause", e)),
                  }
                : undefined
          }
        />
      ) : null}

      {!isKycValidated(kycStatus) ? (
        <NoticeCard
          tone="brand"
          title={kycStatus === "submitted" ? "Dossier KYC en cours de revue" : "Complétez votre dossier KYC"}
          body={
            __DEV__
              ? "Mode test : vous pouvez quand même récupérer les commandes prêtes."
              : kycStatus === "submitted"
                ? "Vous pourrez passer en ligne dès qu’un administrateur l’aura validé."
                : "Soumettez votre dossier avant de passer en ligne."
          }
          onPress={() => router.push("/(courier)/kyc")}
        />
      ) : null}

      {zone && !zone.covered && !testDispatch ? (
        <NoticeCard
          tone="warning"
          title="Hors zone de livraison"
          body="Rapprochez-vous d’une zone Quick Serve pour passer en ligne."
        />
      ) : null}

      {__DEV__ && testDispatch ? (
        <NoticeCard title="Mode test" body="Zone Madagascar. Le shift n’ouvre que si le KYC serveur est validé." />
      ) : null}

      {availableOrders.length ? (
        <View className="gap-2.5">
          <SectionHeader title="Prêtes à récupérer" />
          {availableOrders.map((order) => (
            <View key={order.id} className="rounded-card border border-night-border bg-night-card p-4">
              <View className="flex-row items-start justify-between gap-3">
                <View className="min-w-0 flex-1">
                  <Text className="text-bodyLg font-extrabold text-cloud">{shortOrderNumber(order.id)}</Text>
                  <Text className="mt-0.5 text-small font-medium text-cloud-muted">
                    {orderStatusLabel(order.status)}
                    {order.item_count
                      ? ` · ${order.item_count} ${order.item_count > 1 ? "articles" : "article"}`
                      : ""}
                  </Text>
                </View>
                {order.total_charged != null ? (
                  <Text className="text-bodyLg font-extrabold text-brand">{formatPrice(order.total_charged)}</Text>
                ) : null}
              </View>
              <Button
                label="Récupérer cette commande"
                size="md"
                className="mt-3"
                loading={actionBusy}
                disabled={actionBusy}
                onPress={() =>
                  void claimAvailableOrder(order).catch((err) => {
                    Alert.alert("Erreur", getErrorMessage(err));
                  })
                }
              />
            </View>
          ))}
        </View>
      ) : null}

      {cash || (online && !inPause) ? (
        <View className="flex-row gap-3">
          {cash ? <CashTile cash={cash} onPress={() => router.push("/(courier)/earnings")} /> : null}
          {online && !inPause ? (
            <Pressable
              onPress={() => setPauseOpen((v) => !v)}
              accessibilityRole="button"
              accessibilityLabel="Faire une pause, sans pénalité"
              accessibilityState={{ expanded: pauseOpen }}
              className={`min-h-[128px] flex-1 rounded-card border p-4 active:opacity-85 ${
                pauseOpen ? "border-amber/50 bg-amber/10" : "border-night-border bg-night-card"
              }`}
            >
              <View className="h-9 w-9 items-center justify-center rounded-chip bg-night-well">
                <Pause size={18} color={colors.amber} />
              </View>
              <Text className="mt-3 text-title font-extrabold text-cloud">Pause</Text>
              <Text className="mt-0.5 text-caption font-semibold text-cloud-muted">
                {mission ? "Après cette course" : "Sans pénalité"}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {pauseOpen && online && !inPause ? (
        <View className="rounded-card border border-night-border bg-night-card p-4">
          <Text className="text-body font-semibold text-cloud-muted">
            {mission
              ? "La pause commencera à la fin de cette course. Combien de temps ?"
              : "Vous reprenez quand vous êtes prêt. Combien de temps ?"}
            {rest?.profile_enabled && rest.effort_left_min != null
              ? ` (${rest.effort_left_min} min d’effort avant le prochain seuil.)`
              : ""}
          </Text>
          <View className="mt-3 flex-row gap-2.5">
            {[10, 20, 30].map((minutes) => (
              <Pressable
                key={minutes}
                onPress={() => {
                  setPauseOpen(false);
                  void pauseRest(minutes).catch((e) => restError("Pause", e));
                }}
                accessibilityRole="button"
                accessibilityLabel={`Pause de ${minutes} minutes`}
                className="min-h-[48px] flex-1 items-center justify-center rounded-2xl bg-night-well active:bg-night-border"
              >
                <Text className="text-bodyLg font-extrabold text-cloud">{minutes} min</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {cash && (cash.level === "warning" || cash.level === "blocked") ? (
        <NoticeCard
          tone="warning"
          title={cash.level === "blocked" ? "Plafond d’espèces atteint" : "Proche du plafond d’espèces"}
          body={
            cash.level === "blocked"
              ? "Déclarez une remise dans Gains avant de prendre de nouvelles courses en espèces."
              : "Remettez vos espèces avant le plafond. La course en cours n’est pas interrompue."
          }
          onPress={() => router.push("/(courier)/earnings")}
        />
      ) : null}

      <SectionHeader
        title="Dernières courses"
        actionLabel={recentTrips.length ? "Tout voir" : undefined}
        onAction={() => router.push("/(courier)/trips")}
      />
      {recentTrips.length === 0 ? (
        <View className="items-center rounded-card border border-dashed border-night-border px-5 py-7">
          <View className="h-12 w-12 items-center justify-center rounded-full bg-night-well">
            <Bike size={22} color={colors.amber} />
          </View>
          <Text className="mt-3 text-bodyLg font-extrabold text-cloud">Aucune course pour le moment</Text>
          <Text className="mt-1 text-center text-small font-medium leading-5 text-cloud-muted">
            Vos courses terminées apparaîtront ici.
          </Text>
        </View>
      ) : (
        <View className="-mt-1 gap-2.5">
          {recentTrips.map((trip) => (
            <ListRow
              key={trip.id}
              icon={Bike}
              iconColor={trip.status === "completed" ? colors.amber : colors.cloudFaint}
              title={trip.restaurantName}
              subtitle={tripStatusLabel(trip.status)}
              value={trip.fare != null ? formatPrice(trip.fare) : undefined}
              valueTone={trip.status === "completed" ? "brand" : "muted"}
              onPress={() => router.push("/(courier)/trips")}
            />
          ))}
        </View>
      )}
    </CourierScreen>
  );
}
