import type { ComponentType, ReactNode } from "react";
import { Pressable, View } from "react-native";
import { ChevronRight, type IconProps } from "@/components/icons";
import { Text } from "@/components/ui/Text";
import { colors } from "@/lib/design/tokens";

type Tone = "cloud" | "brand" | "success" | "warning" | "muted" | "danger";

const VALUE_TONE: Record<Tone, string> = {
  cloud: "text-cloud",
  brand: "text-brand",
  success: "text-success",
  warning: "text-amber",
  muted: "text-cloud-muted",
  danger: "text-red-400",
};

type Props = {
  icon?: ComponentType<IconProps>;
  iconColor?: string;
  /** Background of the icon well, e.g. "bg-brand/15". */
  iconWell?: string;
  title: string;
  subtitle?: string;
  value?: string;
  valueTone?: Tone;
  /** Small text under the value, e.g. a date. */
  valueSub?: string;
  right?: ReactNode;
  onPress?: () => void;
  /** "card": own rounded card. "plain": inside a ListGroup. */
  variant?: "card" | "plain";
  accessibilityLabel?: string;
};

/**
 * One row of a courier list: icon well, title and subtitle, value on the
 * right, chevron when tappable. Titles never wrap past two lines and values
 * never wrap, so narrow phones keep a clean right edge.
 */
export function ListRow({
  icon: Icon,
  iconColor = colors.cloudMuted,
  iconWell = "bg-night-well",
  title,
  subtitle,
  value,
  valueTone = "cloud",
  valueSub,
  right,
  onPress,
  variant = "card",
  accessibilityLabel,
}: Props) {
  const box =
    variant === "card"
      ? "rounded-tile border border-night-border bg-night-card px-4 py-3.5"
      : "px-4 py-3.5";
  const inner = (
    <View className={`min-h-[56px] flex-row items-center gap-3.5 ${box}`}>
      {Icon ? (
        <View className={`h-10 w-10 items-center justify-center rounded-chip ${iconWell}`}>
          <Icon size={19} color={iconColor} />
        </View>
      ) : null}
      <View className="min-w-0 flex-1">
        <Text numberOfLines={2} className="text-bodyLg font-bold text-cloud">
          {title}
        </Text>
        {subtitle ? (
          <Text numberOfLines={2} className="mt-0.5 text-caption font-medium text-cloud-muted">
            {subtitle}
          </Text>
        ) : null}
      </View>
      {value != null ? (
        <View className="items-end">
          <Text numberOfLines={1} className={`text-body font-extrabold ${VALUE_TONE[valueTone]}`}>
            {value}
          </Text>
          {valueSub ? (
            <Text numberOfLines={1} className="mt-0.5 text-micro font-medium text-cloud-faint">
              {valueSub}
            </Text>
          ) : null}
        </View>
      ) : null}
      {right}
      {onPress ? <ChevronRight size={16} color={colors.cloudFaint} /> : null}
    </View>
  );
  if (!onPress) {
    return (
      <View accessible accessibilityLabel={accessibilityLabel}>
        {inner}
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={
        accessibilityLabel ?? [title, subtitle, value].filter(Boolean).join(", ")
      }
      className="active:opacity-80"
    >
      {inner}
    </Pressable>
  );
}

/** Rows stacked in one card with hairline separators. */
export function ListGroup({ children }: { children: ReactNode }) {
  const items = (Array.isArray(children) ? children : [children]).filter(Boolean);
  return (
    <View className="overflow-hidden rounded-card border border-night-border bg-night-card">
      {items.map((child, i) => (
        <View key={i} className={i > 0 ? "border-t border-night-border" : undefined}>
          {child}
        </View>
      ))}
    </View>
  );
}
