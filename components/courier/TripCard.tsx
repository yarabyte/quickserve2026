import { View } from "react-native";
import { Text } from "@/components/ui/Text";
import { formatPrice } from "@/lib/format";
import type { LocalTrip } from "@/lib/courier/types";

const STATUS: Record<LocalTrip["status"], { word: string; pill: string; text: string; dot: string }> = {
  completed: { word: "Terminée", pill: "bg-success/15", text: "text-success", dot: "bg-success" },
  active: { word: "En cours", pill: "bg-brand/15", text: "text-brand", dot: "bg-brand" },
  cancelled: { word: "Annulée", pill: "bg-red-500/15", text: "text-red-400", dot: "bg-red-400" },
  failed: { word: "Échec", pill: "bg-red-500/15", text: "text-red-400", dot: "bg-red-400" },
};

export function formatTripDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * One past or ongoing trip. The name takes the free width on the first line
 * and the price keeps its own column, so neither wraps onto the other at 320 pt.
 * Status is a word with a dot, never a colour alone.
 */
export function TripCard({ trip, statusLabel }: { trip: LocalTrip; statusLabel?: string }) {
  const s = STATUS[trip.status] ?? STATUS.failed;
  const word = statusLabel || s.word;
  const date = formatTripDate(trip.endedAt);
  const fare = trip.fare != null ? formatPrice(trip.fare) : "—";
  return (
    <View
      accessible
      accessibilityLabel={`${trip.restaurantName}, ${word}, ${fare}${date ? `, ${date}` : ""}${
        trip.address ? `, ${trip.address}` : ""
      }`}
      className="rounded-tile border border-night-border bg-night-card px-4 py-3.5"
    >
      <View className="flex-row items-start gap-3">
        <Text numberOfLines={2} className="min-w-0 flex-1 text-bodyLg font-extrabold text-cloud">
          {trip.restaurantName}
        </Text>
        <Text numberOfLines={1} className="shrink-0 text-bodyLg font-extrabold text-brand">
          {fare}
        </Text>
      </View>
      {trip.address ? (
        <Text numberOfLines={2} className="mt-1 text-small font-medium text-cloud-muted">
          {trip.address}
        </Text>
      ) : null}
      <View className="mt-3 flex-row items-center justify-between gap-3">
        <View className={`min-w-0 shrink flex-row items-center gap-1.5 rounded-full px-2.5 py-1 ${s.pill}`}>
          <View className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
          <Text numberOfLines={1} className={`shrink text-micro font-extrabold ${s.text}`}>
            {word}
          </Text>
        </View>
        {date ? (
          <Text numberOfLines={1} className="shrink-0 text-caption font-semibold text-cloud-faint">
            {date}
          </Text>
        ) : null}
      </View>
    </View>
  );
}
