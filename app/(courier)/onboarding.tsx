import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { Pressable, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Logo } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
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
        <View
          accessible
          accessibilityRole="header"
          accessibilityLabel="Quick Serve Coursier"
          className="flex-row items-center gap-2.5 px-screen pt-2"
        >
          <View className="h-10 w-10 items-center justify-center rounded-chip bg-brand">
            <Logo size={21} />
          </View>
          <Text className="text-titleLg font-extrabold tracking-tight text-white">
            Quick Serve Coursier
          </Text>
        </View>

        <View className="flex-1" />

        <View className="px-screen pb-6">
          <Text className="mb-3 text-displayLg font-extrabold leading-[40px] tracking-tight text-white">
            Vos courses, votre rythme.
          </Text>
          <Text className="mb-7 text-bodyLg leading-6 text-white/80">
            Passez en ligne, acceptez les offres autour de vous et encaissez vos gains en XAF.
          </Text>
          <Button
            label="Créer un compte livreur"
            onPress={() => router.push(routes.signup as never)}
            variant="primary"
          />
          <Pressable
            onPress={() => router.push(routes.login as never)}
            accessibilityRole="button"
            accessibilityLabel="Se connecter"
            className="mt-2 min-h-[48px] items-center justify-center active:opacity-70"
          >
            <Text className="text-bodyLg font-bold text-white">
              Déjà un compte ? <Text className="text-brand">Se connecter</Text>
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </View>
  );
}
