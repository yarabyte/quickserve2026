import { router } from "expo-router";
import { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Gift } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/TextField";
import { useProfile } from "@/context/ProfileContext";

export default function PromoCode() {
  const { applyPromoCode, appliedPromo, clearPromo } = useProfile();
  const [code, setCode] = useState(appliedPromo?.code ?? "");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const submit = () => {
    const result = applyPromoCode(code);
    if (!result.ok) {
      setSuccess("");
      setError(result.message);
      return;
    }
    setError("");
    setSuccess(result.message);
    setTimeout(() => router.back(), 450);
  };

  return (
    <SafeAreaView className="flex-1 bg-cream-bg" edges={["top", "bottom"]}>
      <View className="flex-row items-center justify-between px-[22px] pb-2 pt-3">
        <Text className="text-[21px] font-extrabold tracking-tight text-ink">
          Code promo
        </Text>
        <Pressable onPress={() => router.back()} hitSlop={8}>
          <Text className="text-[16px] font-bold text-brand">Fermer</Text>
        </Pressable>
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        className="flex-1 px-[22px] pt-4"
      >
        <View className="mb-5 items-center rounded-[22px] border border-cream-border bg-white p-5">
          <View className="mb-3 h-14 w-14 items-center justify-center rounded-full bg-brand-tint">
            <Gift size={26} />
          </View>
          <Text className="text-center text-[16px] font-medium text-ink-muted">
            Le code est validé au moment du devis. S’il est invalide ou
            épuisé, il sera retiré automatiquement.
          </Text>
        </View>

        <TextField
          label="Votre code"
          icon={<Gift size={20} />}
          placeholder="Code promo"
          value={code}
          onChangeText={(v) => {
            setCode(v);
            setError("");
            setSuccess("");
          }}
          autoCapitalize="characters"
          autoCorrect={false}
        />

        {error ? (
          <Text className="mt-3 text-[15px] font-semibold text-red-500">{error}</Text>
        ) : null}
        {success ? (
          <Text className="mt-3 text-[15px] font-semibold text-success">{success}</Text>
        ) : null}

        {appliedPromo ? (
          <Pressable onPress={clearPromo} className="mt-4">
            <Text className="text-center text-[15px] font-bold text-ink-muted">
              Retirer le code {appliedPromo.code}
            </Text>
          </Pressable>
        ) : null}

        <View className="mt-6">
          <Button label="Appliquer" onPress={submit} />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
