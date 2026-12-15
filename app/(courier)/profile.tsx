import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Pressable, View } from "react-native";
import { KycBadge, kycState, kycWord } from "@/components/courier/KycBadge";
import { ListGroup, ListRow } from "@/components/courier/ListRow";
import { NoticeCard } from "@/components/courier/NoticeCard";
import { SectionHeader } from "@/components/courier/SectionHeader";
import { StatStrip } from "@/components/courier/StatStrip";
import { CourierScreen } from "@/components/courier/CourierScreen";
import {
  Bike,
  HelpCircle,
  MapPin,
  Pencil,
  Settings,
  Shield,
} from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { getErrorMessage, useAuth } from "@/context/AuthContext";
import { useBootstrap } from "@/context/BootstrapContext";
import { useCourierSession } from "@/context/CourierSessionContext";
import { useProfile } from "@/context/ProfileContext";
import { authRoutes } from "@/lib/auth/appRoutes";
import { colors } from "@/lib/design/tokens";
import { formatAmount } from "@/lib/format";
import { confirmAction } from "@/lib/ui/confirm";

const VEHICLE_LABELS: Record<string, string> = {
  moto: "Moto",
  motorcycle: "Moto",
  scooter: "Scooter",
  bike: "Vélo",
  bicycle: "Vélo",
  velo: "Vélo",
  car: "Voiture",
  voiture: "Voiture",
  tricycle: "Tricycle",
};

function vehicleLabel(vehicle: string | null) {
  const raw = vehicle?.trim();
  if (!raw) return null;
  return VEHICLE_LABELS[raw.toLowerCase()] ?? raw.charAt(0).toUpperCase() + raw.slice(1);
}

export default function CourierProfile() {
  const { profile, updateProfile } = useProfile();
  const { logout: authLogout } = useAuth();
  const { zone } = useBootstrap();
  const { kycStatus, vehicle, cash, reputation, refreshAll } = useCourierSession();
  const [photoBusy, setPhotoBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void refreshAll();
    }, [refreshAll])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshAll();
    } finally {
      setRefreshing(false);
    }
  };

  const zoneLabel = zone?.name || zone?.city || "Zone à détecter";
  const contact = profile.email || profile.phone || "Identifiant non renseigné";
  const vehicleText = vehicleLabel(vehicle);
  const kyc = kycState(kycStatus);

  const pickPhoto = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        "Autorisation requise",
        "Autorisez l’accès à vos photos pour changer votre photo de profil."
      );
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
    if (result.canceled || !result.assets[0]?.uri) return;
    setPhotoBusy(true);
    try {
      await updateProfile({ avatar: result.assets[0].uri });
    } catch (err) {
      Alert.alert("Erreur", getErrorMessage(err));
    } finally {
      setPhotoBusy(false);
    }
  };

  const logout = async () => {
    const ok = await confirmAction({
      title: "Déconnexion",
      message: "Voulez-vous vous déconnecter ?",
      confirmLabel: "Me déconnecter",
      destructive: true,
    });
    if (!ok) return;
    await authLogout();
    router.replace(authRoutes().login as never);
  };

  const openZone = () =>
    Alert.alert(
      "Zone d’activité",
      zone
        ? `${zoneLabel}${zone.covered ? "" : " : pas encore desservie."}`
        : "Rapprochez-vous d’une zone Quick Serve pour la détecter."
    );

  const openHelp = () =>
    Alert.alert(
      "Aide livreur",
      "L’assistance complète arrive bientôt. En cas de blocage, contactez le support Quick Serve."
    );

  const stats = [
    {
      label: "Note sur 5",
      value: reputation ? reputation.score.toFixed(1).replace(".", ",") : "—",
      tone: "brand" as const,
    },
    {
      label: "Courses",
      value: reputation ? String(reputation.performance?.completedMissions ?? 0) : "—",
    },
    {
      // Currency in the label, as on the home screen, so the figure fits at 320 pt.
      label: "Espèces XAF",
      value: cash ? formatAmount(cash.cash_balance) : "—",
      weight: 1.4,
    },
  ];

  return (
    <CourierScreen
      title="Profil"
      tabBar
      refreshing={refreshing}
      onRefresh={() => void onRefresh()}
      right={
        <Pressable
          onPress={() => router.push("/(courier)/settings")}
          accessibilityRole="button"
          accessibilityLabel="Réglages"
          className="h-11 w-11 items-center justify-center rounded-full border border-night-border bg-night-card active:opacity-70"
        >
          <Settings size={20} color={colors.cloudMuted} />
        </Pressable>
      }
      gap={16}
    >
      <View className="items-center rounded-card border border-night-border bg-night-card px-4 pb-5 pt-6">
        <Pressable
          onPress={() => void pickPhoto()}
          disabled={photoBusy}
          accessibilityRole="button"
          accessibilityLabel="Changer la photo de profil"
          accessibilityState={{ disabled: photoBusy, busy: photoBusy }}
          hitSlop={8}
          className="relative active:opacity-80"
        >
          <View className="h-24 w-24 overflow-hidden rounded-full border-2 border-brand">
            {profile.avatar ? (
              <Image
                source={{ uri: profile.avatar }}
                style={{ flex: 1 }}
                contentFit="cover"
                accessibilityLabel="Votre photo de profil"
              />
            ) : (
              <View className="flex-1 items-center justify-center bg-night-well">
                <Text className="text-displayLg font-extrabold text-brand">
                  {(profile.name.trim()[0] || "L").toUpperCase()}
                </Text>
              </View>
            )}
          </View>
          <View className="absolute -bottom-0.5 -right-0.5 h-8 w-8 items-center justify-center rounded-full border-2 border-night-card bg-brand">
            {photoBusy ? (
              <ActivityIndicator color={colors.white} size="small" />
            ) : (
              <Pencil size={14} color={colors.white} />
            )}
          </View>
        </Pressable>

        <Text
          numberOfLines={2}
          className="mt-4 text-center text-heading font-extrabold tracking-tight text-cloud"
        >
          {profile.name || "Mon profil"}
        </Text>
        <Text numberOfLines={1} className="mt-0.5 text-center text-body font-medium text-cloud-muted">
          {contact}
        </Text>
        {vehicleText ? (
          <View className="mt-2 flex-row items-center gap-1.5">
            <Bike size={16} color={colors.cloudFaint} />
            <Text className="text-small font-semibold text-cloud-muted">{vehicleText}</Text>
          </View>
        ) : null}
        <View className="mt-3.5">
          <KycBadge status={kycStatus} />
        </View>
      </View>

      {kyc !== "validated" && kyc !== "submitted" ? (
        <NoticeCard
          tone={kyc === "rejected" ? "warning" : "brand"}
          title={kyc === "rejected" ? "Votre dossier a été refusé" : "Vérifiez votre identité"}
          body={
            kyc === "rejected"
              ? "Envoyez de nouveaux documents pour pouvoir passer en ligne."
              : "Il faut un dossier validé pour passer en ligne."
          }
          action={{
            label: kyc === "rejected" ? "Renvoyer mon dossier" : "Envoyer mon dossier",
            onPress: () => router.push("/(courier)/kyc"),
          }}
        />
      ) : null}

      <StatStrip items={stats} />

      <SectionHeader title="Mon compte" variant="label" />
      <ListGroup>
        <ListRow
          variant="plain"
          icon={Shield}
          iconColor={colors.brand}
          title="Vérification d’identité"
          subtitle={kycWord(kycStatus)}
          onPress={() => router.push("/(courier)/kyc")}
        />
        <ListRow
          variant="plain"
          icon={MapPin}
          iconColor={colors.brand}
          title="Zone d’activité"
          subtitle={
            zone?.covered
              ? zoneLabel
              : zone
                ? `${zoneLabel}, hors couverture`
                : "Position non détectée"
          }
          onPress={openZone}
        />
        <ListRow
          variant="plain"
          icon={Settings}
          iconColor={colors.brand}
          title="Réglages"
          subtitle="Notifications, voix, confidentialité"
          onPress={() => router.push("/(courier)/settings")}
        />
        <ListRow
          variant="plain"
          icon={HelpCircle}
          iconColor={colors.brand}
          title="Aide livreur"
          subtitle="Questions fréquentes et assistance"
          onPress={openHelp}
        />
      </ListGroup>

      <View className="mt-4">
        <Button label="Me déconnecter" variant="nightOutline" onPress={() => void logout()} />
      </View>
    </CourierScreen>
  );
}
