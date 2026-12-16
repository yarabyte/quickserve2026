import { useEffect } from "react";
import { View } from "react-native";
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

const DOT = 5;

function Dot({ index, color, still }: { index: number; color: string; still: boolean }) {
  const opacity = useSharedValue(still ? 0.6 : 0.25);

  useEffect(() => {
    if (still) return;
    opacity.value = withDelay(
      index * 180,
      withRepeat(
        withSequence(
          withTiming(1, { duration: 360 }),
          withTiming(0.25, { duration: 360 })
        ),
        -1,
        false
      )
    );
    return () => cancelAnimation(opacity);
  }, [index, opacity, still]);

  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <Animated.View
      style={[
        { width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: color, marginLeft: 3 },
        style,
      ]}
    />
  );
}

/** Trois points qui s'allument tour à tour : « ça avance, ça n'est pas figé ». */
export function AnimatedDots({ color = "#8C8279" }: { color?: string }) {
  const reduced = useReducedMotion();
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{ flexDirection: "row", alignItems: "center" }}
    >
      {[0, 1, 2].map((i) => (
        <Dot key={i} index={i} color={color} still={reduced} />
      ))}
    </View>
  );
}
