import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors } from "@/lib/design/tokens";

export function Chip({
  label,
  selected = false,
  onPress,
  tone = "default",
  icon,
  accessibilityRole = "button",
  accessibilityLabel,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  tone?: "default" | "accent" | "night";
  icon?: React.ReactNode;
  /**
   * "button" (default) for filters/toggles, "radio" for single-choice groups,
   * "checkbox" for multi-choice groups.
   */
  accessibilityRole?: "button" | "radio" | "checkbox";
  /** Defaults to `label`. */
  accessibilityLabel?: string;
}) {
  const palette =
    tone === "night"
      ? selected
        ? styles.nightSelected
        : styles.nightIdle
      : tone === "accent"
        ? selected
          ? styles.accentSelected
          : styles.creamIdle
        : selected
          ? styles.inkSelected
          : styles.creamIdle;

  const textColor =
    tone === "night"
      ? selected
        ? "#FFFFFF"
        : colors.cloudMuted
      : tone === "accent"
        ? selected
          ? "#C9410F"
          : "#4A423B"
        : selected
          ? "#FFFFFF"
          : "#4A423B";

  return (
    <Pressable
      onPress={onPress}
      style={[styles.base, palette]}
      // Visual height is ~40pt; extend to a >=44pt touch target.
      hitSlop={{ top: 3, bottom: 3 }}
      // A chip without onPress is display-only: keep it out of the "button" role.
      accessibilityRole={onPress ? accessibilityRole : undefined}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={
        accessibilityRole === "button"
          ? { selected }
          : accessibilityRole === "radio"
            ? { selected, checked: selected }
            : { checked: selected }
      }
      className="active:opacity-80"
    >
      {icon ? <View style={styles.icon}>{icon}</View> : null}
      <Text
        style={[
          styles.label,
          { color: textColor, fontWeight: selected ? "700" : "600" },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderWidth: 1,
  },
  icon: {
    marginRight: 0,
  },
  label: {
    fontSize: 15,
    includeFontPadding: false,
  },
  inkSelected: {
    backgroundColor: "#211C18",
    borderColor: "#211C18",
  },
  creamIdle: {
    backgroundColor: "#FFFFFF",
    borderColor: "#EFE7DC",
  },
  accentSelected: {
    backgroundColor: "#FCE9E1",
    borderColor: "#EE5A24",
  },
  nightSelected: {
    backgroundColor: "#EE5A24",
    borderColor: "#EE5A24",
  },
  nightIdle: {
    backgroundColor: colors.nightCard,
    borderColor: colors.nightBorder,
  },
});
