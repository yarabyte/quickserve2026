import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ChevronLeft } from "@/components/icons";
import { colors } from "@/lib/design/tokens";

export function ScreenHeader({
  title,
  onBack,
  right,
  tone = "cream",
  backLabel = "Retour",
}: {
  title: string;
  onBack?: () => void;
  right?: React.ReactNode;
  tone?: "cream" | "night";
  /** Accessibility label of the back button. */
  backLabel?: string;
}) {
  const isNight = tone === "night";
  return (
    <SafeAreaView edges={["top"]} className={isNight ? "bg-night-bg" : "bg-cream-card"}>
      <View
        className={`flex-row items-center gap-3.5 px-[22px] pb-3.5 pt-1.5 ${
          isNight ? "" : "bg-cream-card"
        }`}
      >
        <Pressable
          onPress={onBack ?? (() => router.back())}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={backLabel}
          className="h-10 w-10 items-center justify-center -ml-1.5 active:opacity-60"
        >
          <ChevronLeft
            size={24}
            strokeWidth={2.4}
            color={isNight ? colors.cloud : colors.ink}
          />
        </Pressable>
        <Text
          className={`flex-1 text-[21px] font-extrabold tracking-tight ${
            isNight ? "text-cloud" : "text-ink"
          }`}
          numberOfLines={1}
          accessibilityRole="header"
        >
          {title}
        </Text>
        {right ?? <View className="w-10" />}
      </View>
    </SafeAreaView>
  );
}
