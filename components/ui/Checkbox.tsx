import React from "react";
import { Pressable, Text, View } from "react-native";

export function Checkbox({
  checked,
  onToggle,
  label,
}: {
  checked: boolean;
  onToggle: () => void;
  label: React.ReactNode;
}) {
  return (
    <Pressable onPress={onToggle} className="flex-row items-start gap-2.5">
      <View
        className={`mt-0.5 h-5 w-5 items-center justify-center rounded-md border-[1.5px] ${
          checked ? "border-brand bg-brand" : "border-cream-borderStrong bg-white"
        }`}
      >
        {checked ? <Text className="text-[14px] font-extrabold text-white">✓</Text> : null}
      </View>
      <Text className="flex-1 text-[15px] leading-[1.4] text-ink-soft">{label}</Text>
    </Pressable>
  );
}
