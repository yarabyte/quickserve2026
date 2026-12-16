import { Pressable, ScrollView } from "react-native";
import { Text } from "@/components/ui/Text";

export type FilterOption<K extends string> = { key: K; label: string };

/** Horizontal, scrollable filter chips. 44 pt tall, selection also in accessibilityState. */
export function FilterChips<K extends string>({
  options,
  value,
  onChange,
}: {
  options: FilterOption<K>[];
  value: K;
  onChange: (key: K) => void;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      className="grow-0"
      contentContainerStyle={{ gap: 8, paddingHorizontal: 22, paddingVertical: 4 }}
    >
      {options.map((o) => {
        const selected = o.key === value;
        return (
          <Pressable
            key={o.key}
            onPress={() => onChange(o.key)}
            accessibilityRole="button"
            accessibilityLabel={o.label}
            accessibilityState={{ selected }}
            className={`min-h-[44px] justify-center rounded-full border px-4 active:opacity-80 ${
              selected ? "border-brand bg-brand" : "border-night-border bg-night-card"
            }`}
          >
            <Text className={`text-body font-bold ${selected ? "text-white" : "text-cloud-muted"}`}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
