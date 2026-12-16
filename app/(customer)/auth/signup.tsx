import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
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
import {
  ChevronLeft,
  Lock,
  Logo,
  Mail,
  Phone,
  User,
} from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { TextField } from "@/components/ui/TextField";
import { getErrorMessage, useAuth } from "@/context/AuthContext";
import { APP_DISPLAY_NAME, isCourierApp } from "@/lib/appVariant";
import { authRoutes } from "@/lib/auth/appRoutes";
import { ApiError, secondsUntil } from "@/lib/api/client";
import type { CourierVehicle } from "@/lib/api/auth";
import type { AuthRole } from "@/lib/auth/tokenStorage";

const VEHICLES: { value: CourierVehicle; label: string }[] = [
  { value: "bicycle", label: "Vélo" },
  { value: "foot", label: "À pied" },
  { value: "scooter", label: "Scooter" },
  { value: "motorcycle", label: "Moto" },
  { value: "car", label: "Voiture" },
];

const ALL_ROLES: { value: AuthRole; label: string; hint: string }[] = [
  { value: "client", label: "Client", hint: "Commander" },
  { value: "restaurant", label: "Restaurant", hint: "Vendre" },
  { value: "courier", label: "Livreur", hint: "Livrer" },
];

const ROLES = isCourierApp
  ? ALL_ROLES.filter((r) => r.value === "courier")
  : ALL_ROLES.filter((r) => r.value !== "courier");

function formatCountdown(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export default function Signup() {
  const { signup } = useAuth();
  const [method, setMethod] = useState<"email" | "phone">("email");
  const [role, setRole] = useState<AuthRole>(
    isCourierApp ? "courier" : "client"
  );
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [vehicle, setVehicle] = useState<CourierVehicle>("motorcycle");
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [rateLimitSec, setRateLimitSec] = useState(0);

  useEffect(() => {
    if (rateLimitSec <= 0) return;
    const t = setInterval(() => setRateLimitSec((v) => Math.max(0, v - 1)), 1000);
    return () => clearInterval(t);
  }, [rateLimitSec]);

  const submit = async () => {
    if (rateLimitSec > 0) return;
    const displayName = name.trim().replace(/\s+/g, " ");
    if (displayName.length < 2 || displayName.length > 120) {
      setError("Le nom doit contenir entre 2 et 120 caractères.");
      return;
    }
    if (method === "email") {
      const trimmedEmail = email.trim();
      if (!trimmedEmail.includes("@") || trimmedEmail.length > 254) {
        setError("Adresse e-mail invalide.");
        return;
      }
    }
    if (method === "phone" && !phone.trim()) {
      setError("Indiquez votre numéro de téléphone.");
      return;
    }
    if (password.length < 12 || password.length > 128) {
      setError("Le mot de passe doit contenir entre 12 et 128 caractères.");
      return;
    }
    if (!accepted) {
      setError("Merci d’accepter les conditions d’utilisation.");
      return;
    }

    setError("");
    setLoading(true);
    try {
      await signup({
        method,
        email: method === "email" ? email.trim() : undefined,
        phone: method === "phone" ? phone : undefined,
        password,
        displayName,
        role,
        vehicle: role === "courier" ? vehicle : undefined,
      });
      router.push(authRoutes().verifyOtp as never);
    } catch (err) {
      setError(getErrorMessage(err));
      if (err instanceof ApiError) {
        if (
          (err.problem.code === "otp_rate_limited" ||
            err.problem.code === "rate_limited") &&
          err.problem.lockedUntil
        ) {
          setRateLimitSec(secondsUntil(err.problem.lockedUntil) || 15 * 60);
        }
        if (err.problem.code === "account_exists") {
          setError(
            "Ce numéro ou e-mail a déjà un compte. Un identifiant ne peut pas servir à un second rôle : connectez-vous ou créez un compte avec un autre numéro."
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
          uri: "https://images.unsplash.com/photo-1636907229111-a8ac768fe6c9?fm=jpg&q=70&w=1200&auto=format&fit=crop",
        }}
        style={{ position: "absolute", inset: 0 }}
        contentFit="cover"
      />
      <LinearGradient
        colors={[
          "rgba(14,12,11,0.5)",
          "rgba(14,12,11,0.18)",
          "rgba(14,12,11,0.55)",
          "rgba(14,12,11,0.94)",
        ]}
        locations={[0, 0.22, 0.48, 1]}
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

          <View className="flex-1 justify-end px-4 pb-4 pt-4">
            <Text className="mb-1.5 px-2 text-[32px] font-extrabold leading-[1.08] tracking-tight text-white">
              Créer un compte
            </Text>
            <Text className="mb-4 px-2 text-[16px] leading-[1.4] text-white/75">
              E-mail ou téléphone, puis vérification par code.
            </Text>

            <View className="max-h-[82%] overflow-hidden rounded-[22px] bg-cream-card">
              <ScrollView
                className="px-5"
                contentContainerStyle={{ paddingTop: 20, paddingBottom: 24 }}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                bounces={false}
              >
                {ROLES.length > 1 ? (
                  <>
                    <Text className="mb-2 text-[14px] font-bold uppercase tracking-wide text-ink-faint">
                      Je suis
                    </Text>
                    <View className="mb-4 flex-row gap-2">
                      {ROLES.map((r) => (
                        <Pressable
                          key={r.value}
                          onPress={() => setRole(r.value)}
                          className={`flex-1 rounded-xl border px-2 py-2.5 ${
                            role === r.value
                              ? "border-brand bg-brand-tint"
                              : "border-cream-border bg-white"
                          }`}
                        >
                          <Text
                            className={`text-center text-[15px] font-bold ${
                              role === r.value ? "text-brand" : "text-ink"
                            }`}
                          >
                            {r.label}
                          </Text>
                          <Text className="mt-0.5 text-center text-[13px] font-medium text-ink-muted">
                            {r.hint}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </>
                ) : (
                  <View className="mb-4 rounded-xl border border-brand bg-brand-tint px-3 py-2.5">
                    <Text className="text-center text-[15px] font-bold text-brand">
                      Compte livreur
                    </Text>
                    <Text className="mt-0.5 text-center text-[13px] font-medium text-ink-muted">
                      Inscription Quick Serve Coursier
                    </Text>
                  </View>
                )}

                {role === "courier" ? (
                  <View className="mb-4">
                    <Text className="mb-2 text-[14px] font-bold text-ink-muted">
                      VÉHICULE
                    </Text>
                    <View className="flex-row flex-wrap gap-2">
                      {VEHICLES.map((item) => (
                        <Pressable
                          key={item.value}
                          onPress={() => setVehicle(item.value)}
                          className={`rounded-full border px-3 py-1.5 ${
                            vehicle === item.value
                              ? "border-brand bg-brand-tint"
                              : "border-cream-border bg-white"
                          }`}
                        >
                          <Text
                            className={`text-[15px] font-bold ${
                              vehicle === item.value ? "text-brand" : "text-ink"
                            }`}
                          >
                            {item.label}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                    <Text className="mt-2 text-[13px] font-medium text-ink-muted">
                      Fixé à l’inscription. Pour en changer, contacte le support.
                    </Text>
                  </View>
                ) : null}

                <View className="mb-4 flex-row rounded-2xl bg-cream-bg p-1">
                  <Pressable
                    onPress={() => {
                      setMethod("email");
                      setError("");
                    }}
                    className={`flex-1 flex-row items-center justify-center gap-1.5 rounded-xl py-2.5 ${
                      method === "email" ? "bg-white" : ""
                    }`}
                  >
                    <Mail
                      size={16}
                      color={method === "email" ? "#EE5A24" : "#8C8279"}
                    />
                    <Text
                      className={`text-[16px] ${
                        method === "email"
                          ? "font-bold text-ink"
                          : "font-semibold text-ink-muted"
                      }`}
                    >
                      E-mail
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setMethod("phone");
                      setError("");
                    }}
                    className={`flex-1 flex-row items-center justify-center gap-1.5 rounded-xl py-2.5 ${
                      method === "phone" ? "bg-white" : ""
                    }`}
                  >
                    <Phone
                      size={16}
                      color={method === "phone" ? "#EE5A24" : "#8C8279"}
                    />
                    <Text
                      className={`text-[16px] ${
                        method === "phone"
                          ? "font-bold text-ink"
                          : "font-semibold text-ink-muted"
                      }`}
                    >
                      Téléphone
                    </Text>
                  </Pressable>
                </View>

                <View className="gap-3.5">
                  <TextField
                    label="Nom complet"
                    icon={<User size={20} color="#EE5A24" strokeWidth={2} />}
                    placeholder="Votre nom"
                    value={name}
                    onChangeText={(v) => {
                      setName(v);
                      if (error) setError("");
                    }}
                    autoComplete="name"
                  />
                  {method === "email" ? (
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
                    />
                  ) : (
                    <TextField
                      label="Téléphone"
                      icon={<Phone size={20} color="#EE5A24" />}
                      placeholder="+237 6XX XX XX XX"
                      value={phone}
                      onChangeText={(v) => {
                        setPhone(v);
                        if (error) setError("");
                      }}
                      keyboardType="phone-pad"
                      autoComplete="tel"
                    />
                  )}
                  <TextField
                    label="Mot de passe"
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
                </View>

                <View className="mt-4">
                  <Checkbox
                    checked={accepted}
                    onToggle={() => {
                      setAccepted((v) => !v);
                      if (error) setError("");
                    }}
                    label={
                      <>
                        J&apos;accepte les{" "}
                        <Text className="font-bold text-ink">
                          conditions d&apos;utilisation
                        </Text>{" "}
                        et la{" "}
                        <Text className="font-bold text-ink">
                          politique de confidentialité
                        </Text>
                        .
                      </>
                    }
                  />
                </View>

                {error ? (
                  <View className="mt-3">
                    <Text className="text-[14px] font-semibold text-red-500">
                      {error}
                    </Text>
                    {error.includes("déjà un compte") ? (
                      <Text
                        onPress={() =>
                          router.replace({
                            pathname: authRoutes().login,
                            params: {
                              identifier:
                                method === "phone" ? phone.trim() : email.trim(),
                            },
                          } as never)
                        }
                        className="mt-2 text-[15px] font-bold text-brand"
                      >
                        Se connecter avec cet identifiant
                      </Text>
                    ) : null}
                  </View>
                ) : null}

                {rateLimitSec > 0 ? (
                  <Text className="mt-2 text-[15px] font-semibold text-brand">
                    Trop de codes envoyés · réessaie dans{" "}
                    {formatCountdown(rateLimitSec)}
                  </Text>
                ) : null}

                <View className="mt-5">
                  <Button
                    label="Continuer"
                    onPress={submit}
                    loading={loading}
                    disabled={rateLimitSec > 0}
                  />
                </View>

                <Text
                  onPress={() => router.replace(authRoutes().login as never)}
                  className="mt-5 text-center text-[16px] text-ink-muted"
                >
                  Déjà membre ?{" "}
                  <Text className="font-bold text-ink">Se connecter</Text>
                </Text>
              </ScrollView>
            </View>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}
