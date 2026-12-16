import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ChevronLeft, Logo } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/TextField";
import {
  getErrorMessage,
  routeForRole,
  useAuth,
} from "@/context/AuthContext";
import { APP_DISPLAY_NAME } from "@/lib/appVariant";
import { authRoutes } from "@/lib/auth/appRoutes";
import { ApiError, secondsUntil } from "@/lib/api/client";

function formatCountdown(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export default function VerifyOtp() {
  const { pendingSignup, verifySignup, resendSignupOtp } = useAuth();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(30);
  const [debugHint, setDebugHint] = useState(__DEV__ ? pendingSignup?.debugCode : undefined);

  useEffect(() => {
    if (!pendingSignup) {
      router.replace(authRoutes().signup as never);
    } else {
      setDebugHint(__DEV__ ? pendingSignup.debugCode : undefined);
    }
  }, [pendingSignup]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(t);
  }, [cooldown]);

  const submit = async () => {
    const trimmed = code.replace(/\D/g, "");
    if (trimmed.length !== 6) {
      setError("Saisissez le code à 6 chiffres.");
      return;
    }
    setError("");
    setLoading(true);
    try {
      const session = await verifySignup(trimmed);
      router.replace(routeForRole(session.role) as never);
    } catch (err) {
      setError(getErrorMessage(err));
      if (err instanceof ApiError && err.problem.code === "verification_invalid") {
        setCooldown(0);
      }
    } finally {
      setLoading(false);
    }
  };

  const resend = async () => {
    if (cooldown > 0 || resending) return;
    setError("");
    setResending(true);
    try {
      const pending = await resendSignupOtp();
      setDebugHint(__DEV__ ? pending.debugCode : undefined);
      setCooldown(30);
      setCode("");
    } catch (err) {
      setError(getErrorMessage(err));
      if (err instanceof ApiError) {
        if (
          err.problem.code === "otp_rate_limited" ||
          err.problem.code === "rate_limited"
        ) {
          setCooldown(secondsUntil(err.problem.lockedUntil) || 15 * 60);
        }
      }
    } finally {
      setResending(false);
    }
  };

  const channelLabel =
    pendingSignup?.channel === "phone" ? "SMS" : "e-mail";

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
              Vérifiez votre compte
            </Text>
            <Text className="mb-5 px-2 text-[16px] leading-[1.4] text-white/75">
              Entre le code à 6 chiffres reçu par {channelLabel}.
            </Text>

            <View className="rounded-[22px] bg-cream-card px-5 pb-6 pt-5">
              <TextField
                label="Code de vérification"
                placeholder="000000"
                value={code}
                onChangeText={(v) => {
                  setCode(v.replace(/\D/g, "").slice(0, 6));
                  if (error) setError("");
                }}
                keyboardType="number-pad"
                autoComplete="one-time-code"
                error={error || undefined}
              />

              {pendingSignup?.supportCode ? (
                <Text className="mt-2 text-[15px] font-bold text-ink">
                  Votre code support : {pendingSignup.supportCode}
                </Text>
              ) : null}

              {__DEV__ && debugHint ? (
                <Text className="mt-2 text-[14px] font-semibold text-ink-faint">
                  QA · code debug : {debugHint}
                </Text>
              ) : null}

              <View className="mt-5">
                <Button label="Valider" onPress={submit} loading={loading} />
              </View>

              <Text
                onPress={resend}
                className={`mt-5 text-center text-[16px] font-bold ${
                  cooldown > 0 ? "text-ink-faint" : "text-brand"
                }`}
              >
                {resending
                  ? "Envoi…"
                  : cooldown > 0
                    ? `Renvoyer le code (${formatCountdown(cooldown)})`
                    : "Renvoyer le code"}
              </Text>
            </View>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}
