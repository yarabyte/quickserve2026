import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/Text";
import type { NavigationFailure } from "@/lib/nav/navigationError";

/**
 * Shown over the courier map when the backend could not give a route. There is
 * deliberately no straight-line fallback: the courier either retries or
 * continues with the external navigation button.
 */
export function NavigationErrorBanner({
  failure,
  onRetry,
  top,
}: {
  failure: NavigationFailure;
  onRetry: () => void;
  top: number;
}) {
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      className="absolute left-screen right-screen flex-row items-center gap-3 rounded-tile border border-night-border bg-night-cardAlt/95 px-4 py-3"
      style={{ top }}
    >
      <View className="min-w-0 flex-1">
        <Text className="text-body font-extrabold text-cloud">
          {failure.message}
        </Text>
        <Text className="mt-0.5 text-caption font-semibold text-amber">
          Le bouton Itinéraire ouvre votre GPS.
        </Text>
      </View>
      {failure.retriable ? (
        <Pressable
          onPress={onRetry}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Réessayer le calcul de l’itinéraire"
          className="min-h-[44px] items-center justify-center rounded-full bg-night-wellBrand px-4 active:opacity-80"
        >
          <Text className="text-small font-extrabold text-amber">Réessayer</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
