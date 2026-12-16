import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ChevronLeft, Lock, Logo } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/TextField";
import { getErrorMessage } from "@/context/AuthContext";
import { APP_DISPLAY_NAME } from "@/lib/appVariant";
import { authRoutes } from "@/lib/auth/appRoutes";
import * as authApi from "@/lib/api/auth";

export default function ResetConfirm() {
  const params = useLocalSearchParams<{
    email?: string;
    verificationId?: string;
  }>();
  const email = typeof params.email === "string" ? params.email : "";
  const verificationId =
    typeof params.verificationId === "string" ? params.verificationId : "";

  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async () => {
    const trimmedCode = code.replace(/\D/g, "");
    if (!email || !verificationId) {
      setError("Session de réinitialisation invalide. Reprends depuis le début.");
      return;
    }
    if (trimmedCode.length !== 6) {
      setError("Saisissez le code à 6 chiffres reçu par e-mail.");
      return;
    }
    if (password.length < 12 || password.length > 128) {
      setError(
        "Le nouveau mot de passe doit contenir entre 12 et 128 caractères."
      );
      return;
    }
    if (password !== confirm) {
      setError("Les mots de passe ne correspondent pas.");
      return;
    }

    setError("");
    setLoading(true);
    try {
      await authApi.passwordResetConfirm({
        email,
        verificationId,
        code: trimmedCode,
        newPassword: password,
      });
      setDone(true);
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
            {done ? (
              <>
                <Text className="mb-1.5 px-2 text-[34px] font-extrabold leading-[1.08] tracking-tight text-white">
                  Mot de passe mis à jour
                </Text>
                <Text className="mb-5 px-2 text-[16px] leading-[1.4] text-white/75">
                  Connectez-vous avec votre nouveau mot de passe.
                </Text>
                <View className="rounded-[22px] bg-cream-card px-5 pb-6 pt-6">
                  <Button
                    label="Se connecter"
                    onPress={() => router.replace(authRoutes().login as never)}
                  />
                </View>
              </>
            ) : (
              <>
                <Text className="mb-1.5 px-2 text-[34px] font-extrabold leading-[1.08] tracking-tight text-white">
                  Nouveau mot de passe
                </Text>
                <Text className="mb-5 px-2 text-[16px] leading-[1.4] text-white/75">
                  Code envoyé à{" "}
                  <Text className="font-bold text-white">
                    {email || "votre e-mail"}
                  </Text>
                </Text>

                <View className="rounded-[22px] bg-cream-card px-5 pb-6 pt-5">
                  <ScrollView
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}
                    bounces={false}
                  >
                    <View className="gap-3.5">
                      <TextField
                        label="Code reçu"
                        placeholder="000000"
                        value={code}
                        onChangeText={(v) => {
                          setCode(v.replace(/\D/g, "").slice(0, 6));
                          if (error) setError("");
                        }}
                        keyboardType="number-pad"
                        autoComplete="one-time-code"
                      />
                      <TextField
                        label="Nouveau mot de passe"
                        icon={<Lock size={20} />}
                        placeholder="12 caractères minimum"
                        value={password}
                        onChangeText={(v) => {
                          setPassword(v);
                          if (error) setError("");
                        }}
                        secureTextEntry
                        autoComplete="password-new"
                      />
                      <TextField
                        label="Confirmer"
                        icon={<Lock size={20} />}
                        placeholder="••••••••••••"
                        value={confirm}
                        onChangeText={(v) => {
                          setConfirm(v);
                          if (error) setError("");
                        }}
                        secureTextEntry
                        autoComplete="password-new"
                        error={error || undefined}
                      />
                    </View>

                    <View className="mt-5">
                      <Button
                        label="Enregistrer"
                        onPress={submit}
                        loading={loading}
                      />
                    </View>
                  </ScrollView>
                </View>
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}
