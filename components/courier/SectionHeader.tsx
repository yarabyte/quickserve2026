import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/Text";

type Props = {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Small uppercase label for a group of rows instead of a section title. */
  variant?: "title" | "label";
};

export function SectionHeader({ title, actionLabel, onAction, variant = "title" }: Props) {
  return (
    <View className="mt-2 flex-row items-end justify-between gap-3">
      <Text
        accessibilityRole="header"
        className={
          variant === "label"
            ? "text-caption font-bold uppercase tracking-wider text-cloud-muted"
            : "text-title font-extrabold text-cloud"
        }
      >
        {title}
      </Text>
      {actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 8 }}
          className="active:opacity-70"
        >
          <Text className="text-body font-bold text-brand">{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
