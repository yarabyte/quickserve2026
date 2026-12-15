import { Pressable, Text, View } from "react-native";

export function SelectableRow({
  label,
  selected,
  onPress,
  subtitle,
  left,
  tone = "cream",
  accessibilityLabel,
  accessibilityHint,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  subtitle?: string;
  left?: React.ReactNode;
  tone?: "cream" | "night";
  /** Defaults to "label, subtitle". */
  accessibilityLabel?: string;
  accessibilityHint?: string;
}) {
  const night = tone === "night";
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityLabel={
        accessibilityLabel ?? (subtitle ? `${label}, ${subtitle}` : label)
      }
      accessibilityHint={accessibilityHint}
      // `selected` for the Selected trait, `checked` so VoiceOver/TalkBack also announce the radio state.
      accessibilityState={{ selected, checked: selected }}
      className={`flex-row items-center gap-3 rounded-2xl px-4 py-[13px] ${
        selected
          ? night
            ? "border-[1.5px] border-brand bg-night-card"
            : "border-[1.5px] border-brand bg-white"
          : night
            ? "border border-night-border bg-night-card"
            : "border border-cream-border bg-white"
      }`}
    >
      {left}
      <View className="min-w-0 flex-1">
        <Text
          className={`text-[16px] ${
            selected ? "font-bold" : "font-semibold"
          } ${night ? "text-cloud" : "text-ink"}`}
        >
          {label}
        </Text>
        {subtitle ? (
          <Text
            className={`mt-0.5 text-[14px] font-medium ${
              night ? "text-cloud-muted" : "text-ink-muted"
            }`}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
      <View
        // Decorative radio indicator: the state is exposed through accessibilityState.
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        className={`h-[22px] w-[22px] rounded-full ${
          selected
            ? "border-[6px] border-brand bg-white"
            : night
              ? "border-[1.5px] border-night-border bg-night-cardAlt"
              : "border-[1.5px] border-cream-borderStrong bg-white"
        }`}
      />
    </Pressable>
  );
}
