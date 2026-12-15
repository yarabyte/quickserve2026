import { Pressable } from "react-native";
import { Shield } from "@/components/icons";
import { colors } from "@/lib/design/tokens";

/** Round SOS button floating on the mission map. */
export function MissionSosButton({ onPress, top }: { onPress: () => void; top: number }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel="Alerte SOS"
      accessibilityHint="Prévient l’équipe opérationnelle après confirmation"
      className="absolute right-5 h-11 w-11 items-center justify-center rounded-full bg-red-500 active:opacity-80"
      style={{ top }}
    >
      <Shield size={20} color={colors.white} />
    </Pressable>
  );
}
