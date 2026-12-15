import { View } from "react-native";
import { Text } from "@/components/ui/Text";
import { formatDistance, formatDuration } from "@/lib/nav/format";
import type { NavUpdate } from "@/lib/nav/navigator";

/**
 * Next instruction, distance to the manoeuvre, and what is left of the trip.
 * Text only: the manoeuvre icon waits for the backend's list of `maneuver`
 * values (see docs/BACKEND-NAVIGATION-CONTRACT.md).
 */
export function GuidanceBanner({
  update,
  top,
}: {
  update: NavUpdate;
  top: number;
}) {
  const step = update.currentStep;
  const headline = update.arrived
    ? "Vous êtes arrivé"
    : update.offRoute
      ? "Recalcul de l’itinéraire…"
      : (step?.instruction ?? "Suivez l’itinéraire");
  const distance =
    update.arrived || update.offRoute || !step
      ? ""
      : formatDistance(update.distanceToStepEnd);
  const remaining = update.arrived
    ? ""
    : `Reste ${formatDistance(update.remainingMeters)} · ${formatDuration(update.etaSeconds)}`;

  return (
    <View
      accessible
      accessibilityLabel={[headline, distance, remaining].filter(Boolean).join(". ")}
      accessibilityLiveRegion="polite"
      className="absolute left-screen right-screen rounded-tile border border-night-border bg-night-cardAlt/95 px-4 py-3"
      style={{ top }}
    >
      <View className="flex-row items-baseline justify-between gap-3">
        <Text
          className="flex-1 text-lead font-extrabold text-cloud"
          numberOfLines={2}
        >
          {headline}
        </Text>
        {distance ? (
          <Text className="text-lead font-extrabold text-amber">{distance}</Text>
        ) : null}
      </View>
      {remaining ? (
        <Text className="mt-0.5 text-caption font-semibold text-cloud-muted">
          {remaining}
        </Text>
      ) : null}
    </View>
  );
}
