import { Text, View } from "react-native";
import { Button } from "@/components/ui/Button";

export function EmptyState({
  icon,
  title,
  subtitle,
  actionLabel,
  onAction,
  tone = "cream",
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  actionLabel?: string;
  onAction?: () => void;
  tone?: "cream" | "night";
}) {
  const night = tone === "night";
  return (
    <View className="flex-1 items-center justify-center px-10 py-16">
      <View
        // Decorative illustration: the title and subtitle carry the meaning.
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        className={`mb-5 h-[88px] w-[88px] items-center justify-center rounded-full ${
          night ? "bg-night-well" : "bg-brand-tint"
        }`}
      >
        <View
          className={`h-14 w-14 items-center justify-center rounded-full ${
            night ? "bg-night-wellBrand" : "bg-white"
          }`}
        >
          {icon}
        </View>
      </View>
      <Text
        accessibilityRole="header"
        className={`mb-2 text-center text-[20px] font-extrabold tracking-tight ${
          night ? "text-cloud" : "text-ink"
        }`}
      >
        {title}
      </Text>
      <Text
        className={`mb-6 text-center text-[16px] leading-[1.45] ${
          night ? "text-cloud-muted" : "text-ink-muted"
        }`}
      >
        {subtitle}
      </Text>
      {actionLabel && onAction ? (
        <Button
          label={actionLabel}
          onPress={onAction}
          variant={night ? "primary" : "primary"}
          className="min-w-[200px]"
        />
      ) : null}
    </View>
  );
}
