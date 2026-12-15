import { View } from "react-native";
import { Clock } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { colors } from "@/lib/design/tokens";
import { formatDistanceM, formatPrice } from "@/lib/format";

type Props = {
  fare?: number;
  pickup: string;
  pickupDistance?: number;
  dropoff: string;
  dropoffDistance?: number;
  eta?: number;
  busy: boolean;
  onView: () => void;
  onTake: () => void;
};

/** A course the courier can take now: route in two steps, fare, two actions. */
export function AvailableTripCard({
  fare,
  pickup,
  pickupDistance,
  dropoff,
  dropoffDistance,
  eta,
  busy,
  onView,
  onTake,
}: Props) {
  const fareText = fare != null ? formatPrice(fare) : "—";
  return (
    <View className="rounded-card border border-brand/40 bg-night-card p-4">
      <View className="flex-row items-center justify-between gap-3">
        <View className="rounded-full bg-brand/15 px-3 py-1">
          <Text className="text-micro font-extrabold text-brand">À prendre</Text>
        </View>
        <Text numberOfLines={1} className="shrink-0 text-heading font-extrabold text-cloud">
          {fareText}
        </Text>
      </View>

      <View className="mt-4 flex-row gap-3 rounded-tile bg-night-well px-3.5 py-3.5">
        <View className="items-center pt-1.5">
          <View className="h-2.5 w-2.5 rounded-full bg-brand" />
          <View className="my-1.5 w-0.5 flex-1 bg-night-border" />
          <View className="h-2.5 w-2.5 rounded-[3px] bg-cloud" />
        </View>
        <View className="min-w-0 flex-1">
          <Text numberOfLines={1} className="text-bodyLg font-extrabold text-cloud">
            {pickup}
          </Text>
          <Text className="mt-0.5 text-caption font-medium text-cloud-muted">
            {`Récupération${pickupDistance != null ? ` · ${formatDistanceM(pickupDistance)}` : ""}`}
          </Text>
          <Text numberOfLines={2} className="mt-3 text-bodyLg font-extrabold text-cloud">
            {dropoff}
          </Text>
          <Text className="mt-0.5 text-caption font-medium text-cloud-muted">
            {`Livraison${dropoffDistance != null ? ` · ${formatDistanceM(dropoffDistance)}` : ""}`}
          </Text>
        </View>
      </View>

      {eta != null ? (
        <View className="mt-3 flex-row items-center gap-1.5">
          <Clock size={14} color={colors.cloudMuted} />
          <Text className="text-small font-semibold text-cloud-muted">{`Environ ${eta} min`}</Text>
        </View>
      ) : null}

      <View className="mt-4 flex-row gap-3">
        <Button label="Voir l’offre" variant="nightOutline" size="md" className="flex-1" onPress={onView} />
        <Button
          label="Prendre"
          variant="success"
          size="md"
          className="flex-1"
          loading={busy}
          disabled={busy}
          onPress={onTake}
        />
      </View>
    </View>
  );
}
