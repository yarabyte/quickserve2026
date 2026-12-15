import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import {
  Alert,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CourierMap } from "@/components/CourierMap";
import { MapPinPointed, Send, Shield } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { OverlayBack } from "@/components/ui/OverlayBack";
import { SwipeToConfirm } from "@/components/ui/SwipeToConfirm";
import { getErrorMessage } from "@/context/AuthContext";
import { useCourierPrefs } from "@/context/CourierPrefsContext";
import { useCourierSession } from "@/context/CourierSessionContext";
import { ApiError } from "@/lib/api/client";
import { useMissionBackGuard } from "@/lib/courier/useMissionBackGuard";
import { stopNavSpeech } from "@/lib/navSpeech";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function sanitizeCode(value: string) {
  return value
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .split("")
    .filter((ch) => CODE_ALPHABET.includes(ch))
    .join("")
    .slice(0, 4);
}

export default function CourierDropoff() {
  const insets = useSafeAreaInsets();
  const { speakNav } = useCourierPrefs();
  const {
    mission,
    incomingOffer,
    navigation,
    coords,
    actionBusy,
    clientAbsentUntil,
    advanceMission,
    refreshNavigation,
    submitDeliveryCode,
    submitDeliveryPhoto,
    startClientAbsent,
    failClientAbsent,
    triggerSos,
    openMaps,
  } = useCourierSession();
  const { confirmLeaveMission } = useMissionBackGuard(!!mission);
  const [code, setCode] = useState("");
  const [swipeKey, setSwipeKey] = useState(0);
  const [absentLeft, setAbsentLeft] = useState(0);

  const address =
    incomingOffer?.dropoffAddress || navigation?.address || "Adresse client";

  useEffect(() => {
    if (!mission) {
      router.replace("/(courier)/home");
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
          "Approche-toi à moins de 250 m du point de dépose, puis réessaie."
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

  const confirmCode = async () => {
    const next = sanitizeCode(code);
    if (next.length !== 4) {
      Alert.alert("Code", "Saisis le code à 4 caractères donné par le client.");
      return;
    }
    try {
      await submitDeliveryCode(next);
      router.replace("/(courier)/earnings");
    } catch (err) {
      const codeName = err instanceof ApiError ? err.problem.code : "";
      Alert.alert(
        "Code refusé",
        codeName === "proof_code_invalid"
          ? "Le code doit faire 4 caractères."
          : codeName === "delivery_code_invalid" ||
              codeName === "delivery_code_required"
            ? "Ce code n’est pas accepté. Demande au client celui affiché dans son app."
            : getErrorMessage(err)
      );
    }
  };

  const confirmPhoto = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("Appareil photo", "Autorise l’appareil photo pour la preuve.");
      return;
    }
    const shot = await ImagePicker.launchCameraAsync({
      mediaTypes: ["images"],
      quality: 0.6,
    });
    if (shot.canceled || !shot.assets[0]) return;
    const asset = shot.assets[0];
    try {
      await submitDeliveryPhoto({
        fileUri: asset.uri,
        mimeType: asset.mimeType || "image/jpeg",
        fileName: asset.fileName || "preuve.jpg",
      });
      router.replace("/(courier)/earnings");
    } catch (err) {
      const codeName = err instanceof ApiError ? err.problem.code : "";
      Alert.alert(
        "Preuve non envoyée",
        codeName === "delivery_proof_photo_invalid"
          ? "Cette photo n’est pas rattachée à ton compte."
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
              "Reste en sécurité. L’équipe opérationnelle est alertée."
            );
          } catch (err) {
            Alert.alert("Erreur", getErrorMessage(err));
          }
        },
      },
    ]);
  };

  const clientAbsent = () => {
    if (mission?.status !== "at_client") {
      Alert.alert(
        "Pas encore",
        "Signale d’abord ton arrivée chez le client (moins de 250 m)."
      );
      return;
    }
    Alert.alert(
      "Client absent",
      "Un minuteur de 8 minutes démarre. Tu pourras ensuite déclarer l’échec.",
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
            ÉTAPE 2/2 · LIVRAISON
          </Text>
        </View>
        <View className="flex-row items-center gap-[13px]">
          <View className="h-[52px] w-[52px] items-center justify-center rounded-full bg-brand">
            <Text className="text-[19px] font-extrabold text-white">CL</Text>
          </View>
          <View className="flex-1">
            <Text className="text-[18px] font-extrabold text-cloud">Client</Text>
            <Text className="text-[15px] font-semibold text-cloud-muted">
              {address}
            </Text>
          </View>
        </View>

        <View className="my-4 flex-row items-start gap-2.5 rounded-2xl bg-night-card px-[15px] py-3.5">
          <MapPinPointed size={20} color="#F79256" />
          <Text className="flex-1 text-[16px] font-semibold leading-[1.4] text-cloud-muted">
            {atClient
              ? "Demande le code à 4 caractères au client, puis valide-le. Une photo seule ne clôture pas la course."
              : "Approche-toi à moins de 250 m, puis glisse pour signaler ton arrivée — le code est alors envoyé au client."}
          </Text>
        </View>

        {!atClient ? (
          <SwipeToConfirm
            label="Glisser — Arrivé chez le client"
            trackColor="#EE5A24"
            trackBorderColor="#EE5A24"
            thumbColor="rgba(255,255,255,0.22)"
            textColor="#fff"
            disabled={actionBusy}
            resetKey={swipeKey}
            onConfirm={arrived}
          />
        ) : (
          <View className="gap-3">
            <TextInput
              value={code}
              onChangeText={(v) => setCode(sanitizeCode(v))}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={4}
              placeholder="CODE"
              placeholderTextColor="#7C7160"
              className="h-[54px] rounded-2xl border border-night-border bg-night-card text-center text-[22px] font-extrabold tracking-[8px] text-cloud"
            />
            <Button
              label="Valider le code et terminer"
              variant="success"
              loading={actionBusy}
              disabled={actionBusy || code.length !== 4}
              onPress={() => void confirmCode()}
            />
            <Button
              label="Preuve photo à la place du code"
              variant="nightOutline"
              loading={actionBusy}
              disabled={actionBusy}
              onPress={() => void confirmPhoto()}
            />
          </View>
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
                absentLeft > 0
                  ? `Échec dans ${Math.ceil(absentLeft / 60)} min`
                  : "Déclarer l’échec"
              }
              variant="ghost"
              size="md"
              className="flex-1"
              disabled={actionBusy || absentLeft > 0}
              onPress={() => void failDelivery()}
            />
          ) : null}
        </View>
      </View>
    </View>
  );
}
