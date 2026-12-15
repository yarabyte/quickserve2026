import { router } from "expo-router";
import { useEffect, useRef } from "react";
import { Alert, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Clock } from "@/components/icons";
import { Text } from "@/components/ui/Text";
import { colors } from "@/lib/design/tokens";
import { Button } from "@/components/ui/Button";
import { CountdownRing } from "@/components/ui/CountdownRing";
import { getErrorMessage } from "@/context/AuthContext";
import { useCourierPrefs } from "@/context/CourierPrefsContext";
import {
  DEFAULT_OFFER_SECONDS,
  useCourierSession,
} from "@/context/CourierSessionContext";
import { ApiError, secondsUntil } from "@/lib/api/client";
import { resolveCourierRoute } from "@/lib/courier/resolveCourierRoute";
import { formatDistanceM, formatPrice } from "@/lib/format";
import { stopNavSpeech } from "@/lib/navSpeech";

export default function CourierOffer() {
  const insets = useSafeAreaInsets();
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
    // An active mission always wins over the offer screen: send the courier to
    // that mission instead of leaving an empty transparent modal on top. While
    // our own accept is in flight, the session context does the navigation.
    if (mission) {
      if (!acceptingRef.current) router.replace(resolveCourierRoute(mission));
      return;
    }
    if (!incomingOffer) {
      if (acceptingRef.current) return;
      router.replace("/(courier)/home");
      return;
    }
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
    // The countdown may end while the courier's accept is in flight: the
    // accept decides, and the session context navigates.
    if (acceptingRef.current || actionBusy) return;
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
            "Réessayez",
            err.problem.userMessage ||
              "Impossible d’enregistrer votre décision. Réessayez."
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
          ? "Pas de connexion. Vérifiez votre réseau puis réessayez d’accepter."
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

  const hasTip = (incomingOffer.tip ?? 0) > 0;
  const metaParts = [
    incomingOffer.etaMinutes != null ? `≈ ${incomingOffer.etaMinutes} min` : "",
    totalDistance != null ? formatDistanceM(totalDistance) : "",
    incomingOffer.paymentMethod === "cash" ? "Paiement en espèces" : "",
  ].filter(Boolean);
  const summary = [
    incomingOffer.pickupName || "Restaurant",
    incomingOffer.pickupDistanceM != null
      ? `récupération à ${formatDistanceM(incomingOffer.pickupDistanceM)}`
      : "",
    incomingOffer.dropoffAddress ? `livraison ${incomingOffer.dropoffAddress}` : "",
    incomingOffer.dropoffDistanceM != null
      ? `à ${formatDistanceM(incomingOffer.dropoffDistanceM)}`
      : "",
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <View className="flex-1 bg-night-bg">
      <ScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: "flex-end",
          paddingTop: insets.top + 8,
          paddingBottom: Math.max(insets.bottom, 12) + 12,
        }}
        className="px-screen"
      >
        <View className="mb-3 flex-row items-center justify-between">
          <View className="self-start rounded-full bg-night-wellBrand px-3 py-1.5">
            <Text className="text-small font-extrabold text-amber">Nouvelle course</Text>
          </View>
          <CountdownRing seconds={seconds} onComplete={() => void decline()} />
        </View>
        <Text
          accessibilityLabel={
            incomingOffer.fare != null
              ? `Gain : ${formatPrice(incomingOffer.fare)}`
              : "Gain non précisé"
          }
          className="text-displayLg font-extrabold text-cloud"
        >
          {incomingOffer.fare != null ? formatPrice(incomingOffer.fare) : "—"}
        </Text>
        {hasTip ? (
          <Text className="mt-0.5 text-small font-semibold text-success">
            {`dont ${formatPrice(incomingOffer.tip ?? 0)} de pourboire`}
          </Text>
        ) : null}
        <Text className="mb-4 mt-1 text-small font-medium text-cloud-muted">
          Répondez avant la fin du compte à rebours.
        </Text>

        <View
          accessible
          accessibilityLabel={summary}
          className="mb-4 rounded-card border border-night-border bg-night-card p-4"
        >
          <View className="flex-row items-stretch gap-3.5">
            <View className="items-center py-1.5">
              <View className="h-3 w-3 rounded-full bg-brand" />
              <View className="my-1 w-0.5 flex-1 bg-night-border" />
              <View className="h-3 w-3 rounded-[3px] bg-cloud" />
            </View>
            <View className="min-w-0 flex-1">
              <Text className="text-caption font-bold text-cloud-faint">Récupération</Text>
              <Text numberOfLines={1} className="text-bodyLg font-extrabold text-cloud">
                {incomingOffer.pickupName || "Restaurant"}
              </Text>
              {incomingOffer.pickupAddress ? (
                <Text numberOfLines={2} className="text-small font-medium text-cloud-muted">
                  {incomingOffer.pickupAddress}
                </Text>
              ) : null}
              {incomingOffer.pickupDistanceM != null ? (
                <Text className="mt-0.5 text-small font-extrabold text-amber">
                  {`À ${formatDistanceM(incomingOffer.pickupDistanceM)} de vous`}
                </Text>
              ) : null}

              <Text className="mt-4 text-caption font-bold text-cloud-faint">Livraison</Text>
              <Text numberOfLines={2} className="text-bodyLg font-extrabold text-cloud">
                {incomingOffer.dropoffAddress || "Adresse du client"}
              </Text>
              {incomingOffer.dropoffDistanceM != null ? (
                <Text className="mt-0.5 text-small font-extrabold text-amber">
                  {`À ${formatDistanceM(incomingOffer.dropoffDistanceM)} du restaurant`}
                </Text>
              ) : null}
            </View>
          </View>
          {metaParts.length ? (
            <View className="mt-4 flex-row items-center gap-2 border-t border-night-border pt-3">
              <Clock size={16} color={colors.cloudMuted} />
              <Text className="min-w-0 flex-1 text-small font-bold text-cloud-muted">
                {metaParts.join(" · ")}
              </Text>
            </View>
          ) : null}
        </View>

        <Button
          label="Accepter la course"
          onPress={() => void accept()}
          variant="primary"
          loading={actionBusy}
          disabled={actionBusy}
        />
        <Button
          label="Refuser"
          onPress={() => void decline()}
          variant="night"
          size="md"
          className="mt-2.5"
          disabled={actionBusy}
        />
      </ScrollView>
    </View>
  );
}
