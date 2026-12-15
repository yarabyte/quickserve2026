import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Pressable, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CourierMap } from "@/components/CourierMap";
import { ClipboardList, Send, Shield } from "@/components/icons";
import { OverlayBack } from "@/components/ui/OverlayBack";
import { SwipeToConfirm } from "@/components/ui/SwipeToConfirm";
import { Button } from "@/components/ui/Button";
import { getErrorMessage } from "@/context/AuthContext";
import { useCourierPrefs } from "@/context/CourierPrefsContext";
import { useCourierSession } from "@/context/CourierSessionContext";
import { ApiError } from "@/lib/api/client";
import { useMissionBackGuard } from "@/lib/courier/useMissionBackGuard";
import { stopNavSpeech } from "@/lib/navSpeech";

export default function CourierPickup() {
  const insets = useSafeAreaInsets();
  const { speakNav } = useCourierPrefs();
  const {
    mission,
    incomingOffer,
    navigation,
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
  const { confirmLeaveMission } = useMissionBackGuard(!!mission);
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
            "L’état a changé. Rouvre la course."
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
    const localTest = mission?.id.startsWith("TEST-");
    try {
      if (arrived && !localTest && !proofSent) {
        const code = pickupCode.trim().toUpperCase();
        if (!/^[A-Z0-9]{4}$/.test(code)) {
          setSwipeKey((n) => n + 1);
          Alert.alert(
            "Code de retrait",
            "Saisis le code à 4 caractères affiché par le restaurant."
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
          "Signale d’abord ton arrivée au restaurant."
        );
        return;
      }
      if (err instanceof ApiError && err.problem.code === "pickup_code_required") {
        setProofSent(false);
        Alert.alert(
          "Code requis",
          "Valide le code affiché par le restaurant avant de partir."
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
          "Le code n’est pas accepté. Vérifie les 4 caractères affichés au restaurant."
        );
        return;
      }
      if (err instanceof ApiError && err.problem.code === "mission_modified") {
        Alert.alert("Course mise à jour", "L’état a changé. Rouvre la course.");
        return;
      }
      const msg = getErrorMessage(err);
      Alert.alert(
        "Erreur",
        /network|internet|timeout|Failed to fetch|Network request failed/i.test(
          msg
        )
          ? "Pas de connexion. Réessaie dès que le réseau revient."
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
                "Reste en sécurité. L’équipe opérationnelle est alertée."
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

  return (
    <View className="flex-1 bg-night-bg">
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
          tone="dark"
          trailKey={mission.id}
          insets={{ top: insets.top + 70, bottom: 80 }}
        />
        <OverlayBack tone="dark" onPress={confirmLeaveMission} />
        <View
          className="absolute right-5 flex-row items-center gap-2"
          style={{ top: insets.top + 6 }}
        >
          <Pressable
            onPress={sos}
            className="h-10 w-10 items-center justify-center rounded-full bg-red-500/90 active:opacity-80"
          >
            <Shield size={18} color="#fff" />
          </Pressable>
          <Pressable
            onPress={openMaps}
            className="flex-row items-center gap-1.5 rounded-full bg-night-cardAlt/90 px-3.5 py-2 active:opacity-80"
          >
            <Send size={16} color="#F79256" />
            <Text className="text-[16px] font-extrabold text-cloud">
              Itinéraire
            </Text>
          </Pressable>
        </View>
      </View>

      <View className="-mt-[26px] rounded-t-[28px] bg-night-cardAlt px-[22px] pb-9 pt-5">
        <View className="mb-3.5 self-start rounded-full bg-night-wellBrand px-[11px] py-[5px]">
          <Text className="text-[14px] font-extrabold tracking-wide text-amber">
            {arrived
              ? "AU RESTAURANT · RÉCUPÉRATION"
              : "ÉTAPE 1/2 · RÉCUPÉRATION"}
          </Text>
        </View>
        <View className="flex-row items-center gap-[13px]">
          <View className="h-[52px] w-[52px] items-center justify-center rounded-[14px] bg-brand">
            <Text className="text-[19px] font-extrabold text-white">
              {(restaurantName[0] || "R").toUpperCase()}
            </Text>
          </View>
          <View className="flex-1">
            <Text className="text-[18px] font-extrabold text-cloud">
              {restaurantName}
            </Text>
            <Text className="text-[15px] font-semibold text-cloud-muted">
              {address || "Adresse fournie à l’arrivée"}
            </Text>
          </View>
        </View>

        <View className="my-4 flex-row items-center gap-2.5 rounded-2xl bg-night-card px-[15px] py-3.5">
          <ClipboardList size={20} color="#A99C89" />
          <Text className="flex-1 text-[16px] font-semibold text-cloud-muted">
            {routePlan?.next_stop?.kind === "pickup"
              ? `Arrêt ${routePlan.next_stop.sequence} · récupération`
              : "Présente-toi au restaurant, puis glisse une fois la commande en main."}
          </Text>
        </View>

        {!arrived ? (
          <Button
            label="Je suis arrivé au restaurant"
            variant="nightOutline"
            className="mb-3"
            loading={actionBusy}
            disabled={actionBusy}
            onPress={() => void atRestaurant()}
          />
        ) : mission.id.startsWith("TEST-") ? null : (
          <TextInput
            value={pickupCode}
            onChangeText={(value) =>
              setPickupCode(value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4))
            }
            autoCapitalize="characters"
            maxLength={4}
            placeholder="Code restaurant"
            placeholderTextColor="#7C7160"
            className="mb-3 h-[54px] rounded-2xl border border-night-border bg-night-card text-center text-[22px] font-extrabold tracking-[8px] text-cloud"
          />
        )}

        <SwipeToConfirm
          label="Glisser — Commande récupérée"
          trackColor="#EE5A24"
          trackBorderColor="#EE5A24"
          thumbColor="rgba(255,255,255,0.22)"
          textColor="#fff"
          disabled={actionBusy}
          resetKey={swipeKey}
          onConfirm={pickedUp}
        />
      </View>
    </View>
  );
}
