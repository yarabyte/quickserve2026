import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ChevronLeft, Lock, Logo, Mail, Phone } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/TextField";
import { getErrorMessage, routeForRole, useAuth } from "@/context/AuthContext";
import { APP_DISPLAY_NAME } from "@/lib/appVariant";
import { authRoutes } from "@/lib/auth/appRoutes";
import { ApiError, secondsUntil } from "@/lib/api/client";

function formatCountdown(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export default function Login() {
  const { login } = useAuth();
  const params = useLocalSearchParams<{ identifier?: string }>();
  const [identifier, setIdentifier] = useState(
    typeof params.identifier === "string" ? params.identifier : ""
  );
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [lockedSec, setLockedSec] = useState(0);

  useEffect(() => {
    if (lockedSec <= 0) return;
    const t = setInterval(() => setLockedSec((v) => Math.max(0, v - 1)), 1000);
    return () => clearInterval(t);
  }, [lockedSec]);

  const submit = async () => {
    if (lockedSec > 0) return;
    if (!identifier.trim() || !password.trim()) {
      setError("Renseignez votre e-mail ou téléphone et votre mot de passe.");
      return;
    }
    setError("");
    setLoading(true);
    try {
      const session = await login(identifier, password);
      router.replace(routeForRole(session.role) as never);
    } catch (err) {
      setError(getErrorMessage(err));
      if (err instanceof ApiError) {
        if (err.problem.code === "account_locked" && err.problem.lockedUntil) {
          setLockedSec(secondsUntil(err.problem.lockedUntil) || 15 * 60);
        }
        if (err.problem.code === "account_suspended") {
          setError(
            err.problem.userMessage ||
              "Compte suspendu. Contactez le support Quick Serve."
          );
        }
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <View className="flex-1 bg-ink">
      <Image
        source={{
          uri: "https://images.unsplash.com/photo-1603508102983-99b101395d1a?fm=jpg&q=70&w=1200&auto=format&fit=crop",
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
              Bon retour !
            </Text>
            <Text className="mb-5 px-2 text-[16px] leading-[1.4] text-white/75">
              Connectez-vous avec votre e-mail ou votre téléphone.
            </Text>

            <View className="rounded-[22px] bg-cream-card px-5 pb-6 pt-5">
              <ScrollView
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                bounces={false}
              >
                <View className="gap-3.5">
                  <TextField
                    label="E-mail ou téléphone"
                    icon={
                      identifier.includes("@") ? (
                        <Mail size={20} />
                      ) : (
                        <Phone size={20} color="#EE5A24" />
                      )
                    }
                    placeholder="vous@exemple.com ou +237…"
                    value={identifier}
                    onChangeText={(v) => {
                      setIdentifier(v);
                      if (error) setError("");
                    }}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    autoComplete="username"
                  />
                  <TextField
                    label="Mot de passe"
                    icon={<Lock size={20} />}
                    placeholder="••••••••••••"
                    value={password}
                    onChangeText={(v) => {
                      setPassword(v);
                      if (error) setError("");
                    }}
                    secureTextEntry
                    autoComplete="password"
                    error={error || undefined}
                  />
                </View>

                {lockedSec > 0 ? (
                  <Text className="mt-2 text-[15px] font-semibold text-brand">
                    Compte verrouillé · réessaie dans {formatCountdown(lockedSec)}
                  </Text>
                ) : null}

                <Text
                  onPress={() =>
                    router.push(authRoutes().forgotPassword as never)
                  }
                  className="mb-5 mt-3 text-right text-[15px] font-bold text-brand"
                >
                  Mot de passe oublié ?
                </Text>

                <Button
                  label="Se connecter"
                  onPress={submit}
                  loading={loading}
                  disabled={lockedSec > 0}
                />

                <Text
                  onPress={() => router.replace(authRoutes().signup as never)}
                  className="mt-5 text-center text-[16px] text-ink-muted"
                >
                  Pas encore de compte ?{" "}
                  <Text className="font-bold text-ink">Créer un compte</Text>
                </Text>
              </ScrollView>
            </View>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}
