import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Logo } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { APP_DISPLAY_NAME } from "@/lib/appVariant";
import { authRoutes } from "@/lib/auth/appRoutes";

export default function Onboarding() {
  const goToSignup = () => router.push(authRoutes().signup as never);
  const goToLogin = () => router.push(authRoutes().login as never);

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
          "rgba(14,12,11,0.35)",
          "rgba(14,12,11,0)",
          "rgba(14,12,11,0.15)",
          "rgba(14,12,11,0.94)",
        ]}
        locations={[0, 0.26, 0.52, 1]}
        style={{ position: "absolute", inset: 0 }}
      />
      <SafeAreaView className="flex-1" edges={["top", "bottom"]}>
        <View className="flex-row items-center gap-2.5 px-7 pt-2">
          <View className="h-[38px] w-[38px] items-center justify-center rounded-[11px] bg-brand">
            <Logo size={21} />
          </View>
          <Text className="text-[20px] font-extrabold tracking-tight text-white">
            {APP_DISPLAY_NAME}
          </Text>
        </View>

        <View className="flex-1" />

        <View className="px-7 pb-8">
          <View className="mb-4 self-start rounded-full bg-brand/90 px-3 py-1.5">
            <Text className="text-[14px] font-bold tracking-wide text-white">
              LIVRÉ EN 25 MIN
            </Text>
          </View>
          <Text className="mb-3 text-[34px] font-extrabold leading-[1.08] tracking-tight text-white">
            Le meilleur de la street food, livré chaud.
          </Text>
          <Text className="mb-6 text-[16px] leading-[1.5] text-white/80">
            Des centaines de restos près de chez vous, commandés en quelques
            secondes.
          </Text>
          <View className="gap-2.5">
            <Button label="Créer un compte" onPress={goToSignup} variant="primary" />
            <Button label="Se connecter" onPress={goToLogin} variant="secondary" />
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}
