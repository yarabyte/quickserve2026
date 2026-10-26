import { Pressable } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ChevronLeft } from "@/components/icons";
import { badgeShadow } from "@/lib/shadows";

export function OverlayBack({
  onPress,
  tone = "light",
}: {
  onPress: () => void;
  tone?: "light" | "dark";
}) {
  const insets = useSafeAreaInsets();
  const dark = tone === "dark";

  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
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
      <ChevronLeft size={20} color={dark ? "#F5EFE6" : "#211C18"} strokeWidth={2.4} />
    </Pressable>
  );
}
