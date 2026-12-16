import React, { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { Text } from "@/components/ui/Text";
import { colors } from "@/lib/design/tokens";
import Svg, { Circle } from "react-native-svg";

const SIZE = 64;
const STROKE = 6;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function CountdownRing({
  seconds,
  onComplete,
}: {
  seconds: number;
  onComplete: () => void;
}) {
  const [remaining, setRemaining] = useState(seconds);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    setRemaining(seconds);
    const interval = setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          onCompleteRef.current();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [seconds]);

  const progress = remaining / seconds;
  const dashoffset = CIRCUMFERENCE * (1 - progress);

  // The visible "12s" is read as "12 s" by screen readers: expose a full sentence instead.
  const a11yLabel = `${remaining} ${remaining > 1 ? "secondes restantes" : "seconde restante"}`;

  return (
    <View
      style={{ width: SIZE, height: SIZE }}
      accessible
      accessibilityRole="timer"
      accessibilityLabel={a11yLabel}
    >
      <Svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`}>
        <Circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          stroke={colors.nightBorder}
          strokeWidth={STROKE}
          fill="none"
        />
        <Circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          stroke={colors.brand}
          strokeWidth={STROKE}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={dashoffset}
          transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
        />
      </Svg>
      <View className="absolute inset-0 items-center justify-center">
        <Text className="text-titleLg font-extrabold text-cloud">{remaining}s</Text>
      </View>
    </View>
  );
}
