import { useEffect } from "react";
import { View } from "react-native";
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

const BRAND = "#EE5A24";
const IDLE = "#E9E2D6";

function CurrentSegment({ still }: { still: boolean }) {
  const opacity = useSharedValue(still ? 0.7 : 0.35);

  useEffect(() => {
    if (still) return;
    opacity.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 700 }),
        withTiming(0.35, { duration: 700 })
      ),
      -1,
      false
    );
    return () => cancelAnimation(opacity);
  }, [opacity, still]);

  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <Animated.View
      style={[{ flex: 1, height: 5, borderRadius: 3, backgroundColor: BRAND }, style]}
    />
  );
}

/**
 * Avancement de la commande. Les étapes terminées sont pleines, l'étape en
 * cours respire tant que la commande n'est pas livrée. Lu à voix haute comme
 * « étape 3 sur 6 » : l'avancement ne dépend pas de la couleur.
 */
export function StepProgress({
  total,
  step,
  finished,
}: {
  total: number;
  /** Nombre d'étapes terminées. */
  step: number;
  finished: boolean;
}) {
  const reduced = useReducedMotion();
  const done = finished ? total : Math.min(Math.max(step, 0), total);
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Avancement de la commande"
      accessibilityValue={{ min: 0, max: total, now: done, text: `Étape ${done} sur ${total}` }}
      style={{ flexDirection: "row", gap: 6 }}
    >
      {Array.from({ length: total }).map((_, i) => {
        if (i < done) {
          return (
            <View
              key={i}
              style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: BRAND }}
            />
          );
        }
        if (i === done && !finished) return <CurrentSegment key={i} still={reduced} />;
        return (
          <View key={i} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: IDLE }} />
        );
      })}
    </View>
  );
}
