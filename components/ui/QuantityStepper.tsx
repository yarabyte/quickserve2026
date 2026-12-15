import React from "react";
import { Pressable, Text, View } from "react-native";
import { Minus, Plus } from "@/components/icons";

export function QuantityStepper({
  value,
  onIncrement,
  onDecrement,
  size = "lg",
}: {
  value: number;
  onIncrement: () => void;
  onDecrement: () => void;
  size?: "lg" | "sm";
}) {
  if (size === "sm") {
    return (
      <View className="flex-row items-center gap-3 rounded-xl border border-cream-border bg-white px-[11px] py-1.5">
        <Pressable onPress={onDecrement} hitSlop={8}>
          <Minus size={16} color="#211C18" strokeWidth={2.6} />
        </Pressable>
        <Text className="min-w-[14px] text-center text-[16px] font-extrabold text-ink">
          {value}
        </Text>
        <Pressable onPress={onIncrement} hitSlop={8}>
          <Plus size={16} color="#EE5A24" strokeWidth={2.8} />
        </Pressable>
      </View>
    );
  }
  return (
    <View className="h-[54px] flex-row items-center gap-4 rounded-2xl border border-cream-border bg-white px-3.5">
      <Pressable onPress={onDecrement} hitSlop={8}>
        <Minus size={20} color="#211C18" strokeWidth={2.4} />
      </Pressable>
      <Text className="min-w-[18px] text-center text-[19px] font-extrabold text-ink">
        {value}
      </Text>
      <Pressable onPress={onIncrement} hitSlop={8}>
        <Plus size={20} color="#EE5A24" strokeWidth={2.6} />
      </Pressable>
    </View>
  );
}
