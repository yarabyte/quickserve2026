import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import * as Location from "expo-location";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Animated,
  Easing,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth, getErrorMessage } from "@/context/AuthContext";
import { useBootstrap } from "@/context/BootstrapContext";
import { useCourierSession } from "@/context/CourierSessionContext";
import { useProfile } from "@/context/ProfileContext";
import { ApiError } from "@/lib/api/client";
import { localEarningsFromTrips } from "@/lib/courier/payout";
import {
  dropoffStatuses,
  pickupStatuses,
} from "@/lib/api/courier";
import {
  loadCourierKycStatus,
  saveCourierKycStatus,
} from "@/lib/auth/courierKycStorage";
import { CourierTabBar } from "@/components/CourierTabBar";
import { Button } from "@/components/ui/Button";
import {
  Bike,
  ChevronRight,
  Clock,
  MapPin,
  Settings,
  TrendingUp,
} from "@/components/icons";
import { formatDurationSec, formatPrice } from "@/lib/format";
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

function cashLevelLabel(level?: string) {
  switch (level) {
    case "blocked":
      return "Plafond atteint";
    case "warning":
      return "Proche du plafond";
    default:
      return "Encours OK";
  }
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
  const pulse = useRef(new Animated.Value(1)).current;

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
          "Active la localisation pour passer en ligne et recevoir des courses.",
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
        "Impossible de déterminer ta zone. Réessaie dans un instant."
      );
      return;
    }
    if (!online && zone && !zone.covered && !testDispatch) {
      Alert.alert(
        "Hors zone",
        "Tu n’es pas dans une zone couverte. Approche-toi d’une zone Quick Serve pour passer en ligne."
      );
      return;
    }

    const accountId = session?.accountId;
    const status =
      kycStatus ?? (accountId ? await loadCourierKycStatus(accountId) : null);

    if (!online && !__DEV__ && (!status || status === "pending")) {
      Alert.alert(
        "KYC requis",
        "Soumets ton dossier livreur avant de passer en ligne.",
        [
          { text: "Plus tard", style: "cancel" },
          { text: "Ouvrir KYC", onPress: () => router.push("/(courier)/kyc") },
        ]
      );
      return;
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
              "Ton dossier doit être validé avant de prendre des courses.",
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
            "Ce compte n’a pas de profil livreur. Reconnecte-toi avec le bon rôle."
          );
          return;
        }
      }
      Alert.alert("Erreur", getErrorMessage(err));
    }
  };

  useEffect(() => {
    if (!online) {
      pulse.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1.55,
          duration: 900,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 1,
          duration: 900,
          easing: Easing.in(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [online, pulse]);

  const ceilingPct = cash
    ? Math.min(100, Math.round((cash.cash_balance / Math.max(cash.ceiling, 1)) * 100))
    : 0;
  const onlineLabel =
    online && shiftStartedAt
      ? formatDurationSec((now - shiftStartedAt) / 1000)
      : "—";
  const completedCount = trips.filter((t) => t.status === "completed").length;
  const local = localEarningsFromTrips(trips);
  const gains = (earnings?.delivered_total ?? 0) + local.gains;
  const recentTrips = trips.slice(0, 2);
  const resumeHref = pickupStatuses(mission?.status)
    ? "/(courier)/pickup"
    : dropoffStatuses(mission?.status)
      ? "/(courier)/dropoff"
      : null;

  return (
    <View className="flex-1 bg-night-bg">
      <SafeAreaView className="flex-1" edges={["top"]}>
        <View className="flex-row items-center gap-3.5 px-[22px] pb-3.5 pt-1.5">
          <Pressable
            onPress={() => router.push("/(courier)/profile")}
            className="active:opacity-80"
          >
            <View className="h-[52px] w-[52px] overflow-hidden rounded-full border-2 border-brand">
              {profile.avatar ? (
                <Image
                  source={{ uri: profile.avatar }}
                  style={{ flex: 1 }}
                  contentFit="cover"
                />
              ) : (
                <View className="flex-1 items-center justify-center bg-night-well">
                  <Text className="text-[19px] font-extrabold text-brand">
                    {(profile.name.trim()[0] || "L").toUpperCase()}
                  </Text>
                </View>
              )}
            </View>
          </Pressable>
          <Pressable
            onPress={() => router.push("/(courier)/profile")}
            className="min-w-0 flex-1 active:opacity-80"
          >
            <Text className="text-[20px] font-extrabold tracking-tight text-cloud">
              Bonjour, {firstName(profile.name)}
            </Text>
            <View className="mt-1 flex-row flex-wrap items-center gap-x-2 gap-y-1">
              <View className="flex-row items-center gap-1">
                <Bike size={13} color="#A99C89" />
                <Text className="text-[14px] font-medium text-cloud-muted">
                  {vehicleLabel(vehicle)}
                </Text>
              </View>
              <View className="h-1 w-1 rounded-full bg-night-border" />
              <View className="flex-row items-center gap-1">
                <MapPin size={12} color="#A99C89" />
                <Text className="text-[14px] font-medium text-cloud-muted">
                  {zone?.name || zone?.city || "Zone à détecter"}
                </Text>
              </View>
            </View>
          </Pressable>
          <Pressable
            onPress={() => router.push("/(courier)/settings")}
            className="h-11 w-11 items-center justify-center rounded-full border border-night-border bg-night-card active:opacity-70"
          >
            <Settings size={20} color="#A99C89" />
          </Pressable>
        </View>

        <ScrollView
          className="flex-1"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 22, paddingBottom: 20 }}
        >
          {availableOrders.length === 0 ? (
            <View className="mb-3.5 rounded-[18px] border border-amber/40 bg-amber/15 px-4 py-3">
              <Text className="text-[16px] font-extrabold text-amber">
                Pas de course à récupérer
              </Text>
              <Text className="mt-0.5 text-[14px] font-medium text-cloud-muted">
                {dispatchHint ||
                  "Les commandes terminées ou déjà prises n’apparaissent plus ici."}
              </Text>
            </View>
          ) : null}

          {rest && (rest.state === "recovery" || rest.state === "paused" || rest.pause_after_ride) ? (
            <View className="mb-3.5 rounded-[18px] border border-amber/40 bg-amber/15 px-4 py-3">
              <Text className="text-[16px] font-extrabold text-amber">
                {rest.message?.title ||
                  (rest.state === "recovery" ? "Repos en cours" : "Pause")}
              </Text>
              <Text className="mt-0.5 text-[14px] font-medium text-cloud-muted">
                {rest.message?.body ||
                  "Aucune pénalité sur ton classement, tes offres ou tes gains."}
              </Text>
              {rest.rest_until ? (
                <Text className="mt-1 text-[14px] font-semibold text-cloud">
                  Jusqu’à{" "}
                  {new Date(rest.rest_until).toLocaleTimeString("fr-FR", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                  {rest.lift_wait_sec
                    ? ` · encore ${Math.ceil(rest.lift_wait_sec / 60)} min avant de lever`
                    : ""}
                </Text>
              ) : null}
              {rest.state === "recovery" ? (
                <Pressable
                  onPress={() => {
                    void liftRest().catch((err) => {
                      Alert.alert(
                        "Repos",
                        err instanceof ApiError
                          ? err.problem.userMessage
                          : "Réessaie dans un instant."
                      );
                    });
                  }}
                  className="mt-3 self-start rounded-full bg-amber px-3 py-2 active:opacity-80"
                >
                  <Text className="text-[15px] font-extrabold text-ink">
                    Je me sens bien
                  </Text>
                </Pressable>
              ) : null}
              {rest.state === "paused" ? (
                <Pressable
                  onPress={() => {
                    void resumeRest().catch((err) => {
                      Alert.alert(
                        "Pause",
                        err instanceof ApiError
                          ? err.problem.userMessage
                          : "Réessaie dans un instant."
                      );
                    });
                  }}
                  className="mt-3 self-start rounded-full bg-amber px-3 py-2 active:opacity-80"
                >
                  <Text className="text-[15px] font-extrabold text-ink">
                    Reprendre
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {online && rest?.state !== "recovery" && rest?.state !== "paused" ? (
            <View className="mb-3.5 rounded-[18px] border border-night-border bg-night-card px-4 py-3">
              <Text className="text-[16px] font-extrabold text-cloud">
                Pause volontaire
              </Text>
              <Text className="mt-0.5 text-[14px] font-medium text-cloud-muted">
                {mission
                  ? "Elle commencera à la fin de cette course. Aucune pénalité."
                  : "Aucune pénalité. Tu reprends quand tu es prêt."}
                {rest?.profile_enabled && rest.effort_left_min != null
                  ? ` · ${rest.effort_left_min} min d’effort avant le prochain seuil.`
                  : ""}
              </Text>
              <View className="mt-3 flex-row gap-2">
                {[10, 20, 30].map((minutes) => (
                  <Pressable
                    key={minutes}
                    onPress={() => {
                      void pauseRest(minutes).catch((err) => {
                        Alert.alert(
                          "Pause",
                          err instanceof ApiError
                            ? err.problem.userMessage
                            : "Réessaie dans un instant."
                        );
                      });
                    }}
                    className="rounded-full border border-night-border px-3 py-2 active:opacity-80"
                  >
                    <Text className="text-[15px] font-extrabold text-cloud">
                      {minutes} min
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}

          {!isKycValidated(kycStatus) ? (
            <Pressable
              onPress={() => router.push("/(courier)/kyc")}
              className="mb-3.5 rounded-[18px] border border-brand/40 bg-brand/15 px-4 py-3 active:opacity-90"
            >
              <Text className="text-[16px] font-extrabold text-brand">
                {kycStatus === "submitted"
                  ? "Dossier KYC en revue"
                  : "Compléter mon KYC"}
              </Text>
              <Text className="mt-0.5 text-[14px] font-medium text-cloud-muted">
                {__DEV__
                  ? "Mode test : tu peux quand même récupérer toutes les commandes ci-dessous."
                  : kycStatus === "submitted"
                    ? "Le serveur refuse le shift tant qu’un admin n’a pas validé le KYC."
                    : "Soumets ton dossier avant de passer en ligne."}
                {kycStatus ? ` · ${kycStatus}` : ""}
              </Text>
            </Pressable>
          ) : null}

          {mission && resumeHref ? (
            <Pressable
              onPress={() => router.push(resumeHref)}
              className="mb-3.5 rounded-[18px] border border-success/40 bg-success/15 px-4 py-3 active:opacity-90"
            >
              <Text className="text-[16px] font-extrabold text-success">
                Course en cours
              </Text>
              <Text className="mt-0.5 text-[14px] font-medium text-cloud-muted">
                {incomingOffer?.pickupName || "Mission"} · {mission.status} · Reprendre
              </Text>
            </Pressable>
          ) : incomingOffer ? (
            <Pressable
              onPress={() => router.push("/(courier)/offer")}
              className="mb-3.5 rounded-[18px] border border-amber/40 bg-amber/15 px-4 py-3 active:opacity-90"
            >
              <Text className="text-[16px] font-extrabold text-amber">
                Offre en attente
              </Text>
              <Text className="mt-0.5 text-[14px] font-medium text-cloud-muted">
                {incomingOffer.pickupName || "Nouvelle course"}
                {incomingOffer.fare != null
                  ? ` · ${formatPrice(incomingOffer.fare)}`
                  : ""}
              </Text>
            </Pressable>
          ) : null}

          {availableOrders.length ? (
            <View className="mb-3.5 gap-2.5">
              <Text className="text-[15px] font-extrabold tracking-wide text-cloud-muted">
                PRÊTES À RÉCUPÉRER
              </Text>
              {availableOrders.map((order) => (
                <View
                  key={order.id}
                  className="rounded-[18px] border border-amber/40 bg-amber/10 px-4 py-3"
                >
                  <View className="flex-row items-start justify-between gap-3">
                    <View className="min-w-0 flex-1">
                      <Text className="text-[16px] font-extrabold text-cloud">
                        {shortOrderNumber(order.id)}
                      </Text>
                      <Text className="mt-0.5 text-[14px] font-medium text-cloud-muted">
                        {orderStatusLabel(order.status)}
                        {order.item_count ? ` · ${order.item_count} art.` : ""}
                      </Text>
                    </View>
                    {order.total_charged != null ? (
                      <Text className="text-[16px] font-extrabold text-brand">
                        {formatPrice(order.total_charged)}
                      </Text>
                    ) : null}
                  </View>
                  <Button
                    label="Récupérer cette commande"
                    variant="night"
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

          <Pressable
            onPress={() => void toggleOnline()}
            className="overflow-hidden rounded-[24px] active:opacity-95"
            style={online ? styles.onlineGlow : undefined}
          >
            <LinearGradient
              colors={
                online
                  ? ["#1BC87F", "#0E9A61", "#0B7A4D"]
                  : ["#3A2E22", "#2A2118", "#1E1712"]
              }
              locations={[0, 0.55, 1]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={{ padding: 22 }}
            >
              <View className="mb-3 self-start rounded-full bg-white/15 px-2.5 py-1">
                <Text className="text-[13px] font-extrabold tracking-wide text-white">
                  {online ? "STATUT ACTIF" : "EN PAUSE"}
                </Text>
              </View>
              <View className="flex-row items-center justify-between">
                <View className="min-w-0 flex-1 pr-3">
                  <View className="flex-row items-center gap-2.5">
                    <View className="h-3 w-3 items-center justify-center">
                      {online ? (
                        <Animated.View
                          style={[
                            styles.pulseRing,
                            {
                              transform: [{ scale: pulse }],
                              opacity: pulse.interpolate({
                                inputRange: [1, 1.55],
                                outputRange: [0.55, 0],
                              }),
                            },
                          ]}
                        />
                      ) : null}
                      <View
                        className={`h-2.5 w-2.5 rounded-full ${
                          online ? "bg-white" : "bg-cloud-faint"
                        }`}
                      />
                    </View>
                    <Text className="text-[20px] font-extrabold text-white">
                      {online ? "Vous êtes en ligne" : "Vous êtes hors ligne"}
                    </Text>
                  </View>
                  <Text className="mt-2 text-[15px] font-semibold leading-[1.35] text-white/80">
                    {online
                      ? mission
                        ? "Mission en cours — tes pings GPS sont actifs."
                        : "En attente d’une course. Réponds vite à l’offre."
                      : "Activez-vous pour recevoir des courses"}
                  </Text>
                </View>
                <View
                  className={`h-9 w-[62px] justify-center rounded-full p-1 ${
                    online ? "items-end" : "items-start"
                  }`}
                  style={{ backgroundColor: "rgba(255,255,255,0.28)" }}
                >
                  <View className="h-[28px] w-[28px] rounded-full bg-white" />
                </View>
              </View>
            </LinearGradient>
          </Pressable>

          <View className="mt-4 flex-row gap-2.5">
            <Pressable
              onPress={() => router.push("/(courier)/trips")}
              className="flex-1 rounded-[18px] border border-night-border bg-night-card px-3 py-3.5 active:opacity-80"
              style={styles.cardShadow}
            >
              <View className="mb-2 h-8 w-8 items-center justify-center rounded-[10px] bg-night-well">
                <Bike size={16} color="#F79256" />
              </View>
              <Text className="text-[22px] font-extrabold text-cloud">
                {completedCount}
              </Text>
              <Text className="mt-0.5 text-[13px] font-semibold text-cloud-muted">
                Courses
              </Text>
            </Pressable>
            <Pressable
              onPress={() => router.push("/(courier)/earnings")}
              className="flex-1 rounded-[18px] border border-night-border bg-night-card px-3 py-3.5 active:opacity-80"
              style={styles.cardShadow}
            >
              <View className="mb-2 h-8 w-8 items-center justify-center rounded-[10px] bg-night-wellBrand">
                <TrendingUp size={15} color="#EE5A24" strokeWidth={2.4} />
              </View>
              <Text className="text-[17px] font-extrabold text-brand">
                {formatPrice(gains)}
              </Text>
              <Text className="mt-0.5 text-[13px] font-semibold text-cloud-muted">
                Gains
              </Text>
            </Pressable>
            <View
              className="flex-1 rounded-[18px] border border-night-border bg-night-card px-3 py-3.5"
              style={styles.cardShadow}
            >
              <View className="mb-2 h-8 w-8 items-center justify-center rounded-[10px] bg-night-well">
                <Clock size={15} color="#A99C89" />
              </View>
              <Text className="text-[19px] font-extrabold text-cloud">
                {onlineLabel}
              </Text>
              <Text className="mt-0.5 text-[13px] font-semibold text-cloud-muted">
                En ligne
              </Text>
            </View>
          </View>

          {cash ? (
            <View
              className="mt-4 rounded-[20px] border border-night-border bg-night-card p-4"
              style={styles.cardShadow}
            >
              <View className="mb-3 flex-row items-start justify-between">
                <View>
                  <Text className="text-[16px] font-extrabold text-cloud">
                    Encours espèces
                  </Text>
                  <Text className="mt-0.5 text-[14px] font-medium text-cloud-muted">
                    {formatPrice(cash.cash_balance)} / plafond{" "}
                    {formatPrice(cash.ceiling)}
                  </Text>
                </View>
                <View
                  className={`rounded-full px-2.5 py-1 ${
                    cash.level === "blocked"
                      ? "bg-red-500/20"
                      : cash.level === "warning"
                        ? "bg-amber/20"
                        : "bg-success/15"
                  }`}
                >
                  <Text
                    className={`text-[14px] font-extrabold ${
                      cash.level === "blocked"
                        ? "text-red-400"
                        : cash.level === "warning"
                          ? "text-amber"
                          : "text-success"
                    }`}
                  >
                    {ceilingPct} %
                  </Text>
                </View>
              </View>
              <View className="h-2.5 overflow-hidden rounded-full bg-night-border">
                <LinearGradient
                  colors={
                    cash.level === "blocked"
                      ? ["#EF4444", "#B91C1C"]
                      : ["#EE5A24", "#F79256"]
                  }
                  start={{ x: 0, y: 0.5 }}
                  end={{ x: 1, y: 0.5 }}
                  style={{ width: `${ceilingPct}%`, height: "100%", borderRadius: 999 }}
                />
              </View>
              <Text className="mt-3 text-[15px] font-semibold text-cloud-muted">
                {cashLevelLabel(cash.level)} · restant {formatPrice(cash.remaining)}
              </Text>
              {cash.level === "warning" || cash.level === "blocked" ? (
                <Text className="mt-1 text-[14px] font-medium text-amber">
                  {cash.level === "blocked"
                    ? "Plafond atteint. Déclare une remise dans Gains avant de nouvelles courses en espèces."
                    : "Remets tes espèces avant le plafond. La course en cours n’est pas coupée."}
                </Text>
              ) : null}
            </View>
          ) : null}

          <View
            className="mt-4 rounded-[20px] border border-night-border bg-night-card p-4"
            style={styles.cardShadow}
          >
            <View className="mb-1.5 self-start rounded-full bg-night-well px-2.5 py-1">
              <Text className="text-[13px] font-extrabold tracking-wide text-cloud-muted">
                ZONE
              </Text>
            </View>
            <Text className="text-[18px] font-extrabold text-cloud">
              {zone?.name || zone?.city || "Zone à détecter"}
            </Text>
            <Text className="mt-1 text-[14px] font-medium text-cloud-muted">
              {testDispatch
                ? "Mode test — zone Madagascar. Le shift n’ouvre que si le KYC serveur est validé."
                : zone?.covered
                  ? "Tu es dans une zone couverte. Passe en ligne pour recevoir des offres."
                  : "Hors couverture — approche-toi d’une zone Quick Serve."}
            </Text>
          </View>

          <View className="mb-1 mt-5 flex-row items-end justify-between">
            <Text className="text-[17px] font-extrabold text-cloud">
              Dernières courses
            </Text>
            <Pressable
              onPress={() => router.push("/(courier)/trips")}
              className="active:opacity-70"
            >
              <Text className="text-[15px] font-bold text-brand">Voir tout</Text>
            </Pressable>
          </View>

          <View className="mt-3 gap-2.5">
            {recentTrips.length === 0 ? (
              <Text className="py-6 text-center text-[15px] font-medium text-cloud-muted">
                Tes courses terminées apparaîtront ici.
              </Text>
            ) : (
              recentTrips.map((trip) => (
                <Pressable
                  key={trip.id}
                  onPress={() => router.push("/(courier)/trips")}
                  className="flex-row items-center gap-3 rounded-[18px] border border-night-border bg-night-card p-3 active:opacity-80"
                >
                  <View className="h-12 w-12 items-center justify-center rounded-[12px] bg-night-well">
                    <Bike size={18} color="#F79256" />
                  </View>
                  <View className="min-w-0 flex-1">
                    <Text
                      numberOfLines={1}
                      className="text-[16px] font-extrabold text-cloud"
                    >
                      {trip.restaurantName}
                    </Text>
                    <Text className="mt-0.5 text-[13px] font-medium text-cloud-muted">
                      {trip.status === "completed"
                        ? "Terminée"
                        : trip.status === "cancelled"
                          ? "Annulée"
                          : trip.status === "active"
                            ? "En cours"
                            : "Échec"}
                    </Text>
                  </View>
                  {trip.fare != null ? (
                    <Text className="text-[16px] font-extrabold text-brand">
                      {formatPrice(trip.fare)}
                    </Text>
                  ) : null}
                  <ChevronRight size={16} color="#7C7160" />
                </Pressable>
              ))
            )}
          </View>
        </ScrollView>
      </SafeAreaView>
      <CourierTabBar />
    </View>
  );
}

const styles = StyleSheet.create({
  pulseRing: {
    position: "absolute",
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: "#fff",
    left: -1,
    top: -1,
  },
  onlineGlow: {
    ...Platform.select({
      ios: {
        shadowColor: "#17B877",
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.35,
        shadowRadius: 18,
      },
      android: { elevation: 6 },
      default: {},
    }),
  },
  cardShadow: {
    ...Platform.select({
      ios: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.22,
        shadowRadius: 12,
      },
      android: { elevation: 3 },
      default: {},
    }),
  },
});
