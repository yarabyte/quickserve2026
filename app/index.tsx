import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import { Logo } from "@/components/icons";
import { useAuth, routeForRole } from "@/context/AuthContext";
import { APP_DISPLAY_NAME } from "@/lib/appVariant";
import { authRoutes } from "@/lib/auth/appRoutes";

const SPLASH_IMAGES = [
  {
    uri: "https://images.unsplash.com/photo-1603508102983-99b101395d1a?fm=jpg&q=70&w=1200&auto=format&fit=crop",
    label: "Burgers",
  },
  {
    uri: "https://images.unsplash.com/photo-1648437595587-e6a8b0cdf1f9?fm=jpg&q=70&w=1200&auto=format&fit=crop",
    label: "Tacos",
  },
  {
    uri: "https://images.unsplash.com/photo-1636907229111-a8ac768fe6c9?fm=jpg&q=70&w=1200&auto=format&fit=crop",
    label: "Street food",
  },
] as const;

const SLIDE_MS = 2200;

function SplashSlide({
  uri,
  active,
}: {
  uri: string;
  active: boolean;
}) {
  const opacity = useSharedValue(active ? 1 : 0);

  useEffect(() => {
    opacity.value = withTiming(active ? 1 : 0, {
      duration: 700,
      easing: Easing.inOut(Easing.quad),
    });
  }, [active, opacity]);

  const style = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <Animated.View style={[{ position: "absolute", inset: 0 }, style]}>
      <Image source={{ uri }} style={{ flex: 1 }} contentFit="cover" />
    </Animated.View>
  );
}

export default function Splash() {
  const { session, bootstrapping } = useAuth();
  const [index, setIndex] = useState(0);
  const brandOpacity = useSharedValue(0);
  const brandY = useSharedValue(16);

  useEffect(() => {
    if (bootstrapping) return;

    brandOpacity.value = withDelay(200, withTiming(1, { duration: 500 }));
    brandY.value = withDelay(
      200,
      withTiming(0, { duration: 500, easing: Easing.out(Easing.cubic) })
    );

    if (session) {
      const t = setTimeout(() => {
        router.replace(routeForRole(session.role) as never);
      }, 900);
      return () => clearTimeout(t);
    }

    const slideTimer = setInterval(() => {
      setIndex((prev) => Math.min(prev + 1, SPLASH_IMAGES.length - 1));
    }, SLIDE_MS);

    const goTimer = setTimeout(() => {
      router.replace(authRoutes().onboarding as never);
    }, SLIDE_MS * SPLASH_IMAGES.length + 600);

    return () => {
      clearInterval(slideTimer);
      clearTimeout(goTimer);
    };
  }, [bootstrapping, session, brandOpacity, brandY]);

  const brandStyle = useAnimatedStyle(() => ({
    opacity: brandOpacity.value,
    transform: [{ translateY: brandY.value }],
  }));

  return (
    <View className="flex-1 bg-ink">
      {SPLASH_IMAGES.map((img, i) => (
        <SplashSlide key={img.uri} uri={img.uri} active={i === index} />
      ))}

      <LinearGradient
        colors={[
          "rgba(14,12,11,0.55)",
          "rgba(14,12,11,0.15)",
          "rgba(14,12,11,0.35)",
          "rgba(14,12,11,0.92)",
        ]}
        locations={[0, 0.28, 0.55, 1]}
        style={{ position: "absolute", inset: 0 }}
      />

      <SafeAreaView className="flex-1" edges={["top", "bottom"]}>
        <View className="flex-1 items-center justify-end px-7 pb-10">
          <Animated.View style={brandStyle} className="mb-8 items-center">
            <View className="mb-4 h-[64px] w-[64px] items-center justify-center rounded-[18px] bg-brand">
              <Logo size={34} />
            </View>
            <Text className="text-[34px] font-extrabold tracking-tight text-white">
              {APP_DISPLAY_NAME}
            </Text>
            <Text className="mt-2 text-[15px] font-semibold text-white/80">
              {SPLASH_IMAGES[index].label} · livré chaud
            </Text>
          </Animated.View>

          <View className="flex-row items-center gap-2">
            {SPLASH_IMAGES.map((img, i) => (
              <View
                key={img.uri}
                className={`h-1.5 rounded-full ${
                  i === index ? "w-6 bg-brand" : "w-1.5 bg-white/40"
                }`}
              />
            ))}
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}
