import React, { useEffect, useRef, useState } from "react";
import { AccessibilityActionEvent, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { ChevronsRight, Lock } from "@/components/icons";
import { colors } from "@/lib/design/tokens";

const THUMB_SIZE = 48;
const TRACK_PADDING = 4;

export function SwipeToConfirm({
  label,
  onConfirm,
  trackColor = "#241D16",
  trackBorderColor = "#34291F",
  thumbColor = "#EE5A24",
  textColor = "#F5EFE6",
  disabledLabel,
  disabled = false,
  resetKey = 0,
  accessibilityLabel,
  accessibilityHint = "Faites glisser, ou touchez deux fois pour confirmer",
}: {
  label: string;
  onConfirm: () => void | Promise<void>;
  trackColor?: string;
  trackBorderColor?: string;
  thumbColor?: string;
  textColor?: string;
  /** Shown instead of `label` while disabled, e.g. what to do to unlock the swipe. */
  disabledLabel?: string;
  /**
   * Disabled: the track, the knob and the text switch to muted colours (the
   * colour props are ignored), a lock replaces the arrows and no drag is possible.
   */
  disabled?: boolean;
  resetKey?: number;
  /** Defaults to `label`. */
  accessibilityLabel?: string;
  accessibilityHint?: string;
}) {
  const [trackWidth, setTrackWidth] = useState(0);
  const translateX = useSharedValue(0);
  const [confirmed, setConfirmed] = useState(false);
  // Synchronous guard shared by the swipe and the accessibility action, so a
  // double activation cannot call onConfirm twice before the state re-renders.
  const confirmingRef = useRef(false);

  const shownLabel = disabled && disabledLabel ? disabledLabel : label;
  const muted = disabled && !confirmed;

  const maxTranslate = Math.max(trackWidth - THUMB_SIZE - TRACK_PADDING * 2, 1);

  useEffect(() => {
    confirmingRef.current = false;
    setConfirmed(false);
    translateX.value = 0;
  }, [resetKey, translateX]);

  const resetThumb = () => {
    confirmingRef.current = false;
    setConfirmed(false);
    translateX.value = withSpring(0, { damping: 18, stiffness: 220 });
  };

  const handleConfirm = () => {
    if (confirmingRef.current) return;
    confirmingRef.current = true;
    setConfirmed(true);
    let result: void | Promise<void>;
    try {
      result = onConfirm();
    } catch {
      resetThumb();
      return;
    }
    Promise.resolve(result).catch(() => {
      resetThumb();
    });
  };

  // Screen-reader path (VoiceOver / TalkBack swallow the pan gesture): same
  // guard as the gesture (`!confirmed && !disabled`), same confirm handler.
  const activateFromAccessibility = () => {
    if (disabled || confirmed) return;
    translateX.value = withTiming(maxTranslate);
    handleConfirm();
  };

  // Android double-tap and the iOS actions rotor deliver the "activate" action.
  const handleAccessibilityAction = (event: AccessibilityActionEvent) => {
    if (event.nativeEvent.actionName === "activate") activateFromAccessibility();
  };

  const pan = Gesture.Pan()
    .enabled(!confirmed && !disabled)
    .onChange((e) => {
      const next = translateX.value + e.changeX;
      translateX.value = Math.min(Math.max(next, 0), maxTranslate);
    })
    .onFinalize(() => {
      if (translateX.value > maxTranslate * 0.72) {
        translateX.value = withTiming(maxTranslate);
        runOnJS(handleConfirm)();
      } else {
        translateX.value = withSpring(0, { damping: 18, stiffness: 220 });
      }
    });

  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const labelStyle = useAnimatedStyle(() => ({
    opacity: 1 - translateX.value / (maxTranslate || 1),
  }));

  return (
    <View
      accessible
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? shownLabel}
      accessibilityHint={disabled ? undefined : accessibilityHint}
      accessibilityState={{ disabled, busy: confirmed }}
      accessibilityActions={[{ name: "activate", label: accessibilityLabel ?? shownLabel }]}
      onAccessibilityAction={handleAccessibilityAction}
      // iOS VoiceOver double-tap is delivered as an accessibility tap, not as an action.
      onAccessibilityTap={activateFromAccessibility}
      onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
      style={{
        backgroundColor: muted ? colors.nightCard : trackColor,
        borderColor: muted ? colors.nightBorder : trackBorderColor,
      }}
      className="relative h-14 flex-row items-center overflow-hidden rounded-2xl border"
    >
      <Animated.Text
        maxFontSizeMultiplier={1.3}
        numberOfLines={2}
        style={[
          { color: muted ? colors.cloudFaint : textColor, paddingLeft: THUMB_SIZE + 8, paddingRight: 12 },
          labelStyle,
        ]}
        className="w-full text-center text-[15px] font-extrabold"
      >
        {shownLabel}
      </Animated.Text>
      <GestureDetector gesture={pan}>
        <Animated.View
          style={[
            {
              position: "absolute",
              left: TRACK_PADDING,
              width: THUMB_SIZE,
              height: THUMB_SIZE,
              borderRadius: 12,
              backgroundColor: muted ? colors.nightWell : thumbColor,
              alignItems: "center",
              justifyContent: "center",
            },
            thumbStyle,
          ]}
        >
          {muted ? (
            <Lock size={20} color={colors.cloudFaint} />
          ) : (
            <ChevronsRight size={22} color="#fff" />
          )}
        </Animated.View>
      </GestureDetector>
    </View>
  );
}
