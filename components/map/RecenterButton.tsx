import { Pressable } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { badgeShadow } from "@/lib/shadows";
import { colors } from "@/lib/design/tokens";

export function RecenterButton({
  following,
  onPress,
  tone = "light",
  bottom,
}: {
  following: boolean;
  onPress: () => void;
  tone?: "light" | "dark";
  bottom: number;
}) {
  const dark = tone === "dark";
  const color = following ? colors.brand : dark ? colors.cloud : colors.ink;
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel="Recentrer la carte"
      accessibilityHint={
        following
          ? "Le suivi de votre position est actif"
          : "Recentre la carte sur votre position"
      }
      accessibilityState={{ selected: following }}
      className="active:opacity-80"
      style={[
        badgeShadow,
        {
          position: "absolute",
          right: 16,
          bottom,
          width: 44,
          height: 44,
          borderRadius: 22,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: dark ? "rgba(17,18,20,0.94)" : "rgba(255,255,255,0.96)",
        },
      ]}
    >
      <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round">
        <Circle cx={12} cy={12} r={7} />
        {following ? <Circle cx={12} cy={12} r={2.6} fill={color} /> : null}
        <Path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
      </Svg>
    </Pressable>
  );
}
