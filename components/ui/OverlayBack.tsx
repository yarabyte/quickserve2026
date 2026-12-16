import { Pressable } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ChevronLeft } from "@/components/icons";
import { badgeShadow } from "@/lib/shadows";
import { colors } from "@/lib/design/tokens";

export function OverlayBack({
  onPress,
  tone = "light",
  accessibilityLabel = "Retour",
}: {
  onPress: () => void;
  tone?: "light" | "dark";
  accessibilityLabel?: string;
}) {
  const insets = useSafeAreaInsets();
  const dark = tone === "dark";

  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={[
        badgeShadow,
        {
          position: "absolute",
          left: 20,
          top: insets.top + 6,
          height: 40,
          width: 40,
          borderRadius: 20,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: dark ? "rgba(30,23,18,0.92)" : "rgba(255,255,255,0.96)",
        },
      ]}
      className="active:opacity-80"
    >
      <ChevronLeft size={20} color={dark ? colors.cloud : colors.ink} strokeWidth={2.4} />
    </Pressable>
  );
}
