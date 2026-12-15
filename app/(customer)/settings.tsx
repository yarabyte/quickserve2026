import { router } from "expo-router";
import { useState } from "react";
import { Alert, Linking, Pressable, ScrollView, Switch, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ChevronRight } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { SectionLabel } from "@/components/ui/SectionLabel";
import { useAuth, getErrorMessage } from "@/context/AuthContext";
import { useBootstrap } from "@/context/BootstrapContext";
import { APP_VERSION_LABEL, PRIVACY_POLICY_URL } from "@/lib/appVariant";
import { authRoutes } from "@/lib/auth/appRoutes";
import {
  createPrivacyRequest,
  type PrivacyRequestKind,
} from "@/lib/api/privacy";
import type { NotificationChannel } from "@/lib/api/notificationPreferences";
import { formatDateFr } from "@/lib/format";

export default function Settings() {
  const { logout: authLogout, session } = useAuth();
  const { isNotifEnabled, setNotifPreference } = useBootstrap();
  const [channel, setChannel] = useState<NotificationChannel>("push");
  const [saving, setSaving] = useState<string | null>(null);

  const marketingOn = isNotifEnabled("marketing", channel);
  const operationalOn = isNotifEnabled("operational", channel);

  const togglePref = async (
    category: "marketing" | "operational",
    enabled: boolean
  ) => {
    if (!session) {
      Alert.alert(
        "Connexion requise",
        "Connectez-vous pour enregistrer vos préférences de notification."
      );
      return;
    }
    const key = `${channel}:${category}`;
    setSaving(key);
    try {
      await setNotifPreference({ category, enabled, channel });
    } catch (err) {
      Alert.alert("Erreur", getErrorMessage(err));
    } finally {
      setSaving(null);
    }
  };

  const sendPrivacy = async (kind: PrivacyRequestKind, confirmed = false) => {
    if (!session) {
      Alert.alert("Connexion requise", "Connectez-vous pour faire cette demande.");
      return;
    }
    if (kind === "erasure" && !confirmed) {
      Alert.alert(
        "Supprimer mon compte",
        "Votre compte et vos données personnelles seront supprimés. Cette action est définitive.",
        [
          { text: "Annuler", style: "cancel" },
          {
            text: "Supprimer",
            style: "destructive",
            onPress: () => void sendPrivacy(kind, true),
          },
        ]
      );
      return;
    }
    try {
      const created = await createPrivacyRequest(kind);
      Alert.alert(
        "Suppression demandée",
        formatDateFr(created.due_at)
          ? `Votre demande sera traitée avant le ${formatDateFr(created.due_at)}.`
          : "Votre demande a été transmise. Son suivi n’est pas disponible dans l’application."
      );
    } catch (err) {
      Alert.alert("Erreur", getErrorMessage(err));
    }
  };

  const logout = () => {
    Alert.alert("Déconnexion", "Voulez-vous vraiment vous déconnecter ?", [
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
    <View className="flex-1 bg-cream-bg">
      <ScreenHeader title="Réglages" />

      <SafeAreaView className="flex-1" edges={["bottom"]}>
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ padding: 22, paddingBottom: 32 }}
          showsVerticalScrollIndicator={false}
        >
          <SectionLabel>NOTIFICATIONS</SectionLabel>
          <Text className="mb-2 text-[14px] font-medium text-ink-muted">
            Les catégories non réglées restent activées. Les messages liés à
            vos commandes (commande, code de remise, paiement) ne se
            désactivent pas.
          </Text>
          <View className="mb-3 flex-row flex-wrap gap-2">
            {(
              [
                ["push", "Push"],
                ["sms", "SMS"],
                ["email", "E-mail"],
                ["call", "Appel"],
              ] as const
            ).map(([value, label]) => (
              <Pressable
                key={value}
                onPress={() => setChannel(value)}
                className={`rounded-full border px-3 py-1.5 ${
                  channel === value
                    ? "border-ink bg-ink"
                    : "border-cream-border bg-white"
                }`}
              >
                <Text
                  className={`text-[14px] font-bold ${
                    channel === value ? "text-white" : "text-ink"
                  }`}
                >
                  {label}
                </Text>
              </Pressable>
            ))}
          </View>
          <View className="mb-5 overflow-hidden rounded-[22px] border border-cream-border bg-white">
            <View className="flex-row items-center justify-between border-b border-cream-border px-4 py-3.5">
              <View className="mr-3 flex-1">
                <Text className="text-[16px] font-bold text-ink">Marketing</Text>
                <Text className="text-[14px] font-medium text-ink-muted">
                  Offres et nouveautés
                </Text>
              </View>
              <Switch
                value={marketingOn}
                disabled={saving === `${channel}:marketing`}
                onValueChange={(v) => void togglePref("marketing", v)}
                trackColor={{ false: "#EFE7DC", true: "#FCE9E1" }}
                thumbColor={marketingOn ? "#EE5A24" : "#B0A594"}
              />
            </View>
            <View className="flex-row items-center justify-between px-4 py-3.5">
              <View className="mr-3 flex-1">
                <Text className="text-[16px] font-bold text-ink">
                  Opérationnel
                </Text>
                <Text className="text-[14px] font-medium text-ink-muted">
                  Infos de service, hors suivi de commande
                </Text>
              </View>
              <Switch
                value={operationalOn}
                disabled={saving === `${channel}:operational`}
                onValueChange={(v) => void togglePref("operational", v)}
                trackColor={{ false: "#EFE7DC", true: "#FCE9E1" }}
                thumbColor={operationalOn ? "#EE5A24" : "#B0A594"}
              />
            </View>
          </View>

          <SectionLabel>CONFIDENTIALITÉ</SectionLabel>
          <View className="mb-5 overflow-hidden rounded-[22px] border border-cream-border bg-white">
            <Pressable
              onPress={() => void Linking.openURL(PRIVACY_POLICY_URL)}
              className="flex-row items-center justify-between border-b border-cream-border px-4 py-3.5 active:bg-cream-card"
            >
              <Text className="text-[16px] font-bold text-ink">
                Politique de confidentialité
              </Text>
              <ChevronRight />
            </Pressable>
            {(
              [
                ["access", "Accéder à mes données"],
                ["portability", "Exporter mes données"],
                ["rectification", "Rectifier mes données"],
                ["erasure", "Supprimer mon compte et mes données"],
              ] as const
            ).map(([kind, label], index, list) => (
              <Pressable
                key={kind}
                onPress={() => void sendPrivacy(kind)}
                className={`flex-row items-center justify-between px-4 py-3.5 active:bg-cream-card ${
                  index < list.length - 1 ? "border-b border-cream-border" : ""
                }`}
              >
                <Text className="text-[16px] font-bold text-ink">{label}</Text>
                <ChevronRight />
              </Pressable>
            ))}
          </View>

          <SectionLabel>APPLICATION</SectionLabel>
          <View className="mb-6 overflow-hidden rounded-[22px] border border-cream-border bg-white">
            <Pressable
              onPress={() =>
                Alert.alert(
                  "Langue",
                  "Le français est la seule langue disponible pour le moment."
                )
              }
              className="flex-row items-center justify-between border-b border-cream-border px-4 py-3.5 active:bg-cream-card"
            >
              <Text className="text-[16px] font-bold text-ink">Langue</Text>
              <View className="flex-row items-center gap-2">
                <Text className="text-[15px] font-semibold text-ink-muted">
                  Français
                </Text>
                <ChevronRight />
              </View>
            </Pressable>
            <Pressable
              onPress={() => router.push("/(customer)/change-password")}
              className="flex-row items-center justify-between px-4 py-3.5 active:bg-cream-card"
            >
              <Text className="text-[16px] font-bold text-ink">Mot de passe</Text>
              <ChevronRight />
            </Pressable>
          </View>

          <Button label="Se déconnecter" variant="outline" onPress={logout} />
          <Text className="mt-5 text-center text-[14px] font-medium text-ink-faint">
            {APP_VERSION_LABEL}
          </Text>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
