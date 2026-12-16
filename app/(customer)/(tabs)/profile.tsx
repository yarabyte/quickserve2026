import { Image } from "expo-image";
import { router } from "expo-router";
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  ChevronRight,
  CreditCard,
  Gift,
  HelpCircle,
  MapPin,
  Pencil,
  Settings,
} from "@/components/icons";
import { useProfile } from "@/context/ProfileContext";
import { APP_VERSION_LABEL } from "@/lib/appVariant";
import { cardShadow, softShadow } from "@/lib/shadows";

export default function Profile() {
  const { profile } = useProfile();

  const menuItems = [
    {
      key: "addresses",
      label: "Mes adresses",
      hint: profile.address,
      icon: MapPin,
      href: "/(customer)/addresses" as const,
    },
    {
      key: "payment",
      label: "Moyens de paiement",
      hint: profile.paymentLabel,
      icon: CreditCard,
      href: "/(customer)/payment-methods" as const,
    },
    {
      key: "promos",
      label: "Promos",
      hint: "Offres en cours",
      icon: Gift,
      href: "/(customer)/promos" as const,
    },
    {
      key: "help",
      label: "Aide & support",
      hint: "FAQ et contact",
      icon: HelpCircle,
      href: "/(customer)/help" as const,
    },
  ];

  return (
    <SafeAreaView className="flex-1 bg-cream-bg" edges={["top"]}>
      <View className="bg-cream-card px-[22px] pb-5 pt-1.5">
        <View className="mb-4 flex-row items-center justify-between">
          <Text className="text-[22px] font-extrabold tracking-tight text-ink">
            Profil
          </Text>
          <Pressable
            onPress={() => router.push("/(customer)/settings")}
            className="h-10 w-10 items-center justify-center rounded-full border border-cream-border bg-white active:bg-cream-card"
            style={softShadow}
          >
            <Settings size={18} color="#8C8279" />
          </Pressable>
        </View>

        <View className="flex-row items-center gap-3.5">
          <View className="relative">
            <View
              className="h-[72px] w-[72px] overflow-hidden rounded-full border-[3px] border-white"
              style={styles.avatarShadow}
            >
              <Image
                source={{ uri: profile.avatar }}
                style={{ flex: 1 }}
                contentFit="cover"
              />
            </View>
            <Pressable
              onPress={() => router.push("/(customer)/edit-profile")}
              className="absolute -bottom-0.5 -right-0.5 h-7 w-7 items-center justify-center rounded-full bg-brand active:bg-brand-dark"
              style={styles.badgeShadow}
            >
              <Pencil size={13} color="#fff" />
            </Pressable>
          </View>
          <Pressable
            onPress={() => router.push("/(customer)/edit-profile")}
            className="min-w-0 flex-1 active:opacity-80"
          >
            <Text className="text-[20px] font-extrabold tracking-tight text-ink">
              {profile.name || "Mon profil"}
            </Text>
            <Text className="mt-0.5 text-[15px] font-medium text-ink-muted">
              {profile.email || profile.phone || "Complétez votre profil"}
            </Text>
            <View className="mt-2 self-start rounded-full bg-brand-tint px-2.5 py-1">
              <Text className="text-[13px] font-bold text-brand-dark">
                Membre Quick Serve
              </Text>
            </View>
          </Pressable>
        </View>
      </View>

      <ScrollView
        className="flex-1"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 28 }}
      >
        <View className="mx-[22px] mt-5 flex-row items-end justify-between">
          <Text className="text-[18px] font-extrabold tracking-tight text-ink">
            Commande récente
          </Text>
          <Pressable
            onPress={() => router.push("/(customer)/orders")}
            className="active:opacity-70"
          >
            <Text className="pb-0.5 text-[15px] font-bold text-brand">Voir tout</Text>
          </Pressable>
        </View>

        <Pressable
          onPress={() => router.push("/(customer)/orders")}
          className="mx-[22px] mt-3 rounded-[22px] border border-cream-border bg-white px-4 py-4 active:opacity-90"
          style={cardShadow}
        >
          <Text className="text-[16px] font-extrabold text-ink">
            Historique des commandes
          </Text>
          <Text className="mt-1 text-[15px] font-medium text-ink-muted">
            Seules vos vraies commandes apparaissent ici.
          </Text>
        </Pressable>

        <Text className="mx-[22px] mb-3 mt-6 text-[18px] font-extrabold tracking-tight text-ink">
          Compte
        </Text>

        <View
          className="mx-[22px] overflow-hidden rounded-[22px] border border-cream-border bg-white"
          style={cardShadow}
        >
          {menuItems.map((item, i) => (
            <Pressable
              key={item.key}
              onPress={() => router.push(item.href)}
              className={`flex-row items-center gap-3.5 px-3.5 py-3.5 active:bg-cream-card ${
                i < menuItems.length - 1 ? "border-b border-cream-border" : ""
              }`}
            >
              <View className="h-11 w-11 items-center justify-center rounded-[13px] bg-brand-tint">
                <item.icon size={20} color="#EE5A24" strokeWidth={2} />
              </View>
              <View className="min-w-0 flex-1">
                <Text className="text-[16px] font-bold text-ink">{item.label}</Text>
                <Text numberOfLines={1} className="mt-0.5 text-[14px] font-medium text-ink-muted">
                  {item.hint}
                </Text>
              </View>
              <ChevronRight />
            </Pressable>
          ))}
        </View>

        <Text className="mt-6 text-center text-[14px] font-medium text-ink-faint">
          {APP_VERSION_LABEL}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  avatarShadow: {
    ...Platform.select({
      ios: {
        shadowColor: "#211C18",
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.12,
        shadowRadius: 10,
      },
      android: { elevation: 3 },
      default: {},
    }),
  },
  badgeShadow: {
    ...Platform.select({
      ios: {
        shadowColor: "#EE5A24",
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.35,
        shadowRadius: 6,
      },
      android: { elevation: 3 },
      default: {},
    }),
  },
});
