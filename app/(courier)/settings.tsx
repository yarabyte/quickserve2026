import { router } from "expo-router";
import { Alert, Linking, Pressable, View } from "react-native";
import { BackHeader } from "@/components/courier/BackHeader";
import { CourierScreen } from "@/components/courier/CourierScreen";
import { ListGroup, ListRow } from "@/components/courier/ListRow";
import { SectionHeader } from "@/components/courier/SectionHeader";
import { SwitchRow } from "@/components/courier/SwitchRow";
import { Bike, FileText, Lock, MapPin, Send } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useAuth, getErrorMessage } from "@/context/AuthContext";
import { useBootstrap } from "@/context/BootstrapContext";
import { useCourierPrefs } from "@/context/CourierPrefsContext";
import { useCourierSession } from "@/context/CourierSessionContext";
import { createPrivacyRequest } from "@/lib/api/privacy";
import {
  APP_DISPLAY_NAME,
  APP_VERSION_LABEL,
  PRIVACY_POLICY_URL,
} from "@/lib/appVariant";
import { authRoutes } from "@/lib/auth/appRoutes";
import { colors } from "@/lib/design/tokens";
import { confirmAction } from "@/lib/ui/confirm";
import { formatDateFr } from "@/lib/format";

export default function CourierSettings() {
  const { logout: authLogout } = useAuth();
  const { isNotifEnabled, setNotifPreference } = useBootstrap();
  const {
    navSound,
    setNavSound,
    navLanguage,
    setNavLanguage,
    navVoiceId,
    setNavVoiceId,
    availableVoices,
    previewVoice,
  } = useCourierPrefs();
  const { openMaps, navigation } = useCourierSession();
  const offersEnabled = isNotifEnabled("operational", "push");
  const toggleOffers = async (enabled: boolean) => {
    try {
      await setNotifPreference({
        category: "operational",
        enabled,
        channel: "push",
      });
    } catch (err) {
      Alert.alert("Erreur", getErrorMessage(err));
    }
  };

  const deleteAccount = async () => {
    const ok = await confirmAction({
      title: "Supprimer mon compte",
      message:
        "Votre compte coursier et vos données personnelles seront supprimés. Les obligations légales (paiements, factures) peuvent imposer une conservation limitée. Cette action est définitive.",
      confirmLabel: "Supprimer",
      destructive: true,
    });
    if (!ok) return;
    try {
      const created = await createPrivacyRequest("erasure");
      Alert.alert(
        "Suppression demandée",
        formatDateFr(created.due_at)
          ? `Votre demande de suppression sera traitée avant le ${formatDateFr(created.due_at)}.`
          : "Votre demande de suppression a été transmise."
      );
    } catch (err) {
      Alert.alert("Erreur", getErrorMessage(err));
    }
  };

  const logout = async () => {
    const ok = await confirmAction({
      title: "Déconnexion",
      message: `Voulez-vous vous déconnecter de ${APP_DISPLAY_NAME} ?`,
      confirmLabel: "Me déconnecter",
      destructive: true,
    });
    if (!ok) return;
    await authLogout();
    router.replace(authRoutes().login as never);
  };

  const pickVoice = () => {
    if (!availableVoices.length) {
      Alert.alert("Voix", "Aucune voix système trouvée pour cette langue.");
      return;
    }
    Alert.alert("Voix de navigation", "Choisissez une voix système", [
      ...availableVoices.slice(0, 6).map((v) => ({
        text: v.name,
        onPress: () => {
          setNavVoiceId(v.identifier);
          previewVoice();
        },
      })),
      { text: "Écouter un aperçu", onPress: previewVoice },
      { text: "Annuler", style: "cancel" as const },
    ]);
  };

  const isEnglish = navLanguage.startsWith("en");
  const voiceName =
    availableVoices.find((v) => v.identifier === navVoiceId)?.name ||
    "Automatique (meilleure voix du téléphone)";

  return (
    <CourierScreen header={<BackHeader title="Réglages" />} gap={12}>
      <SectionHeader title="Notifications" variant="label" />
      <ListGroup>
        <SwitchRow
          icon={Bike}
          title="Nouvelles courses"
          subtitle="Alertes pour les offres à proximité"
          value={offersEnabled}
          onValueChange={(v) => void toggleOffers(v)}
        />
      </ListGroup>

      <SectionHeader title="Navigation vocale" variant="label" />
      <ListGroup>
        <SwitchRow
          icon={Send}
          title="Indications vocales"
          subtitle="Pendant la course"
          value={navSound}
          onValueChange={setNavSound}
        />
        <ListRow
          variant="plain"
          title="Langue"
          subtitle="Voix du téléphone, sans connexion"
          right={
            <Pressable
              onPress={() => setNavLanguage(isEnglish ? "fr-FR" : "en-US")}
              accessibilityRole="button"
              accessibilityLabel={`Langue des indications : ${isEnglish ? "anglais" : "français"}. Appuyez pour changer.`}
              hitSlop={4}
              className="min-h-[44px] min-w-[96px] items-center justify-center rounded-full bg-night-well px-4 active:opacity-80"
            >
              <Text className="text-small font-extrabold text-amber">
                {isEnglish ? "English" : "Français"}
              </Text>
            </Pressable>
          }
        />
        <ListRow
          variant="plain"
          title="Voix"
          subtitle={voiceName}
          onPress={pickVoice}
        />
      </ListGroup>

      <SectionHeader title="Application" variant="label" />
      <ListGroup>
        <ListRow
          variant="plain"
          icon={MapPin}
          iconColor={colors.brand}
          title="Application de navigation"
          subtitle="Itinéraires vers le restaurant et le client"
          value={navigation ? "Ouvrir" : "Indisponible"}
          valueTone="muted"
          onPress={openMaps}
        />
      </ListGroup>

      <SectionHeader title="Confidentialité" variant="label" />
      <ListGroup>
        <ListRow
          variant="plain"
          icon={FileText}
          iconColor={colors.cloudMuted}
          title="Politique de confidentialité"
          onPress={() => void Linking.openURL(PRIVACY_POLICY_URL)}
        />
        <ListRow
          variant="plain"
          icon={Lock}
          iconColor={colors.cloudMuted}
          title="Supprimer mon compte"
          subtitle="Action définitive"
          onPress={() => void deleteAccount()}
        />
      </ListGroup>

      <View className="mt-4">
        <Button label="Me déconnecter" variant="nightOutline" onPress={() => void logout()} />
      </View>

      <Text className="mb-2 text-center text-caption font-medium text-cloud-faint">
        {APP_VERSION_LABEL}
      </Text>
    </CourierScreen>
  );
}
