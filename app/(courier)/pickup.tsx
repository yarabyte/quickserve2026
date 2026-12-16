import { isLocalTestMissionId } from "@/lib/dev/testMission";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CourierMap } from "@/components/CourierMap";
import { GuidanceBanner } from "@/components/map/GuidanceBanner";
import { NavigationErrorBanner } from "@/components/map/NavigationErrorBanner";
import { ContactActions } from "@/components/chat/ContactActions";
import { AddressCard } from "@/components/courier/AddressCard";
import { MissionSheet, MissionStepper } from "@/components/courier/MissionSheet";
import { MissionSosButton } from "@/components/courier/MissionSosButton";
import { Bag, ClipboardList } from "@/components/icons";
import { Text } from "@/components/ui/Text";
import { SwipeToConfirm } from "@/components/ui/SwipeToConfirm";
import { Button } from "@/components/ui/Button";
import { getErrorMessage } from "@/context/AuthContext";
import { useCourierPrefs } from "@/context/CourierPrefsContext";
import { useCourierSession } from "@/context/CourierSessionContext";
import { ApiError } from "@/lib/api/client";
import { colors } from "@/lib/design/tokens";
import { missionStatusLabel } from "@/lib/courier/missionLabel";
import { formatDistance, formatDuration } from "@/lib/nav/format";
import { useMissionBackGuard } from "@/lib/courier/useMissionBackGuard";
import { useSpeedKmh } from "@/lib/map/useSpeed";
import { useGuidance } from "@/lib/nav/useGuidance";
import { formatDistanceM } from "@/lib/format";
import { stopNavSpeech } from "@/lib/navSpeech";

export default function CourierPickup() {
  const insets = useSafeAreaInsets();
  const { speakNav } = useCourierPrefs();
  const {
    mission,
    incomingOffer,
    navigation,
    navigationError,
    liveFix,
    routePlan,
    coords,
    actionBusy,
    advanceMission,
    completeActiveStop,
    submitPickupCode,
    refreshNavigation,
    triggerSos,
    openMaps,
  } = useCourierSession();
  useMissionBackGuard(!!mission);
  const guidanceTarget = navigation?.target ?? "restaurant";
  const guidance = useGuidance({
    route: navigation?.route,
    fix: liveFix,
    legKey: `${mission?.id ?? ""}:${guidanceTarget}`,
    requestReroute: async () =>
      (await refreshNavigation(guidanceTarget === "client" ? "client" : "restaurant"))
        ?.route ?? null,
    speak: speakNav,
  });
  const speedKmh = useSpeedKmh(
    liveFix && liveFix.ts != null
      ? { lat: liveFix.lat, lng: liveFix.lng, ts: liveFix.ts, mps: liveFix.speed }
      : null
  );
  const [swipeKey, setSwipeKey] = useState(0);
  const [pickupCode, setPickupCode] = useState("");
  const [proofSent, setProofSent] = useState(false);

  const restaurantName =
    incomingOffer?.pickupName ||
    (navigation?.target === "restaurant" ? navigation.address : null) ||
    "Restaurant";
  const address =
    incomingOffer?.pickupAddress ||
    navigation?.address ||
    routePlan?.next_stop?.address ||
    "";
  const arrived = mission?.status === "at_restaurant";

  useEffect(() => {
    if (!mission) {
      router.replace("/(courier)/home");
      return;
    }
    void refreshNavigation("restaurant");
    setProofSent(false);
    setPickupCode("");
    if (mission.status === "assigned") {
      void advanceMission("to_pickup").catch((err) => {
        if (err instanceof ApiError && err.problem.code === "mission_modified") {
          Alert.alert(
            "Course mise à jour",
            "L’état a changé. Rouvrez la course."
          );
        }
      });
    }
    speakNav(`Récupération. ${restaurantName}. ${address}.`);
    return () => {
      stopNavSpeech();
    };
    // Initial cue + assigned → to_pickup only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mission?.id]);

  const atRestaurant = async () => {
    try {
      const nextStop = routePlan?.next_stop;
      if (
        (routePlan?.route_version ?? 0) > 0 &&
        nextStop?.kind === "pickup"
      ) {
        await completeActiveStop();
      } else {
        await advanceMission("at_restaurant");
      }
    } catch (err) {
      Alert.alert("Erreur", getErrorMessage(err));
    }
  };

  const pickedUp = async () => {
    const localTest = isLocalTestMissionId(mission?.id);
    try {
      if (arrived && !localTest && !proofSent) {
        const code = pickupCode.trim().toUpperCase();
        if (!/^[A-Z0-9]{4}$/.test(code)) {
          setSwipeKey((n) => n + 1);
          Alert.alert(
            "Code de retrait",
            "Saisissez le code à 4 caractères affiché par le restaurant."
          );
          return;
        }
        await submitPickupCode(code);
        setProofSent(true);
      }
      const nextStop = routePlan?.next_stop;
      if (
        (routePlan?.route_version ?? 0) > 0 &&
        nextStop?.kind === "pickup"
      ) {
        const plan = await completeActiveStop();
        const following = plan?.next_stop;
        if (following?.kind === "dropoff") {
          await refreshNavigation("client");
          router.replace("/(courier)/dropoff");
          return;
        }
        if (following?.kind === "pickup") {
          await refreshNavigation("restaurant");
          setSwipeKey((n) => n + 1);
          return;
        }
      }
      await advanceMission("delivering");
      await refreshNavigation("client");
      router.replace("/(courier)/dropoff");
    } catch (err) {
      setSwipeKey((n) => n + 1);
      if (err instanceof ApiError && err.problem.code === "transition_forbidden") {
        Alert.alert(
          "Pas encore",
          "Signalez d’abord votre arrivée au restaurant."
        );
        return;
      }
      if (err instanceof ApiError && err.problem.code === "pickup_code_required") {
        setProofSent(false);
        Alert.alert(
          "Code requis",
          "Validez le code affiché par le restaurant avant de partir."
        );
        return;
      }
      if (
        err instanceof ApiError &&
        (err.problem.code === "pickup_code_invalid" ||
          err.problem.code === "pickup_code_format")
      ) {
        setProofSent(false);
        Alert.alert(
          "Code refusé",
          "Le code n’est pas accepté. Vérifiez les 4 caractères affichés au restaurant."
        );
        return;
      }
      if (err instanceof ApiError && err.problem.code === "mission_modified") {
        Alert.alert("Course mise à jour", "L’état a changé. Rouvrez la course.");
        return;
      }
      const msg = getErrorMessage(err);
      Alert.alert(
        "Erreur",
        /network|internet|timeout|Failed to fetch|Network request failed/i.test(
          msg
        )
          ? "Pas de connexion. Réessayez dès que le réseau revient."
          : msg
      );
    }
  };

  const sos = () => {
    Alert.alert(
      "Alerte SOS",
      "L’équipe opérationnelle sera prévenue tout de suite, puis par SMS et appel si besoin.",
      [
        { text: "Annuler", style: "cancel" },
        {
          text: "Envoyer SOS",
          style: "destructive",
          onPress: async () => {
            try {
              await triggerSos("incident");
              Alert.alert(
                "Alerte envoyée",
                "Restez en sécurité. L’équipe opérationnelle est alertée."
              );
            } catch (err) {
              Alert.alert("Erreur", getErrorMessage(err));
            }
          },
        },
      ]
    );
  };

  if (!mission) return null;

  const meta = guidance && !guidance.arrived
    ? `${formatDistance(guidance.remainingMeters)} · ${formatDuration(guidance.etaSeconds)}`
    : incomingOffer?.pickupDistanceM != null
      ? formatDistanceM(incomingOffer.pickupDistanceM)
      : "";
  const isTest = isLocalTestMissionId(mission.id);

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      className="flex-1 bg-night-bg"
    >
      <View className="flex-1">
        <CourierMap
          courier={coords}
          destination={
            navigation &&
            Number.isFinite(navigation.lat) &&
            Number.isFinite(navigation.lng)
              ? { lat: navigation.lat, lng: navigation.lng }
              : null
          }
          routePath={navigation?.route?.path}
          straightFallback={false}
          navigationMode
          tone="dark"
          trailKey={mission.id}
          insets={{ top: insets.top + 70, bottom: 80 }}
        />
        <MissionSosButton onPress={sos} top={insets.top + 4} />
        {navigationError ? (
          <NavigationErrorBanner
            failure={navigationError}
            top={insets.top + 58}
            onRetry={() =>
              void refreshNavigation(
                routePlan?.next_stop?.kind === "dropoff" ? "client" : "restaurant"
              )
            }
          />
        ) : guidance ? (
          <GuidanceBanner update={guidance} top={insets.top + 58} speedKmh={speedKmh} />
        ) : null}
      </View>

      <MissionSheet>
        <MissionStepper
          step={1}
          title="Récupération"
          status={missionStatusLabel(mission.status)}
        />
        <AddressCard
          icon={Bag}
          kind="restaurant"
          name={restaurantName}
          address={address || "Adresse fournie à l’arrivée"}
          meta={meta}
          onOpenMaps={openMaps}
        />

        <View className="mb-3">
          <ContactActions
            orderId={navigation?.order_id ?? mission.order_ids?.[0]}
            tone="dark"
            peerLabel="le client"
            onOpenChat={() => router.push("/(courier)/chat")}
          />
        </View>

        {routePlan?.next_stop?.kind === "pickup" ? (
          <View className="mb-3 flex-row items-center gap-2">
            <ClipboardList size={16} color={colors.cloudFaint} />
            <Text className="flex-1 text-caption font-semibold text-cloud-muted">
              {`Arrêt ${routePlan.next_stop.sequence} · récupération`}
            </Text>
          </View>
        ) : null}

        {!arrived ? (
          <>
            <Button
              label="Je suis arrivé au restaurant"
              variant="primary"
              className="mb-3"
              loading={actionBusy}
              disabled={actionBusy}
              onPress={() => void atRestaurant()}
            />
          </>
        ) : isTest ? null : (
          <View className="mb-3">
            <Text className="mb-2 text-small font-semibold text-cloud-muted">
              Code donné par le restaurant
            </Text>
            <TextInput
              value={pickupCode}
              onChangeText={(value) =>
                setPickupCode(value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4))
              }
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={4}
              placeholder="----"
              placeholderTextColor={colors.cloudFaint}
              accessibilityLabel="Code de retrait à 4 caractères"
              className="h-[56px] rounded-control border border-night-border bg-night-bg text-center text-heading font-extrabold tracking-[8px] text-cloud"
            />
          </View>
        )}

        <SwipeToConfirm
          label="Glissez : commande récupérée"
          disabledLabel={
            arrived ? "Un instant…" : "Signalez d’abord votre arrivée"
          }
          trackColor={colors.brand}
          trackBorderColor={colors.brand}
          thumbColor="rgba(255,255,255,0.22)"
          textColor={colors.white}
          disabled={actionBusy || !arrived}
          resetKey={swipeKey}
          onConfirm={pickedUp}
        />
      </MissionSheet>
    </KeyboardAvoidingView>
  );
}
