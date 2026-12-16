import type { ComponentType } from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import { Send, type IconProps } from "@/components/icons";
import { Text } from "@/components/ui/Text";
import { colors } from "@/lib/design/tokens";

/**
 * Destination of the current step: icon well, name, address, distance and
 * time left when known, and the button that opens the external navigation app.
 */
export function AddressCard({
  icon: Icon,
  name,
  address,
  meta,
  onOpenMaps,
  kind,
}: {
  icon: ComponentType<IconProps>;
  name: string;
  address?: string;
  /** e.g. "850 m · 4 min". Empty when unknown. */
  meta?: string;
  onOpenMaps: () => void;
  /** Spoken in the labels, e.g. "restaurant" or "client". */
  kind: string;
}) {
  const narrow = useWindowDimensions().width < 360;
  return (
    <View className="mb-3 flex-row items-center gap-3 rounded-tile border border-night-border bg-night-well/40 p-3">
      <View
        accessible
        accessibilityLabel={[`Destination, ${kind} : ${name}`, address, meta]
          .filter(Boolean)
          .join(". ")}
        className="min-w-0 flex-1 flex-row items-center gap-3"
      >
        {narrow ? null : (
          <View className="h-11 w-11 items-center justify-center rounded-chip bg-brand/15">
            <Icon size={21} color={colors.brand} />
          </View>
        )}
        <View className="min-w-0 flex-1">
          <Text numberOfLines={2} className="text-lead font-extrabold text-cloud">
            {name}
          </Text>
          {address ? (
            <Text numberOfLines={2} className="mt-0.5 text-small font-medium text-cloud-muted">
              {address}
            </Text>
          ) : null}
          {meta ? (
            <Text numberOfLines={1} className="mt-1 text-small font-extrabold text-amber">
              {meta}
            </Text>
          ) : null}
        </View>
      </View>
      <Pressable
        onPress={onOpenMaps}
        accessibilityRole="button"
        accessibilityLabel="Ouvrir l’itinéraire dans votre application GPS"
        className="min-h-[48px] min-w-[48px] items-center justify-center gap-0.5 rounded-control bg-brand px-2 active:bg-brand-dark"
      >
        <Send size={18} color={colors.white} />
        <Text className="text-micro font-extrabold text-white">Itinéraire</Text>
      </Pressable>
    </View>
  );
}
