import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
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
import { ChevronLeft, Logo, Mail } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/TextField";
import { getErrorMessage } from "@/context/AuthContext";
import { APP_DISPLAY_NAME } from "@/lib/appVariant";
import { authRoutes } from "@/lib/auth/appRoutes";
import * as authApi from "@/lib/api/auth";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    const trimmed = email.trim();
    if (!trimmed.includes("@") || trimmed.length > 254) {
      setError("Adresse e-mail invalide.");
      return;
    }
    setError("");
    setLoading(true);
    try {
      const { data: res } = await authApi.passwordResetRequest(trimmed);
      router.push({
        pathname: authRoutes().resetConfirm,
        params: {
          email: trimmed,
          verificationId: res.verification_id,
        },
      });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <View className="flex-1 bg-ink">
      <Image
        source={{
          uri: "https://images.unsplash.com/photo-1648437595587-e6a8b0cdf1f9?fm=jpg&q=70&w=1200&auto=format&fit=crop",
        }}
        style={{ position: "absolute", inset: 0 }}
        contentFit="cover"
      />
      <LinearGradient
        colors={[
          "rgba(14,12,11,0.45)",
          "rgba(14,12,11,0.12)",
          "rgba(14,12,11,0.5)",
          "rgba(14,12,11,0.92)",
        ]}
        locations={[0, 0.3, 0.55, 1]}
        style={{ position: "absolute", inset: 0 }}
      />

      <SafeAreaView className="flex-1" edges={["top", "bottom"]}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          className="flex-1"
        >
          <View className="flex-row items-center justify-between px-[22px] pt-1">
            <Pressable
              onPress={() => router.back()}
              hitSlop={8}
              className="h-[38px] w-[38px] items-center justify-center rounded-full bg-white/90"
            >
              <ChevronLeft size={20} strokeWidth={2.4} />
            </Pressable>
            <View className="flex-row items-center gap-2">
              <View className="h-[32px] w-[32px] items-center justify-center rounded-[9px] bg-brand">
                <Logo size={18} />
              </View>
              <Text className="text-[17px] font-extrabold tracking-tight text-white">
                {APP_DISPLAY_NAME}
              </Text>
            </View>
            <View className="w-[38px]" />
          </View>

          <View className="flex-1 justify-end px-4 pb-4 pt-8">
            <Text className="mb-1.5 px-2 text-[34px] font-extrabold leading-[1.08] tracking-tight text-white">
              Mot de passe oublié ?
            </Text>
            <Text className="mb-5 px-2 text-[16px] leading-[1.4] text-white/75">
              Indiquez votre e-mail pour recevoir un code de réinitialisation.
            </Text>

            <View className="rounded-[22px] bg-cream-card px-5 pb-6 pt-5">
              <TextField
                label="E-mail"
                icon={<Mail size={20} />}
                placeholder="vous@exemple.com"
                value={email}
                onChangeText={(v) => {
                  setEmail(v);
                  if (error) setError("");
                }}
                autoCapitalize="none"
                keyboardType="email-address"
                autoComplete="email"
                error={error || undefined}
              />

              <View className="mt-5">
                <Button
                  label="Envoyer le code"
                  onPress={submit}
                  loading={loading}
                />
              </View>

              <Text
                onPress={() => router.back()}
                className="mt-5 text-center text-[16px] text-ink-muted"
              >
                Vous vous en souvenez ?{" "}
                <Text className="font-bold text-ink">Se connecter</Text>
              </Text>
            </View>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}
