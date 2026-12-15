import { router } from "expo-router";
import { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Lock } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { TextField } from "@/components/ui/TextField";
import { cardShadow } from "@/lib/shadows";

export default function ChangePassword() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const save = () => {
    if (!current.trim() || !next.trim() || !confirm.trim()) {
      setError("Merci de remplir tous les champs.");
      return;
    }
    if (next.length < 12 || next.length > 128) {
      setError("Le nouveau mot de passe doit contenir entre 12 et 128 caractères.");
      return;
    }
    if (next !== confirm) {
      setError("Les mots de passe ne correspondent pas.");
      return;
    }
    setError("");
    setSaving(true);
    setTimeout(() => {
      setSaving(false);
      router.back();
    }, 400);
  };

  return (
    <View className="flex-1 bg-cream-bg">
      <ScreenHeader title="Mot de passe" />

      <SafeAreaView className="flex-1" edges={["bottom"]}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          className="flex-1"
        >
          <ScrollView
            className="flex-1"
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: 22, paddingBottom: 28 }}
            showsVerticalScrollIndicator={false}
          >
            <View
              className="gap-3.5 rounded-[22px] border border-cream-border bg-white p-4"
              style={cardShadow}
            >
              <TextField
                label="Mot de passe actuel"
                icon={<Lock size={20} />}
                value={current}
                onChangeText={(v) => {
                  setCurrent(v);
                  if (error) setError("");
                }}
                secureTextEntry
                placeholder="••••••••"
                autoComplete="password"
              />
              <TextField
                label="Nouveau mot de passe"
                icon={<Lock size={20} />}
                value={next}
                onChangeText={(v) => {
                  setNext(v);
                  if (error) setError("");
                }}
                secureTextEntry
                placeholder="8 caractères minimum"
                autoComplete="password-new"
              />
              <TextField
                label="Confirmer"
                icon={<Lock size={20} />}
                value={confirm}
                onChangeText={(v) => {
                  setConfirm(v);
                  if (error) setError("");
                }}
                secureTextEntry
                placeholder="Répéter le mot de passe"
                autoComplete="password-new"
              />
            </View>
            {error ? (
              <Text className="mt-4 text-[15px] font-semibold text-red-500">{error}</Text>
            ) : null}
          </ScrollView>

          <View className="border-t border-cream-border bg-cream-card px-[22px] pb-3 pt-3.5">
            <Button label="Enregistrer" onPress={save} loading={saving} />
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}
