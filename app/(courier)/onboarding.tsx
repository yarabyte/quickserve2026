import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Logo } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { authRoutes } from "@/lib/auth/appRoutes";

export default function CourierOnboarding() {
  const routes = authRoutes();

  return (
    <View className="flex-1 bg-night-bg">
      <Image
        source={{
          uri: "https://images.unsplash.com/photo-1617347454431-4a4d3111c0a8?fm=jpg&q=70&w=1200&auto=format&fit=crop",
        }}
        style={{ position: "absolute", inset: 0 }}
        contentFit="cover"
      />
      <LinearGradient
        colors={[
          "rgba(23,18,14,0.45)",
          "rgba(23,18,14,0.15)",
          "rgba(23,18,14,0.55)",
          "rgba(23,18,14,0.96)",
        ]}
        locations={[0, 0.28, 0.52, 1]}
        style={{ position: "absolute", inset: 0 }}
      />
      <SafeAreaView className="flex-1" edges={["top", "bottom"]}>
        <View className="flex-row items-center gap-2.5 px-7 pt-2">
          <View className="h-[38px] w-[38px] items-center justify-center rounded-[11px] bg-brand">
            <Logo size={21} />
          </View>
          <Text className="text-[19px] font-extrabold tracking-tight text-white">
            Quick Serve Coursier
          </Text>
        </View>

        <View className="flex-1" />

        <View className="px-7 pb-8">
          <View className="mb-4 self-start rounded-full bg-brand/90 px-3 py-1.5">
            <Text className="text-[12px] font-bold tracking-wide text-white">
              LIVRE ET GAGNE
            </Text>
          </View>
          <Text className="mb-3 text-[34px] font-extrabold leading-[1.08] tracking-tight text-white">
            Tes courses, ton rythme.
          </Text>
          <Text className="mb-6 text-[15px] leading-[1.5] text-white/80">
            Passe en ligne, accepte les offres autour de toi et encaisse en XAF.
          </Text>
          <View className="gap-2.5">
            <Button
              label="Créer un compte livreur"
              onPress={() => router.push(routes.signup as never)}
              variant="primary"
            />
            <Button
              label="Se connecter"
              onPress={() => router.push(routes.login as never)}
              variant="nightOutline"
            />
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}
