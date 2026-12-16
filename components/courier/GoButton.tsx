import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useRef } from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { Text } from "@/components/ui/Text";
import { colors, gradients } from "@/lib/design/tokens";

type Props = {
  online: boolean;
  busy: boolean;
  onPress: () => void;
  /** Diameter of the button itself, rings excluded. */
  size: number;
  /** Time online, e.g. "1h35", shown inside the button while online. */
  elapsedLabel?: string | null;
};


/**
 * The courier's main control. Offline it is an orange GO button. Online it
 * turns green, shows the time on shift and sends out slow rings, so the
 * "searching" state reads at a glance without words. The rings stop when the
 * system asks for reduced motion.
 */
export function GoButton({ online, busy, onPress, size, elapsedLabel }: Props) {
  const ringA = useRef(new Animated.Value(0)).current;
  const ringB = useRef(new Animated.Value(0)).current;
  const press = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    ringA.setValue(0);
    ringB.setValue(0);
    if (!online) return;
    let cancelled = false;
    let loop: Animated.CompositeAnimation | undefined;
    const wave = (v: Animated.Value) =>
      Animated.timing(v, {
        toValue: 1,
        duration: 2400,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      });
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (cancelled || reduce) return;
      loop = Animated.loop(
        Animated.stagger(1200, [wave(ringA), wave(ringB)]),
        { resetBeforeIteration: true }
      );
      loop.start();
    });
    return () => {
      cancelled = true;
      loop?.stop();
    };
  }, [online, ringA, ringB]);

  const pressTo = (toValue: number) =>
    Animated.spring(press, { toValue, useNativeDriver: true, speed: 40, bounciness: 6 }).start();

  const ringStyle = (v: Animated.Value) => ({
    transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.45] }) }],
    opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] }),
  });

  const outer = size * 1.5;
  const round = { width: size, height: size, borderRadius: size / 2 };

  return (
    <View style={{ width: outer, height: outer }} className="items-center justify-center">
      {/* Static halo, then the moving rings while online. */}
      <View
        pointerEvents="none"
        style={[
          styles.abs,
          {
            width: size * 1.28,
            height: size * 1.28,
            borderRadius: size,
            backgroundColor: online ? "rgba(23,184,119,0.10)" : "rgba(238,90,36,0.10)",
            borderWidth: 1,
            borderColor: online ? "rgba(23,184,119,0.25)" : "rgba(238,90,36,0.22)",
          },
        ]}
      />
      {online
        ? [ringA, ringB].map((v, i) => (
            <Animated.View
              key={i}
              pointerEvents="none"
              style={[styles.abs, round, { borderWidth: 2, borderColor: colors.success }, ringStyle(v)]}
            />
          ))
        : null}

      <Animated.View style={[{ transform: [{ scale: press }] }, online ? styles.glowOn : styles.glowOff, round]}>
        <Pressable
          onPress={onPress}
          onPressIn={() => pressTo(0.95)}
          onPressOut={() => pressTo(1)}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={
            online
              ? `Passer hors ligne${elapsedLabel ? `. En ligne depuis ${elapsedLabel}` : ""}`
              : "Passer en ligne"
          }
          accessibilityState={{ busy, disabled: busy }}
          style={round}
        >
          <LinearGradient
            colors={online ? [...gradients.goOnline] : [...gradients.goOffline]}
            start={{ x: 0.15, y: 0 }}
            end={{ x: 0.85, y: 1 }}
            style={[round, styles.center]}
          >
            <View
              pointerEvents="none"
              style={[
                styles.abs,
                {
                  width: size - 14,
                  height: size - 14,
                  borderRadius: size,
                  borderWidth: 1.5,
                  borderColor: "rgba(255,255,255,0.28)",
                },
              ]}
            />
            {busy ? (
              <ActivityIndicator color={colors.white} size="large" />
            ) : online ? (
              <>
                <Text
                  maxFontSizeMultiplier={1}
                  className="font-extrabold tracking-tight text-white"
                  style={{ fontSize: Math.round(size * 0.2) }}
                >
                  {elapsedLabel || "En ligne"}
                </Text>
                <Text maxFontSizeMultiplier={1} className="mt-1 text-small font-bold uppercase tracking-wider text-white/85">
                  {elapsedLabel ? "en ligne" : "Arrêter"}
                </Text>
              </>
            ) : (
              <>
                <Text
                  maxFontSizeMultiplier={1}
                  className="font-extrabold tracking-tight text-white"
                  style={{ fontSize: Math.round(size * 0.27) }}
                >
                  GO
                </Text>
                <Text maxFontSizeMultiplier={1} className="mt-0.5 text-small font-bold uppercase tracking-wider text-white/90">
                  En ligne
                </Text>
              </>
            )}
          </LinearGradient>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  abs: { position: "absolute" },
  center: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
  glowOff: {
    ...Platform.select({
      ios: { shadowColor: colors.brand, shadowOffset: { width: 0, height: 14 }, shadowOpacity: 0.45, shadowRadius: 24 },
      android: { elevation: 12 },
      default: { shadowColor: colors.brand, shadowOffset: { width: 0, height: 14 }, shadowOpacity: 0.45, shadowRadius: 24 },
    }),
  },
  glowOn: {
    ...Platform.select({
      ios: { shadowColor: colors.success, shadowOffset: { width: 0, height: 14 }, shadowOpacity: 0.4, shadowRadius: 24 },
      android: { elevation: 12 },
      default: { shadowColor: colors.success, shadowOffset: { width: 0, height: 14 }, shadowOpacity: 0.4, shadowRadius: 24 },
    }),
  },
});
