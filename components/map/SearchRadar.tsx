import { useEffect } from "react";
import { View } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { Bike } from "@/components/icons";

const SIZE = 240;
const LOOP_MS = 2800;
const RINGS = [0, 900, 1800];

function Ring({ delay, color, still }: { delay: number; color: string; still: boolean }) {
  const progress = useSharedValue(still ? 0.5 : 0);

  useEffect(() => {
    if (still) return;
    progress.value = withDelay(
      delay,
      withRepeat(
        withTiming(1, { duration: LOOP_MS, easing: Easing.out(Easing.cubic) }),
        -1,
        false
      )
    );
    return () => cancelAnimation(progress);
  }, [delay, progress, still]);

  const style = useAnimatedStyle(() => ({
    opacity: 0.38 * (1 - progress.value),
    transform: [{ scale: 0.18 + 0.82 * progress.value }],
  }));

  return (
    <Animated.View
      style={[
        {
          position: "absolute",
          width: SIZE,
          height: SIZE,
          borderRadius: SIZE / 2,
          borderWidth: 2,
          borderColor: color,
          backgroundColor: color + "22",
        },
        style,
      ]}
    />
  );
}

/**
 * Ondes qui partent de l'adresse de livraison pendant que l'app attend le
 * restaurant ou un livreur. Posée au centre de la zone visible de la carte,
 * sans capter les gestes.
 */
export function SearchRadar({
  top,
  bottom,
  color = "#EE5A24",
  withIcon = false,
}: {
  top: number;
  bottom: number;
  color?: string;
  /** Une pastille au centre quand aucune carte n'affiche d'épingle. */
  withIcon?: boolean;
}) {
  const reduced = useReducedMotion();
  return (
    <View
      pointerEvents="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top,
        bottom,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {RINGS.map((delay) => (
        <Ring key={delay} delay={delay} color={color} still={reduced} />
      ))}
      {withIcon ? (
        <View
          style={{
            width: 56,
            height: 56,
            borderRadius: 28,
            backgroundColor: "#FFFFFF",
            alignItems: "center",
            justifyContent: "center",
            shadowColor: "#000",
            shadowOpacity: 0.18,
            shadowRadius: 8,
            shadowOffset: { width: 0, height: 3 },
            elevation: 4,
          }}
        >
          <Bike size={28} color={color} />
        </View>
      ) : null}
    </View>
  );
}
