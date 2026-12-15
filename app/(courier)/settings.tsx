import { router } from "expo-router";
import {
  Alert,
  Linking,
  Pressable,
  ScrollView,
  Switch,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Bike, ChevronRight, MapPin, Send } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { SectionLabel } from "@/components/ui/SectionLabel";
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
import { nightCardShadow } from "@/lib/shadows";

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

  const deleteAccount = () => {
    Alert.alert(
      "Supprimer mon compte",
      "Ton compte coursier et tes données personnelles seront supprimés. Les obligations légales (paiements, factures) peuvent imposer une conservation limitée. Cette action est définitive.",
      [
        { text: "Annuler", style: "cancel" },
        {
          text: "Supprimer",
          style: "destructive",
          onPress: async () => {
            try {
              const created = await createPrivacyRequest("erasure");
              Alert.alert(
                "Demande enregistrée",
                created.due_at
                  ? `Ta demande de suppression sera traitée avant le ${created.due_at}.`
                  : "Ta demande de suppression a été transmise."
              );
            } catch (err) {
              Alert.alert("Erreur", getErrorMessage(err));
            }
          },
        },
      ]
    );
  };

  const logout = () => {
    Alert.alert("Déconnexion", `Te déconnecter de ${APP_DISPLAY_NAME} ?`, [
      { text: "Annuler", style: "cancel" },
      {
        text: "Se déconnecter",
        style: "destructive",
        onPress: async () => {
          await authLogout();
          router.replace(authRoutes().login as never);
        },
      },
    ]);
  };

  return (
    <View className="flex-1 bg-night-bg">
      <ScreenHeader title="Réglages" tone="night" />
      <SafeAreaView className="flex-1" edges={["bottom"]}>
        <ScrollView
          className="flex-1"
          contentContainerStyle={{
            paddingHorizontal: 22,
            paddingBottom: 36,
            gap: 22,
          }}
          showsVerticalScrollIndicator={false}
        >
          <View>
            <SectionLabel tone="night">NOTIFICATIONS</SectionLabel>
            <View
              className="overflow-hidden rounded-[20px] border border-night-border bg-night-card"
              style={nightCardShadow}
            >
              <View className="flex-row items-center gap-3.5 border-b border-night-borderAlt px-4 py-4">
                <View className="h-10 w-10 items-center justify-center rounded-[12px] bg-night-wellBrand">
                  <Bike size={18} color="#EE5A24" />
                </View>
                <View className="min-w-0 flex-1">
                  <Text className="text-[16px] font-bold text-cloud">
                    Nouvelles courses
                  </Text>
                  <Text className="mt-0.5 text-[14px] font-medium text-cloud-muted">
                    Alertes pour les offres à proximité
                  </Text>
                </View>
                <Switch
                  value={offersEnabled}
                  onValueChange={(v) => void toggleOffers(v)}
                  trackColor={{ false: "#34291F", true: "#5C2A12" }}
                  thumbColor={offersEnabled ? "#EE5A24" : "#7C7160"}
                />
              </View>
              <View className="flex-row items-center gap-3.5 border-b border-night-borderAlt px-4 py-4">
                <View className="h-10 w-10 items-center justify-center rounded-[12px] bg-night-well">
                  <Send size={16} color="#F79256" />
                </View>
                <View className="min-w-0 flex-1">
                  <Text className="text-[16px] font-bold text-cloud">
                    Sons navigation
                  </Text>
                  <Text className="mt-0.5 text-[14px] font-medium text-cloud-muted">
                    Indications vocales pendant la course
                  </Text>
                </View>
                <Switch
                  value={navSound}
                  onValueChange={setNavSound}
                  trackColor={{ false: "#34291F", true: "#5C2A12" }}
                  thumbColor={navSound ? "#EE5A24" : "#7C7160"}
                />
              </View>
              <View className="flex-row items-center gap-3.5 border-b border-night-borderAlt px-4 py-4">
                <View className="min-w-0 flex-1">
                  <Text className="text-[16px] font-bold text-cloud">Langue</Text>
                  <Text className="mt-0.5 text-[14px] font-medium text-cloud-muted">
                    Voix système hors ligne
                  </Text>
                </View>
                <Pressable
                  onPress={() =>
                    setNavLanguage(navLanguage.startsWith("en") ? "fr-FR" : "en-US")
                  }
                  className="rounded-full bg-night-well px-3 py-1.5 active:opacity-80"
                >
                  <Text className="text-[14px] font-extrabold text-amber">
                    {navLanguage.startsWith("en") ? "EN" : "FR"}
                  </Text>
                </Pressable>
              </View>
              <Pressable
                onPress={() => {
                  if (!availableVoices.length) {
                    Alert.alert(
                      "Voix",
                      "Aucune voix système trouvée pour cette langue."
                    );
                    return;
                  }
                  const labels = availableVoices.map((v) => v.name);
                  Alert.alert("Voix de navigation", "Choisis une voix système", [
                    ...availableVoices.slice(0, 6).map((v) => ({
                      text: v.name,
                      onPress: () => {
                        setNavVoiceId(v.identifier);
                        previewVoice();
                      },
                    })),
                    { text: "Aperçu", onPress: previewVoice },
                    { text: "Annuler", style: "cancel" },
                  ]);
                  void labels;
                }}
                className="flex-row items-center justify-between px-4 py-4 active:bg-night-cardAlt"
              >
                <View className="min-w-0 flex-1 pr-3">
                  <Text className="text-[16px] font-bold text-cloud">
                    Voix
                  </Text>
                  <Text className="mt-0.5 text-[14px] font-medium text-cloud-muted">
                    {availableVoices.find((v) => v.identifier === navVoiceId)
                      ?.name || "Automatique (meilleure voix OS)"}
                  </Text>
                </View>
                <ChevronRight color="#7C7160" />
              </Pressable>
            </View>
          </View>

          <View>
            <SectionLabel tone="night">APPLICATION</SectionLabel>
            <View
              className="overflow-hidden rounded-[20px] border border-night-border bg-night-card"
              style={nightCardShadow}
            >
              <Pressable
                onPress={openMaps}
                className="flex-row items-center gap-3.5 px-4 py-4 active:bg-night-cardAlt"
              >
                <View className="h-10 w-10 items-center justify-center rounded-[12px] bg-night-well">
                  <MapPin size={18} color="#F79256" />
                </View>
                <View className="min-w-0 flex-1">
                  <Text className="text-[16px] font-bold text-cloud">
                    App de navigation
                  </Text>
                  <Text className="mt-0.5 text-[14px] font-medium text-cloud-muted">
                    Itinéraires vers resto et client
                  </Text>
                </View>
                <Text className="mr-1 text-[15px] font-semibold text-cloud-muted">
                  {navigation ? "Ouvrir" : "—"}
                </Text>
                <ChevronRight color="#7C7160" />
              </Pressable>
            </View>
          </View>

          <View>
            <SectionLabel tone="night">CONFIDENTIALITÉ</SectionLabel>
            <View
              className="overflow-hidden rounded-[20px] border border-night-border bg-night-card"
              style={nightCardShadow}
            >
              <Pressable
                onPress={() => void Linking.openURL(PRIVACY_POLICY_URL)}
                className="flex-row items-center justify-between border-b border-night-borderAlt px-4 py-4 active:bg-night-cardAlt"
              >
                <Text className="text-[16px] font-bold text-cloud">
                  Politique de confidentialité
                </Text>
                <ChevronRight color="#7C7160" />
              </Pressable>
              <Pressable
                onPress={deleteAccount}
                className="flex-row items-center justify-between px-4 py-4 active:bg-night-cardAlt"
              >
                <Text className="text-[16px] font-bold text-red-400">
                  Supprimer mon compte
                </Text>
                <ChevronRight color="#7C7160" />
              </Pressable>
            </View>
          </View>

          <Button label="Se déconnecter" onPress={logout} variant="nightOutline" />

          <Text className="text-center text-[14px] font-medium text-cloud-faint">
            {APP_VERSION_LABEL}
          </Text>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
