import { router } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { ChevronLeft } from "@/components/icons";
import { Text } from "@/components/ui/Text";
import { colors } from "@/lib/design/tokens";

/** Title block for pushed courier screens (no tab bar): back button, title, optional subtitle. */
export function BackHeader({
  title,
  subtitle,
  right,
  onBack,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  onBack?: () => void;
}) {
  return (
    <View className="px-screen pb-3 pt-1">
      <View className="-ml-2 flex-row items-center justify-between">
        <Pressable
          onPress={onBack ?? (() => router.back())}
          accessibilityRole="button"
          accessibilityLabel="Retour"
          hitSlop={6}
          className="h-11 w-11 items-center justify-center rounded-full active:bg-night-card"
        >
          <ChevronLeft size={24} color={colors.cloud} />
        </Pressable>
        {right}
      </View>
      <Text accessibilityRole="header" className="mt-1 text-display font-extrabold tracking-tight text-cloud">
        {title}
      </Text>
      {subtitle ? (
        <Text className="mt-1 text-body font-medium text-cloud-muted">{subtitle}</Text>
      ) : null}
    </View>
  );
}
