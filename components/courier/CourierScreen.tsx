import type { ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { CourierTabBar } from "@/components/CourierTabBar";
import { Text } from "@/components/ui/Text";
import { colors, spacing } from "@/lib/design/tokens";

type Props = {
  /** Large page title. Omit when `header` is given. */
  title?: string;
  subtitle?: string;
  /** Element on the right of the title, usually an icon button. */
  right?: ReactNode;
  /** Replaces the default title block. */
  header?: ReactNode;
  children: ReactNode;
  /** Scrollable body (default). Pass false for a screen that manages its own list. */
  scroll?: boolean;
  /** Show the courier tab bar at the bottom. */
  tabBar?: boolean;
  /** Pinned under the content, above the tab bar (e.g. a main action). */
  footer?: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Lift the content above the keyboard (screens with text inputs). */
  keyboard?: boolean;
  /** Vertical gap between direct children of the scroll body, in px. */
  gap?: number;
};

/**
 * Frame shared by every courier page: dark background, safe area at the top,
 * a title block, a padded scroll body and optionally the tab bar. Keeping it
 * in one place keeps margins, title sizes and keyboard handling identical.
 */
export function CourierScreen({
  title,
  subtitle,
  right,
  header,
  children,
  scroll = true,
  tabBar = false,
  footer,
  refreshing,
  onRefresh,
  keyboard = false,
  gap = 14,
}: Props) {
  const head =
    header ??
    (title ? (
      <View className="flex-row items-start gap-3 px-screen pb-3 pt-2">
        <View className="min-w-0 flex-1">
          <Text accessibilityRole="header" className="text-display font-extrabold tracking-tight text-cloud">
            {title}
          </Text>
          {subtitle ? (
            <Text className="mt-1 text-body font-medium text-cloud-muted">{subtitle}</Text>
          ) : null}
        </View>
        {right}
      </View>
    ) : null);

  const body = scroll ? (
    <ScrollView
      className="flex-1"
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingHorizontal: spacing.screen, paddingTop: 4, paddingBottom: 28, gap }}
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={!!refreshing}
            onRefresh={onRefresh}
            tintColor={colors.brand}
            colors={[colors.brand]}
            progressBackgroundColor={colors.nightCard}
          />
        ) : undefined
      }
    >
      {children}
    </ScrollView>
  ) : (
    <View className="flex-1">{children}</View>
  );

  const content = (
    <>
      {head}
      {body}
      {footer ? <View className="px-screen pb-3 pt-2">{footer}</View> : null}
    </>
  );

  return (
    <View className="flex-1 bg-night-bg">
      <SafeAreaView className="flex-1" edges={tabBar ? ["top"] : ["top", "bottom"]}>
        {keyboard ? (
          <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === "ios" ? "padding" : undefined}>
            {content}
          </KeyboardAvoidingView>
        ) : (
          content
        )}
      </SafeAreaView>
      {tabBar ? <CourierTabBar /> : null}
    </View>
  );
}
