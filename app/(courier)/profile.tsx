import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { CourierTabBar } from "@/components/CourierTabBar";
import {
  Bike,
  ChevronRight,
  HelpCircle,
  MapPin,
  Pencil,
  Settings,
} from "@/components/icons";
import { SectionLabel } from "@/components/ui/SectionLabel";
import { getErrorMessage } from "@/context/AuthContext";
import { useBootstrap } from "@/context/BootstrapContext";
import { useCourierSession } from "@/context/CourierSessionContext";
import { useProfile } from "@/context/ProfileContext";
import { formatPrice } from "@/lib/format";
import { nightCardShadow } from "@/lib/shadows";

function kycLabel(status: string | null) {
  switch (status) {
    case "validated":
    case "approved":
      return "Validé";
    case "submitted":
      return "En revue";
    case "rejected":
      return "Refusé";
    case "pending":
      return "À envoyer";
    default:
      return "Non soumis";
  }
}

export default function CourierProfile() {
  const { profile, updateProfile } = useProfile();
  const { zone } = useBootstrap();
  const { kycStatus, cash, reputation, refreshAll } = useCourierSession();
  const [photoBusy, setPhotoBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void refreshAll();
    }, [refreshAll])
  );

  const zoneLabel = zone?.name || zone?.city || "Zone à détecter";
  const contact = profile.email || profile.phone || "Identifiant non renseigné";

  const pickPhoto = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        "Permission requise",
        "Autorise l’accès à tes photos pour changer ta photo de profil."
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

  const menu = [
    {
      key: "kyc",
      label: "Vérification KYC",
      hint: kycLabel(kycStatus),
      icon: Bike,
      onPress: () => router.push("/(courier)/kyc"),
    },
    {
      key: "zone",
      label: "Zone d’activité",
      hint: zone?.covered
        ? zoneLabel
        : zone
          ? `${zoneLabel} · hors couverture`
          : "Position non détectée",
      icon: MapPin,
      onPress: () =>
        Alert.alert(
          "Zone d’activité",
          zone
            ? `${zoneLabel}${zone.covered ? "" : " — pas encore desservie."}`
            : "Approche-toi d’une zone Quick Serve pour détecter ta zone."
        ),
    },
    {
      key: "help",
      label: "Aide livreur",
      hint: "FAQ et assistance",
      icon: HelpCircle,
      onPress: () =>
        Alert.alert(
          "Aide livreur",
          "L’assistance complète arrive bientôt. En cas de blocage, contacte le support Quick Serve."
        ),
    },
  ];

  return (
    <View className="flex-1 bg-night-bg">
      <SafeAreaView className="flex-1" edges={["top"]}>
        <View className="flex-row items-center justify-between px-[22px] pb-4 pt-1.5">
          <Text className="text-[24px] font-extrabold tracking-tight text-cloud">
            Profil
          </Text>
          <Pressable
            onPress={() => router.push("/(courier)/settings")}
            className="h-11 w-11 items-center justify-center rounded-full border border-night-border bg-night-card active:opacity-70"
          >
            <Settings size={20} color="#A99C89" />
          </Pressable>
        </View>

        <ScrollView
          className="flex-1 px-[22px]"
          contentContainerStyle={{ paddingBottom: 28 }}
          showsVerticalScrollIndicator={false}
        >
          <View
            className="mb-5 flex-row items-center gap-3.5 rounded-[22px] border border-night-border bg-night-card p-4"
            style={nightCardShadow}
          >
            <View className="relative">
              <View className="h-[72px] w-[72px] overflow-hidden rounded-full border-2 border-brand">
                {profile.avatar ? (
                  <Image
                    source={{ uri: profile.avatar }}
                    style={{ flex: 1 }}
                    contentFit="cover"
                  />
                ) : (
                  <View className="flex-1 items-center justify-center bg-night-well">
                    <Text className="text-[22px] font-extrabold text-brand">
                      {(profile.name.trim()[0] || "L").toUpperCase()}
                    </Text>
                  </View>
                )}
              </View>
              <Pressable
                onPress={() => void pickPhoto()}
                disabled={photoBusy}
                className="absolute -bottom-0.5 -right-0.5 h-7 w-7 items-center justify-center rounded-full bg-brand active:opacity-80"
              >
                {photoBusy ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Pencil size={13} color="#fff" />
                )}
              </Pressable>
            </View>
            <View className="min-w-0 flex-1">
              <Text className="text-[20px] font-extrabold tracking-tight text-cloud">
                {profile.name || "Mon profil"}
              </Text>
              <Text className="mt-0.5 text-[13px] font-medium text-cloud-muted">
                {contact}
              </Text>
              {profile.email && profile.phone ? (
                <Text className="mt-0.5 text-[12px] font-medium text-cloud-faint">
                  {profile.phone}
                </Text>
              ) : null}
              <Pressable onPress={() => void pickPhoto()} className="mt-2 self-start">
                <Text className="text-[12px] font-bold text-brand">
                  Changer la photo
                </Text>
              </Pressable>
            </View>
          </View>

          {reputation ? (
            <View
              className="mb-5 rounded-[20px] border border-night-border bg-night-card px-4 py-3.5"
              style={nightCardShadow}
            >
              <Text className="text-[12px] font-bold text-cloud-muted">
                Réputation
              </Text>
              <Text className="mt-0.5 text-[22px] font-extrabold text-cloud">
                {reputation.score.toFixed(1)}
                <Text className="text-[13px] font-semibold text-cloud-muted">
                  {" "}
                  / 5 · {reputation.qualityLevel || "n/a"}
                </Text>
              </Text>
              <Text className="mt-1 text-[12px] font-medium text-cloud-muted">
                {reputation.totalReviews ?? 0} avis ·{" "}
                {reputation.performance?.completedMissions ?? 0} missions
              </Text>
            </View>
          ) : null}

          <View className="mb-5 flex-row gap-2.5">
            <View
              className="flex-1 items-center rounded-[18px] border border-night-border bg-night-card px-3 py-3.5"
              style={nightCardShadow}
            >
              <Text className="text-[18px] font-extrabold text-cloud">
                {cash ? formatPrice(cash.cash_balance) : "—"}
              </Text>
              <Text className="mt-0.5 text-center text-[11px] font-semibold text-cloud-muted">
                Encours
              </Text>
            </View>
            <View
              className="flex-1 items-center rounded-[18px] border border-night-border bg-night-card px-3 py-3.5"
              style={nightCardShadow}
            >
              <Text className="text-[14px] font-extrabold text-cloud">
                {kycLabel(kycStatus)}
              </Text>
              <Text className="mt-0.5 text-center text-[11px] font-semibold text-cloud-muted">
                KYC
              </Text>
            </View>
            <View
              className="flex-1 items-center rounded-[18px] border border-night-border bg-night-card px-3 py-3.5"
              style={nightCardShadow}
            >
              <Text
                className="text-center text-[13px] font-extrabold text-cloud"
                numberOfLines={2}
              >
                {zoneLabel}
              </Text>
              <Text className="mt-0.5 text-center text-[11px] font-semibold text-cloud-muted">
                Zone
              </Text>
            </View>
          </View>

          <SectionLabel tone="night">COMPTE</SectionLabel>
          <View
            className="mb-4 overflow-hidden rounded-[20px] border border-night-border bg-night-card"
            style={nightCardShadow}
          >
            {menu.map((item, i) => (
              <Pressable
                key={item.key}
                onPress={item.onPress}
                className={`flex-row items-center gap-3.5 px-3.5 py-3.5 active:bg-night-cardAlt ${
                  i < menu.length - 1 ? "border-b border-night-borderAlt" : ""
                }`}
              >
                <View className="h-10 w-10 items-center justify-center rounded-[12px] bg-night-well">
                  <item.icon size={19} color="#F79256" />
                </View>
                <View className="min-w-0 flex-1">
                  <Text className="text-[15px] font-bold text-cloud">
                    {item.label}
                  </Text>
                  <Text className="mt-0.5 text-[12px] font-medium text-cloud-muted">
                    {item.hint}
                  </Text>
                </View>
                <ChevronRight color="#7C7160" />
              </Pressable>
            ))}
          </View>

        </ScrollView>
      </SafeAreaView>
      <CourierTabBar />
    </View>
  );
}
