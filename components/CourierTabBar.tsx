import { router, usePathname } from "expo-router";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ClipboardList, Home, TrendingUp, User } from "@/components/icons";
import { Text } from "@/components/ui/Text";
import { colors } from "@/lib/design/tokens";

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

/**
 * Bottom navigation of the courier app. The active tab gets a filled pill
 * behind its icon and a bold label, so it is not signalled by colour alone.
 */
export function CourierTabBar() {
  const insets = useSafeAreaInsets();
  const pathname = usePathname();

  return (
    <View
      accessibilityRole="tablist"
      className="flex-row border-t border-night-border bg-night-cardAlt px-2 pt-2"
      style={{ paddingBottom: Math.max(insets.bottom, 10) }}
    >
      {TABS.map((tab) => {
        const isActive = pathname.endsWith(tab.match) || pathname.includes(tab.match);
        const color = isActive ? colors.brand : colors.cloudFaint;
        return (
          <Pressable
            key={tab.key}
            onPress={() => !isActive && router.replace(tab.href)}
            accessibilityRole="tab"
            accessibilityLabel={tab.label}
            accessibilityState={{ selected: isActive }}
            className="min-h-[52px] flex-1 items-center justify-center gap-1 active:opacity-70"
          >
            <View
              className={`h-8 w-14 items-center justify-center rounded-full ${
                isActive ? "bg-brand/15" : ""
              }`}
            >
              <tab.icon size={22} color={color} strokeWidth={isActive ? 2.2 : 1.9} />
            </View>
            <Text
              maxFontSizeMultiplier={1.15}
              className={`text-micro ${isActive ? "font-extrabold text-brand" : "font-semibold text-cloud-faint"}`}
            >
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
