import { router, usePathname } from "expo-router";
import { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useOrderTracking } from "@/context/OrderTrackingContext";

/**
 * In-app Dynamic Island stand-in when ActivityKit isn't available
 * (Expo Go, Android, web, or devices without a custom native build).
 * On a real iOS build with Live Activities, the system Dynamic Island is used instead.
 */
export function OrderDynamicIsland() {
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const { active, phase, lastOrder, usingNativeIsland, completeTracking } =
    useOrderTracking();

  const pulse = useSharedValue(1);

  useEffect(() => {
    pulse.value = withRepeat(
      withSequence(
        withTiming(1.04, { duration: 900, easing: Easing.inOut(Easing.ease) }),
        withTiming(1, { duration: 900, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      false
    );
  }, [pulse]);

  const islandStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: pulse.value }],
  }));

  const onTracking =
    pathname.includes("tracking") || pathname.endsWith("/tracking");

  // Native Live Activity already owns the real Dynamic Island / Lock Screen.
  if (!active || usingNativeIsland || onTracking) {
    return null;
  }

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { paddingTop: Math.max(insets.top - 2, 8) }]}
    >
      <Animated.View style={islandStyle}>
        <Pressable
          onPress={() =>
            router.push(
              lastOrder
                ? `/(customer)/tracking?id=${encodeURIComponent(lastOrder.orderId)}`
                : "/(customer)/tracking"
            )
          }
          onLongPress={completeTracking}
          accessibilityRole="button"
          accessibilityLabel={`Suivi commande, ${phase.status}, ${phase.etaMinutes} minutes`}
          style={styles.island}
        >
          <View style={styles.dot} />
          <Text style={styles.status} numberOfLines={1}>
            {phase.status}
          </Text>
          <Text style={styles.eta}>{phase.etaMinutes} min</Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 100,
    alignItems: "center",
  },
  island: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minWidth: 126,
    maxWidth: 220,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 22,
    backgroundColor: "#0E0C0B",
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#EE5A24",
  },
  status: {
    flexShrink: 1,
    color: "#F5EFE6",
    fontSize: 15,
    fontWeight: "700",
  },
  eta: {
    color: "#F79256",
    fontSize: 15,
    fontWeight: "800",
  },
});
