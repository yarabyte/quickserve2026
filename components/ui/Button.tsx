import React from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";

type Variant =
  | "primary"
  | "secondary"
  | "outline"
  | "success"
  | "dark"
  | "night"
  | "nightOutline"
  | "ghost";

const VARIANT_STYLES: Record<
  Variant,
  { bg: string; text: string; border?: string }
> = {
  primary: { bg: "bg-brand active:bg-brand-dark", text: "text-white" },
  secondary: { bg: "bg-white active:bg-cream-bg", text: "text-ink" },
  outline: {
    bg: "bg-white active:bg-brand-tint",
    text: "text-brand",
    border: "border-[1.5px] border-brand",
  },
  success: { bg: "bg-success active:opacity-90", text: "text-white" },
  dark: { bg: "bg-ink active:bg-ink-soft", text: "text-white" },
  night: {
    bg: "bg-night-card active:bg-night-well",
    text: "text-cloud",
    border: "border border-night-border",
  },
  nightOutline: {
    bg: "bg-transparent active:bg-night-card",
    text: "text-brand",
    border: "border-[1.5px] border-brand/50",
  },
  ghost: {
    bg: "bg-transparent active:opacity-70",
    text: "text-cloud-muted",
  },
};

export function Button({
  label,
  onPress,
  variant = "primary",
  icon,
  loading = false,
  disabled = false,
  size = "lg",
  className = "",
}: {
  label: string;
  onPress?: () => void;
  variant?: Variant;
  icon?: React.ReactNode;
  loading?: boolean;
  disabled?: boolean;
  size?: "lg" | "md";
  className?: string;
}) {
  const styles = VARIANT_STYLES[variant];
  const height = size === "lg" ? "h-[54px]" : "h-11";
  const spinnerLight =
    variant === "primary" ||
    variant === "dark" ||
    variant === "success" ||
    variant === "night";

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      className={`${height} rounded-2xl ${styles.bg} ${styles.border ?? ""} flex-row items-center justify-center gap-2 px-4 ${disabled ? "opacity-50" : ""} ${className}`}
    >
      {loading ? (
        <ActivityIndicator color={spinnerLight ? "#fff" : "#EE5A24"} />
      ) : (
        <>
          {icon ? <View>{icon}</View> : null}
          <Text className={`font-bold text-[16px] ${styles.text}`}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}
