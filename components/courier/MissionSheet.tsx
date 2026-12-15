import type { ReactNode } from "react";
import { ScrollView, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/ui/Text";
import { colors } from "@/lib/design/tokens";

/**
 * Bottom sheet of the mission screens: rounded top corners, the step
 * indicator, then whatever the step needs. It scrolls on short phones instead
 * of pushing the primary action off screen.
 */
export function MissionSheet({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  return (
    <View
      className="-mt-6 rounded-t-sheet border-x border-t border-night-border bg-night-card"
      style={{
        maxHeight: height * 0.72,
        shadowColor: colors.nightBg,
        shadowOpacity: 0.5,
        shadowRadius: 24,
        shadowOffset: { width: 0, height: -10 },
        elevation: 12,
      }}
    >
      <View className="mb-1 mt-2.5 h-1 w-10 self-center rounded-full bg-night-border" />
      <ScrollView
        bounces={false}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 12) + 8 }}
        className="px-screen pt-3"
      >
        {children}
      </ScrollView>
    </View>
  );
}

/** "Étape 1/2 · Récupération" with a two-segment bar and the live status under it. */
export function MissionStepper({
  step,
  total = 2,
  title,
  status,
}: {
  step: number;
  total?: number;
  title: string;
  status?: string;
}) {
  return (
    <View
      accessible
      accessibilityRole="header"
      accessibilityLabel={`Étape ${step} sur ${total}, ${title}${status ? `. ${status}` : ""}`}
      className="mb-4"
    >
      <Text className="text-small font-extrabold text-amber" numberOfLines={1}>
        {`Étape ${step}/${total} · ${title}`}
      </Text>
      <View className="mt-2 flex-row gap-1.5" importantForAccessibility="no-hide-descendants">
        {Array.from({ length: total }, (_, i) => (
          <View
            key={i}
            className={`h-1 flex-1 rounded-full ${i < step ? "bg-brand" : "bg-night-well"}`}
          />
        ))}
      </View>
      {status ? (
        <Text className="mt-2 text-caption font-semibold text-cloud-muted" numberOfLines={1}>
          {status}
        </Text>
      ) : null}
    </View>
  );
}
