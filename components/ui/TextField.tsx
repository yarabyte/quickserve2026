import React, { useState } from "react";
import { Pressable, Text, TextInput, TextInputProps, View } from "react-native";
import { Eye, EyeOff } from "@/components/icons";

export function TextField({
  label,
  icon,
  secureTextEntry = false,
  error,
  containerClassName = "",
  ...inputProps
}: {
  label?: string;
  icon?: React.ReactNode;
  error?: string;
  containerClassName?: string;
} & TextInputProps) {
  const [hidden, setHidden] = useState(secureTextEntry);

  return (
    <View className={containerClassName}>
      {label ? (
        <Text className="mb-1.5 text-[13px] font-bold text-ink">{label}</Text>
      ) : null}
      <View
        className={`h-14 flex-row items-center gap-2.5 rounded-2xl border-[1.5px] bg-white px-4 ${
          error ? "border-red-400" : "border-cream-border"
        }`}
      >
        {icon ? <View>{icon}</View> : null}
        <TextInput
          placeholderTextColor="#A79C8D"
          secureTextEntry={hidden}
          className="flex-1 text-[15px] font-semibold text-ink"
          {...inputProps}
        />
        {secureTextEntry ? (
          <Pressable onPress={() => setHidden((v) => !v)} hitSlop={8}>
            {hidden ? <Eye size={20} /> : <EyeOff size={20} />}
          </Pressable>
        ) : null}
      </View>
      {error ? <Text className="mt-1.5 text-[12px] font-semibold text-red-500">{error}</Text> : null}
    </View>
  );
}
