import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { useEffect, useRef } from "react";
import { Alert, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Clock } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { CountdownRing } from "@/components/ui/CountdownRing";
import { getErrorMessage } from "@/context/AuthContext";
import { useCourierPrefs } from "@/context/CourierPrefsContext";
import {
  DEFAULT_OFFER_SECONDS,
  useCourierSession,
} from "@/context/CourierSessionContext";
import { ApiError, secondsUntil } from "@/lib/api/client";
import { formatDistanceM, formatPrice } from "@/lib/format";
import { stopNavSpeech } from "@/lib/navSpeech";

export default function CourierOffer() {
  const { speakNav } = useCourierPrefs();
  const {
    incomingOffer,
    mission,
    acceptOffer,
    refuseOffer,
    dismissOffer,
    actionBusy,
  } = useCourierSession();
  const acceptingRef = useRef(false);
  const spokenOfferId = useRef<string | null>(null);

  useEffect(() => {
    // After accept, context navigates to pickup while clearing/keeping offer —
    // never bounce back to home mid-accept.
    if (!incomingOffer) {
      if (acceptingRef.current || mission) return;
      router.replace("/(courier)/home");
      return;
    }
    if (mission) return;
    if (spokenOfferId.current === incomingOffer.id) return;
    spokenOfferId.current = incomingOffer.id;
    const fare =
      incomingOffer.fare != null ? formatPrice(incomingOffer.fare) : "";
    speakNav(
      `Nouvelle commande. ${incomingOffer.pickupName || "Course disponible"}. ${fare}.`
    );
    return () => {
      stopNavSpeech();
    };
  }, [incomingOffer, mission, speakNav]);

  if (!incomingOffer || mission) return null;

  const seconds = incomingOffer.expiresAt
    ? Math.max(secondsUntil(incomingOffer.expiresAt), 1)
    : DEFAULT_OFFER_SECONDS;

  const decline = async () => {
    stopNavSpeech();
    await refuseOffer();
    if (router.canGoBack()) router.back();
    else router.replace("/(courier)/home");
  };

  const accept = async () => {
    if (actionBusy || acceptingRef.current) return;
    acceptingRef.current = true;
    try {
      stopNavSpeech();
      await acceptOffer();
    } catch (err) {
      acceptingRef.current = false;
      if (err instanceof ApiError) {
        if (err.problem.code === "offer_taken") {
          dismissOffer();
          Alert.alert(
            "Course prise",
            err.problem.userMessage || "Cette course vient d’être prise."
          );
          router.replace("/(courier)/home");
          return;
        }
        if (err.problem.code === "offer_expired") {
          dismissOffer();
          Alert.alert(
            "Offre expirée",
            err.problem.userMessage || "Cette course n’est plus disponible."
          );
          router.replace("/(courier)/home");
          return;
        }
        if (err.problem.code === "courier_resting") {
          dismissOffer();
          Alert.alert(
            "Vous êtes en pause",
            err.problem.userMessage ||
              "Cette course sera proposée à un autre livreur, pas d’inquiétude."
          );
          router.replace("/(courier)/home");
          return;
        }
        if (err.problem.code === "invalid_decision") {
          Alert.alert(
            "Réessaie",
            err.problem.userMessage ||
              "Impossible d’enregistrer ta décision. Réessaie."
          );
          return;
        }
      }
      const msg = getErrorMessage(err);
      Alert.alert(
        "Erreur",
        /network|internet|timeout|Failed to fetch|Network request failed/i.test(
          msg
        )
          ? "Pas de connexion. Vérifie ton réseau puis réessaie d’accepter."
          : msg
      );
    }
  };

  const totalDistance =
    incomingOffer.totalDistanceM ??
    (incomingOffer.pickupDistanceM != null &&
    incomingOffer.dropoffDistanceM != null
      ? incomingOffer.pickupDistanceM + incomingOffer.dropoffDistanceM
      : undefined);

  return (
    <View className="flex-1 bg-night-bg">
      <LinearGradient
        colors={["#1E1712", "#17120E", "#0E0C0B"]}
        style={{ position: "absolute", inset: 0 }}
      />

      <SafeAreaView className="flex-1 justify-end" edges={["bottom"]}>
        <View
          className="mx-3 mb-3 rounded-[28px] border border-night-border bg-night-cardAlt p-[22px]"
          style={{
            shadowColor: "#000",
            shadowOpacity: 0.45,
            shadowRadius: 30,
            shadowOffset: { width: 0, height: -16 },
          }}
        >
          <View className="mb-[18px] flex-row items-center justify-between">
            <View className="min-w-0 flex-1 pr-3">
              <Text className="text-[15px] font-extrabold tracking-wide text-amber">
                NOUVELLE COMMANDE
              </Text>
              <Text className="mt-1 text-[34px] font-extrabold tracking-tight text-cloud">
                {incomingOffer.fare != null
                  ? formatPrice(incomingOffer.fare)
                  : "—"}
              </Text>
              <Text className="mt-0.5 text-[15px] font-semibold text-cloud-muted">
                Réponds avant expiration de la vague
              </Text>
            </View>
            <CountdownRing seconds={seconds} onComplete={() => void decline()} />
          </View>

          <View className="mb-[18px] rounded-2xl bg-night-card p-4">
            <View className="flex-row items-start gap-3">
              <View className="items-center pt-[3px]">
                <View className="h-[11px] w-[11px] rounded-full bg-brand" />
                <View className="my-0.5 h-[26px] w-0.5 bg-night-border" />
                <View className="h-[11px] w-[11px] rounded-[3px] bg-cloud" />
              </View>
              <View className="flex-1">
                <Text className="text-[16px] font-extrabold text-cloud">
                  {incomingOffer.pickupName || "Restaurant"}
                </Text>
                <Text className="mb-3.5 text-[15px] font-semibold text-cloud-muted">
                  Récupération
                  {incomingOffer.pickupDistanceM != null
                    ? ` · ${formatDistanceM(incomingOffer.pickupDistanceM)}`
                    : ""}
                  {incomingOffer.pickupAddress
                    ? ` · ${incomingOffer.pickupAddress}`
                    : ""}
                </Text>
                <Text className="text-[16px] font-extrabold text-cloud">
                  {incomingOffer.dropoffAddress || "Adresse client"}
                </Text>
                <Text className="text-[15px] font-semibold text-cloud-muted">
                  Livraison
                  {incomingOffer.dropoffDistanceM != null
                    ? ` · ${formatDistanceM(incomingOffer.dropoffDistanceM)}`
                    : ""}
                </Text>
              </View>
            </View>
            {incomingOffer.etaMinutes != null || totalDistance != null ? (
              <View className="mt-3.5 flex-row items-center gap-2 border-t border-night-border pt-3">
                <Clock size={16} color="#A99C89" />
                <Text className="text-[15px] font-bold text-cloud-muted">
                  {incomingOffer.etaMinutes != null
                    ? `≈ ${incomingOffer.etaMinutes} min`
                    : ""}
                  {incomingOffer.etaMinutes != null && totalDistance != null
                    ? " · "
                    : ""}
                  {totalDistance != null ? formatDistanceM(totalDistance) : ""}
                </Text>
              </View>
            ) : null}
          </View>

          <Button
            label="Accepter"
            onPress={() => void accept()}
            variant="success"
            loading={actionBusy}
            disabled={actionBusy}
          />
          <Button
            label="Refuser"
            onPress={() => void decline()}
            variant="ghost"
            size="md"
            className="mt-2"
            disabled={actionBusy}
          />
        </View>
      </SafeAreaView>
    </View>
  );
}
