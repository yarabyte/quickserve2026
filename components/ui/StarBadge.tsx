import React from "react";
import { Text, View } from "react-native";
import { Star } from "@/components/icons";

export function StarBadge({
  rating,
  variant = "inline",
}: {
  rating: number;
  variant?: "inline" | "pill";
}) {
  const label = rating.toFixed(1).replace(".", ",");
  const a11y = {
    accessible: true,
    accessibilityRole: "text" as const,
    accessibilityLabel: `Note ${label} sur 5`,
  };
  if (variant === "pill") {
    return (
      <View {...a11y} className="flex-row items-center gap-1 rounded-lg bg-ink px-2.5 py-1">
        <Star size={13} color="#fff" />
        <Text className="text-[15px] font-bold text-white">{label}</Text>
      </View>
    );
  }
  return (
    <View {...a11y} className="flex-row items-center gap-1">
      <Star size={14} color="#EE5A24" />
      <Text className="text-[15px] font-bold text-ink">{label}</Text>
    </View>
  );
}
