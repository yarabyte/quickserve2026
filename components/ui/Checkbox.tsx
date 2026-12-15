import React from "react";
import { Pressable, Text, View } from "react-native";

export function Checkbox({
  checked,
  onToggle,
  label,
  accessibilityLabel,
}: {
  checked: boolean;
  onToggle: () => void;
  label: React.ReactNode;
  /** Needed only when `label` is not a plain string (otherwise the label text is read). */
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      onPress={onToggle}
      // The row is at least 20pt (box) tall; extend the target towards 44pt.
      hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
      accessibilityRole="checkbox"
      accessibilityLabel={
        accessibilityLabel ?? (typeof label === "string" ? label : undefined)
      }
      accessibilityState={{ checked }}
      className="flex-row items-start gap-2.5"
    >
      <View
        // Decorative: the checked state is exposed through accessibilityState.
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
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
