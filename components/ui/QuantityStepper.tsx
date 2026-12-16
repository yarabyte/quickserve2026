import React from "react";
import { Pressable, Text, View } from "react-native";
import { Minus, Plus } from "@/components/icons";

export function QuantityStepper({
  value,
  onIncrement,
  onDecrement,
  size = "lg",
  itemLabel,
}: {
  value: number;
  onIncrement: () => void;
  onDecrement: () => void;
  size?: "lg" | "sm";
  /** Optional name of the item (e.g. the dish) so screen readers hear "Augmenter la quantité de Poulet DG". */
  itemLabel?: string;
}) {
  const suffix = itemLabel ? ` de ${itemLabel}` : "";
  const decrementLabel = `Diminuer la quantité${suffix}`;
  const incrementLabel = `Augmenter la quantité${suffix}`;
  const valueLabel = `Quantité${suffix} : ${value}`;

  if (size === "sm") {
    return (
      <View className="flex-row items-center gap-3 rounded-xl border border-cream-border bg-white px-[11px] py-1.5">
        <Pressable
          onPress={onDecrement}
          // 16pt icon + 14pt slop on each side = 44pt touch target.
          hitSlop={14}
          accessibilityRole="button"
          accessibilityLabel={decrementLabel}
        >
          <Minus size={16} color="#211C18" strokeWidth={2.6} />
        </Pressable>
        <Text
          accessibilityLabel={valueLabel}
          accessibilityLiveRegion="polite"
          className="min-w-[14px] text-center text-[16px] font-extrabold text-ink"
        >
          {value}
        </Text>
        <Pressable
          onPress={onIncrement}
          hitSlop={14}
          accessibilityRole="button"
          accessibilityLabel={incrementLabel}
        >
          <Plus size={16} color="#EE5A24" strokeWidth={2.8} />
        </Pressable>
      </View>
    );
  }
  return (
    <View className="h-[54px] flex-row items-center gap-4 rounded-2xl border border-cream-border bg-white px-3.5">
      <Pressable
        onPress={onDecrement}
        // 20pt icon + 12pt slop on each side = 44pt touch target.
        hitSlop={12}
        accessibilityRole="button"
        accessibilityLabel={decrementLabel}
      >
        <Minus size={20} color="#211C18" strokeWidth={2.4} />
      </Pressable>
      <Text
        accessibilityLabel={valueLabel}
        accessibilityLiveRegion="polite"
        className="min-w-[18px] text-center text-[19px] font-extrabold text-ink"
      >
        {value}
      </Text>
      <Pressable
        onPress={onIncrement}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityLabel={incrementLabel}
      >
        <Plus size={20} color="#EE5A24" strokeWidth={2.6} />
      </Pressable>
    </View>
  );
}
