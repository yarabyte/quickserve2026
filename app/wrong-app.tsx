import { router } from "expo-router";
import { Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Logo } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/context/AuthContext";
import { APP_DISPLAY_NAME, isCourierApp } from "@/lib/appVariant";
import { authRoutes } from "@/lib/auth/appRoutes";

export default function WrongApp() {
  const { session, logout } = useAuth();

  const otherApp = isCourierApp
    ? "Quick Serve (client / restaurant)"
    : "Quick Serve Coursier";

  const leave = async () => {
    await logout();
    router.replace(authRoutes().login as never);
  };

  return (
    <View className={`flex-1 ${isCourierApp ? "bg-night-bg" : "bg-cream-bg"}`}>
      <SafeAreaView className="flex-1 items-center justify-center px-8">
        <View className="mb-5 h-14 w-14 items-center justify-center rounded-[16px] bg-brand">
          <Logo size={30} />
        </View>
        <Text
          className={`mb-2 text-center text-[24px] font-extrabold ${
            isCourierApp ? "text-cloud" : "text-ink"
          }`}
        >
          Mauvais espace
        </Text>
        <Text
          className={`mb-8 text-center text-[16px] font-medium leading-5 ${
            isCourierApp ? "text-cloud-muted" : "text-ink-muted"
          }`}
        >
          Ce compte ({session?.role ?? "inconnu"}) n’appartient pas à{" "}
          {APP_DISPLAY_NAME}. Ouvre {otherApp} pour continuer.
        </Text>
        <Button
          label="Se déconnecter"
          onPress={() => void leave()}
          variant={isCourierApp ? "nightOutline" : "outline"}
          className="self-stretch"
        />
      </SafeAreaView>
    </View>
  );
}
