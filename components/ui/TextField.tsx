import React, { useState } from "react";
import { Pressable, Text, TextInput, TextInputProps, View } from "react-native";
import { Eye, EyeOff } from "@/components/icons";

export function TextField({
  label,
  icon,
  secureTextEntry = false,
  error,
  containerClassName = "",
  accessibilityLabel,
  accessibilityHint,
  ...inputProps
}: {
  label?: string;
  icon?: React.ReactNode;
  error?: string;
  containerClassName?: string;
} & TextInputProps) {
  const [hidden, setHidden] = useState(secureTextEntry);

  // Screen readers do not associate the visible <Text> label with the input,
  // so the input carries the label itself (label, then placeholder as fallback).
  const inputLabel = accessibilityLabel ?? label ?? inputProps.placeholder;
  // The red border alone is not accessible: the error text is also part of the hint.
  const inputHint = error
    ? accessibilityHint
      ? `Erreur : ${error}. ${accessibilityHint}`
      : `Erreur : ${error}`
    : accessibilityHint;

  return (
    <View className={containerClassName}>
      {label ? (
        <Text
          // Read as the input's own accessibilityLabel; avoid announcing it twice.
          importantForAccessibility="no"
          accessibilityElementsHidden
          className="mb-1.5 text-[15px] font-bold text-ink"
        >
          {label}
        </Text>
      ) : null}
      <View
        className={`h-14 flex-row items-center gap-2.5 rounded-2xl border-[1.5px] bg-white px-4 ${
          error ? "border-red-400" : "border-cream-border"
        }`}
      >
        {icon ? (
          <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            {icon}
          </View>
        ) : null}
        <TextInput
          placeholderTextColor="#A79C8D"
          secureTextEntry={hidden}
          accessibilityLabel={inputLabel}
          accessibilityHint={inputHint}
          className="flex-1 text-[16px] font-semibold text-ink"
          {...inputProps}
        />
        {secureTextEntry ? (
          <Pressable
            onPress={() => setHidden((v) => !v)}
            // 20pt icon + 12pt slop on each side = 44pt touch target.
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel={hidden ? "Afficher le mot de passe" : "Masquer le mot de passe"}
          >
            {hidden ? <Eye size={20} /> : <EyeOff size={20} />}
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text
          accessibilityLiveRegion="polite"
          className="mt-1.5 text-[14px] font-semibold text-red-500"
        >
          {error}
        </Text>
      ) : null}
    </View>
  );
}
