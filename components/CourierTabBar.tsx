import { router, usePathname } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ClipboardList, Home, TrendingUp, User } from "@/components/icons";

const TABS = [
  { key: "home", label: "Accueil", icon: Home, match: "/home", href: "/(courier)/home" as const },
  {
    key: "trips",
    label: "Courses",
    icon: ClipboardList,
    match: "/trips",
    href: "/(courier)/trips" as const,
  },
  {
    key: "earnings",
    label: "Gains",
    icon: TrendingUp,
    match: "/earnings",
    href: "/(courier)/earnings" as const,
  },
  {
    key: "profile",
    label: "Profil",
    icon: User,
    match: "/profile",
    href: "/(courier)/profile" as const,
  },
];

export function CourierTabBar() {
  const insets = useSafeAreaInsets();
  const pathname = usePathname();

  return (
    <View
      className="flex-row justify-between border-t border-night-border/80 bg-night-cardAlt px-6 pt-2.5"
      style={{ paddingBottom: (insets.bottom || 10) + 6 }}
    >
      {TABS.map((tab) => {
        const isActive = pathname.endsWith(tab.match) || pathname.includes(tab.match);
        const color = isActive ? "#EE5A24" : "#7C7160";
        return (
          <Pressable
            key={tab.key}
            onPress={() => !isActive && router.replace(tab.href)}
            className="items-center gap-1 active:opacity-70"
          >
            <View className="items-center">
              <tab.icon size={24} color={color} strokeWidth={1.9} />
              <View
                className={`mt-1 h-1 w-1 rounded-full ${
                  isActive ? "bg-brand" : "bg-transparent"
                }`}
              />
            </View>
            <Text
              className={`text-[13px] ${isActive ? "font-bold" : "font-semibold"}`}
              style={{ color }}
            >
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
