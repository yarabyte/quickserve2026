import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { ChevronsRight } from "@/components/icons";

const THUMB_SIZE = 48;
const TRACK_PADDING = 4;

export function SwipeToConfirm({
  label,
  onConfirm,
  trackColor = "#241D16",
  trackBorderColor = "#34291F",
  thumbColor = "#EE5A24",
  textColor = "#F5EFE6",
  disabled = false,
  resetKey = 0,
}: {
  label: string;
  onConfirm: () => void | Promise<void>;
  trackColor?: string;
  trackBorderColor?: string;
  thumbColor?: string;
  textColor?: string;
  disabled?: boolean;
  resetKey?: number;
}) {
  const [trackWidth, setTrackWidth] = useState(0);
  const translateX = useSharedValue(0);
  const [confirmed, setConfirmed] = useState(false);

  const maxTranslate = Math.max(trackWidth - THUMB_SIZE - TRACK_PADDING * 2, 1);

  useEffect(() => {
    setConfirmed(false);
    translateX.value = 0;
  }, [resetKey, translateX]);

  const resetThumb = () => {
    setConfirmed(false);
    translateX.value = withSpring(0, { damping: 18, stiffness: 220 });
  };

  const handleConfirm = () => {
    setConfirmed(true);
    Promise.resolve(onConfirm()).catch(() => {
      resetThumb();
    });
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
      onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
      style={{ backgroundColor: trackColor, borderColor: trackBorderColor }}
      className="relative h-14 flex-row items-center overflow-hidden rounded-2xl border"
    >
      <Animated.Text
        style={[{ color: textColor, paddingLeft: THUMB_SIZE + 8 }, labelStyle]}
        className="w-full text-center text-[16px] font-extrabold"
      >
        {label}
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
              backgroundColor: thumbColor,
              alignItems: "center",
              justifyContent: "center",
            },
            thumbStyle,
          ]}
        >
          <ChevronsRight size={22} color="#fff" />
        </Animated.View>
      </GestureDetector>
    </View>
  );
}
