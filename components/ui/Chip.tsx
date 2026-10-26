import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

export function Chip({
  label,
  selected = false,
  onPress,
  tone = "default",
  icon,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  tone?: "default" | "accent" | "night";
  icon?: React.ReactNode;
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
        : "#A99C89"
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
    fontSize: 13,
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
    backgroundColor: "#241D16",
    borderColor: "#34291F",
  },
});
