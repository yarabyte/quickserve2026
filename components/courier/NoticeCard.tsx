import { Pressable, View } from "react-native";
import { ChevronRight } from "@/components/icons";
import { Text } from "@/components/ui/Text";
import { colors } from "@/lib/design/tokens";

export type NoticeTone = "warning" | "brand" | "success" | "neutral";

const TONES: Record<NoticeTone, { box: string; title: string; bar: string }> = {
  warning: { box: "border-amber/30 bg-amber/10", title: "text-amber", bar: "bg-amber" },
  brand: { box: "border-brand/30 bg-brand/10", title: "text-brand", bar: "bg-brand" },
  success: { box: "border-success/30 bg-success/10", title: "text-success", bar: "bg-success" },
  neutral: { box: "border-night-border bg-night-card", title: "text-cloud", bar: "bg-cloud-faint" },
};

type Props = {
  tone?: NoticeTone;
  title: string;
  body?: string;
  /** Whole card is tappable. */
  onPress?: () => void;
  /** Text button under the body. Ignored when the whole card is tappable. */
  action?: { label: string; onPress: () => void };
};

/**
 * Contextual message on the courier home: a coloured edge, a title, one or two
 * lines of explanation and at most one action. The colour is reinforced by the
 * title, so the meaning never relies on colour alone.
 */
export function NoticeCard({ tone = "neutral", title, body, onPress, action }: Props) {
  const t = TONES[tone];
  const content = (
    <View className={`flex-row overflow-hidden rounded-tile border ${t.box}`}>
      <View className={`w-1 ${t.bar}`} />
      <View className="min-w-0 flex-1 px-4 py-3.5">
        <Text className={`text-bodyLg font-extrabold ${t.title}`}>{title}</Text>
        {body ? (
          <Text className="mt-1 text-small font-medium leading-5 text-cloud-muted">{body}</Text>
        ) : null}
        {action && !onPress ? (
          <Pressable
            onPress={action.onPress}
            accessibilityRole="button"
            accessibilityLabel={action.label}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            className={`mt-3 min-h-[44px] self-start justify-center rounded-full px-4 active:opacity-80 ${t.bar}`}
          >
            <Text className="text-body font-extrabold text-ink">{action.label}</Text>
          </Pressable>
        ) : null}
      </View>
      {onPress ? (
        <View className="justify-center pr-3">
          <ChevronRight size={18} color={colors.cloudFaint} />
        </View>
      ) : null}
    </View>
  );

  if (!onPress) return content;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={body ? `${title}. ${body}` : title}
      className="active:opacity-85"
    >
      {content}
    </Pressable>
  );
}
