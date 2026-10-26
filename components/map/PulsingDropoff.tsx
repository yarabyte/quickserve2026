import { useEffect } from "react";
import { View } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Path } from "react-native-svg";

const SIZE = 64;
const PIN = 40;
const RING = 60;

export function PulsingDropoff({ color = "#0F4C5C" }: { color?: string }) {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withRepeat(
      withTiming(1, { duration: 2000, easing: Easing.out(Easing.quad) }),
      -1,
      false
    );
    return () => cancelAnimation(progress);
  }, [progress]);

  const ring = useAnimatedStyle(() => ({
    opacity: 0.35 * (1 - progress.value),
    transform: [{ scale: 0.33 + 0.67 * progress.value }],
  }));

  return (
    <View
      pointerEvents="none"
      style={{ width: SIZE, height: SIZE, alignItems: "center", justifyContent: "flex-end" }}
    >
      <Animated.View
        style={[
          {
            position: "absolute",
            bottom: 2,
            width: RING,
            height: RING,
            borderRadius: RING / 2,
            backgroundColor: color,
          },
          ring,
        ]}
      />
      <Svg width={PIN} height={PIN} viewBox="0 0 24 24">
        <Path
          d="M12 1.5a7.5 7.5 0 0 0-7.5 7.5c0 5.4 7.5 13.5 7.5 13.5s7.5-8.1 7.5-13.5A7.5 7.5 0 0 0 12 1.5Z"
          fill={color}
          stroke="#FFFFFF"
          strokeWidth={1.6}
        />
        <Circle cx={12} cy={9} r={2.8} fill="#FFFFFF" />
      </Svg>
    </View>
  );
}
