import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CourierMap } from "@/components/CourierMap";
import { GuidanceBanner } from "@/components/map/GuidanceBanner";
import { NavigationErrorBanner } from "@/components/map/NavigationErrorBanner";
import { ContactActions } from "@/components/chat/ContactActions";
import { AddressCard } from "@/components/courier/AddressCard";
import {
  HandoverPanel,
  type HandoverSubmit,
} from "@/components/courier/HandoverPanel";
import { MissionSheet, MissionStepper } from "@/components/courier/MissionSheet";
import { MissionSosButton } from "@/components/courier/MissionSosButton";
import { NoticeCard } from "@/components/courier/NoticeCard";
import { MapPinPointed } from "@/components/icons";
import { Text } from "@/components/ui/Text";
import { Button } from "@/components/ui/Button";
import { SwipeToConfirm } from "@/components/ui/SwipeToConfirm";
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
import { stopNavSpeech } from "@/lib/navSpeech";

export default function CourierDropoff() {
  const insets = useSafeAreaInsets();
  const { speakNav } = useCourierPrefs();
  const {
    mission,
    incomingOffer,
    navigation,
    navigationError,
    liveFix,
    coords,
    actionBusy,
    clientAbsentUntil,
    advanceMission,
    refreshNavigation,
    submitDeliveryCode,
    deliveryProofSent,
    finishDelivery,
    startClientAbsent,
    failClientAbsent,
    triggerSos,
    openMaps,
  } = useCourierSession();
  useMissionBackGuard(!!mission);
  const guidanceTarget = navigation?.target ?? "client";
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
  const [handoverError, setHandoverError] = useState<string | null>(null);
  const [swipeKey, setSwipeKey] = useState(0);
  const [absentLeft, setAbsentLeft] = useState(0);
  // True while this screen completes the delivery itself. The mission becomes
  // null at that moment: the "no mission, go home" effect must not race the
  // explicit redirect to the earnings screen.
  const finishingRef = useRef(false);

  const address =
    incomingOffer?.dropoffAddress || navigation?.address || "Adresse client";

  useEffect(() => {
    if (!mission) {
      if (!finishingRef.current) router.replace("/(courier)/home");
      return;
    }
    void refreshNavigation("client");
    speakNav(`Livraison. ${address}.`);
    return () => {
      stopNavSpeech();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mission?.id]);

  useEffect(() => {
    if (!clientAbsentUntil) {
      setAbsentLeft(0);
      return;
    }
    const tick = () =>
      setAbsentLeft(Math.max(0, Math.ceil((clientAbsentUntil - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 500);
    return () => clearInterval(t);
  }, [clientAbsentUntil]);

  const arrived = async () => {
    try {
      let status = mission?.status;
      if (status === "delivering") {
        const next = await advanceMission("near_client");
        status = next.status;
      }
      if (status !== "at_client") {
        await advanceMission("at_client");
      }
    } catch (err) {
      setSwipeKey((n) => n + 1);
      if (
        err instanceof ApiError &&
        err.problem.code === "courier_not_near_client"
      ) {
        Alert.alert(
          "Trop loin",
          "Approchez-vous à moins de 250 m du point de dépose, puis réessayez."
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

  // Une seule validation : le serveur vérifie le code, puis la course se
  // clôt avec le montant reçu. Si le code est déjà accepté (coupure réseau
  // entre les deux), on ne le renvoie pas : il ne sert qu'une fois.
  const confirmHandover = async ({ code, cashReceived }: HandoverSubmit) => {
    if (finishingRef.current) return;
    finishingRef.current = true;
    setHandoverError(null);
    try {
      if (codeAccepted) {
        await finishDelivery(cashReceived);
      } else {
        await submitDeliveryCode(code ?? "", cashReceived);
      }
      router.replace("/(courier)/earnings");
    } catch (err) {
      finishingRef.current = false;
      const name = err instanceof ApiError ? err.problem.code : "";
      if (
        name === "delivery_code_invalid" ||
        name === "delivery_code_locked" ||
        name === "delivery_code_required"
      ) {
        // Les essais restants changent : relire l'état de la remise.
        void refreshNavigation("client");
      }
      setHandoverError(
        name === "proof_code_invalid"
          ? "Le code doit faire 4 caractères."
          : name === "delivery_code_required"
            ? "Ce code n’est pas accepté. Demandez au client celui affiché dans son application."
            : name === "cash_insufficient" ||
                name === "delivery_code_invalid" ||
                name === "delivery_code_locked"
              ? err instanceof ApiError
                ? err.problem.userMessage
                : getErrorMessage(err)
              : getErrorMessage(err)
      );
    }
  };

  const sos = () => {
    Alert.alert("Alerte SOS", "Prévenir l’équipe opérationnelle maintenant ?", [
      { text: "Annuler", style: "cancel" },
      {
        text: "Envoyer SOS",
        style: "destructive",
        onPress: async () => {
          try {
            await triggerSos("incident", "Alerte envoyée depuis la livraison");
            Alert.alert(
              "Alerte envoyée",
              "Restez en sécurité. L’équipe opérationnelle est alertée."
            );
          } catch (err) {
            Alert.alert("Erreur", getErrorMessage(err));
          }
        },
      },
    ]);
  };

  const clientAbsent = () => {
    // near_client is enough: the session records the arrival before the timer.
    if (mission?.status !== "at_client" && mission?.status !== "near_client") {
      Alert.alert(
        "Pas encore",
        "Signalez d’abord votre arrivée chez le client (moins de 250 m)."
      );
      return;
    }
    Alert.alert(
      "Client absent",
      "Un minuteur de 8 minutes démarre. Vous pourrez ensuite déclarer l’échec.",
      [
        { text: "Annuler", style: "cancel" },
        {
          text: "Démarrer",
          onPress: async () => {
            try {
              await startClientAbsent();
            } catch (err) {
              Alert.alert("Erreur", getErrorMessage(err));
            }
          },
        },
      ]
    );
  };

  const failDelivery = async () => {
    try {
      await failClientAbsent();
      router.replace("/(courier)/home");
    } catch (err) {
      Alert.alert("Erreur", getErrorMessage(err));
    }
  };

  if (!mission) return null;

  const atClient =
    mission.status === "at_client" || mission.status === "near_client";
  const codeAccepted =
    deliveryProofSent || navigation?.handover?.verified === true;
  const meta =
    guidance && !guidance.arrived
      ? `${formatDistance(guidance.remainingMeters)} · ${formatDuration(guidance.etaSeconds)}`
      : "";
  const absentRunning = !!clientAbsentUntil && absentLeft > 0;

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
            onRetry={() => void refreshNavigation("client")}
          />
        ) : guidance ? (
          <GuidanceBanner update={guidance} top={insets.top + 58} speedKmh={speedKmh} />
        ) : null}
      </View>

      <MissionSheet>
        <MissionStepper
          step={2}
          title="Livraison"
          status={missionStatusLabel(mission.status)}
        />
        <AddressCard
          icon={MapPinPointed}
          kind="client"
          name="Client"
          address={address}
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

        {!atClient ? (
          <>
            {navigation?.notes ? (
              <View className="mb-3">
                <NoticeCard
                  tone="neutral"
                  title="Consignes du client"
                  body={navigation.notes}
                />
              </View>
            ) : null}
            <Text className="mb-3 text-caption font-medium text-cloud-faint">
              Approchez-vous à moins de 250 m, puis glissez pour signaler votre arrivée. Le code est alors envoyé au client.
            </Text>
            <SwipeToConfirm
              label="Glissez : arrivé chez le client"
              disabledLabel="Un instant…"
              trackColor={colors.brand}
              trackBorderColor={colors.brand}
              thumbColor="rgba(255,255,255,0.22)"
              textColor={colors.white}
              disabled={actionBusy}
              resetKey={swipeKey}
              onConfirm={arrived}
            />
          </>
        ) : (
          <HandoverPanel
            orderId={navigation?.order_id ?? mission.order_ids?.[0]}
            notes={navigation?.notes}
            payment={navigation?.payment}
            handover={navigation?.handover}
            codeAccepted={codeAccepted}
            busy={actionBusy}
            error={handoverError}
            onSubmit={(input) => void confirmHandover(input)}
            onRefresh={() => void refreshNavigation("client")}
          />
        )}

        <View className="mt-3 flex-row gap-2.5">
          <Button
            label="Client absent"
            variant="nightOutline"
            size="md"
            className="flex-1"
            disabled={actionBusy}
            onPress={clientAbsent}
          />
          {clientAbsentUntil ? (
            <Button
              label={
                absentRunning
                  ? `Échec dans ${Math.ceil(absentLeft / 60)} min`
                  : "Déclarer l’échec"
              }
              variant="ghost"
              size="md"
              className="flex-1"
              disabled={actionBusy || absentRunning}
              onPress={() => void failDelivery()}
            />
          ) : null}
        </View>
      </MissionSheet>
    </KeyboardAvoidingView>
  );
}
