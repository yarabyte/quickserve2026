import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/Text";

export type StatItem = {
  label: string;
  value: string;
  tone?: "cloud" | "brand" | "success";
  /** Relative width (flex). Give the money column more room. */
  weight?: number;
};

const TONE = { cloud: "text-cloud", brand: "text-brand", success: "text-success" } as const;

/**
 * Three key figures side by side in one card. Values stay on one line and
 * shrink to fit on native, so "84 500" never breaks on a 320 pt phone; labels
 * may take two lines.
 */
export function StatStrip({
  items,
  onPress,
  accessibilityLabel,
}: {
  items: StatItem[];
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  const row = (
    <View className="flex-row rounded-card border border-night-border bg-night-card py-4">
      {items.map((item, i) => (
        <View
          key={item.label}
          style={{ flex: item.weight ?? 1 }}
          className={`min-w-0 px-3.5 ${i > 0 ? "border-l border-night-border" : ""}`}
        >
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.7}
            className={`text-titleLg font-extrabold tracking-tight ${TONE[item.tone ?? "cloud"]}`}
          >
            {item.value}
          </Text>
          <Text numberOfLines={2} className="mt-0.5 text-caption font-semibold text-cloud-muted">
            {item.label}
          </Text>
        </View>
      ))}
    </View>
  );
  const label =
    accessibilityLabel ?? items.map((item) => `${item.label} ${item.value}`).join(", ");
  if (!onPress) {
    return (
      <View accessible accessibilityLabel={label}>
        {row}
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      className="active:opacity-85"
    >
      {row}
    </Pressable>
  );
}
