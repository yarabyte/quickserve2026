import type { ComponentType } from "react";
import { Platform, Switch, View } from "react-native";
import type { IconProps } from "@/components/icons";
import { Text } from "@/components/ui/Text";
import { colors } from "@/lib/design/tokens";

type Props = {
  icon?: ComponentType<IconProps>;
  title: string;
  subtitle?: string;
  value: boolean;
  onValueChange: (next: boolean) => void;
};

/**
 * react-native-web ignores `thumbColor` for the "on" state and paints its own
 * teal thumb unless `activeThumbColor` is set. That prop is web-only and not in
 * the React Native types, hence the spread.
 */
const webThumb: object = Platform.OS === "web" ? { activeThumbColor: colors.white } : {};

/** Settings row with a switch on the right. Screen readers hear the state as a word. */
export function SwitchRow({ icon: Icon, title, subtitle, value, onValueChange }: Props) {
  return (
    <View className="min-h-[64px] flex-row items-center gap-3.5 px-4 py-3.5">
      {Icon ? (
        <View className="h-10 w-10 items-center justify-center rounded-chip bg-night-well">
          <Icon size={19} color={value ? colors.brand : colors.cloudMuted} />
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
      <Switch
        value={value}
        onValueChange={onValueChange}
        accessibilityRole="switch"
        accessibilityLabel={`${title}, ${value ? "activé" : "désactivé"}`}
        accessibilityState={{ checked: value }}
        trackColor={{ false: colors.nightBorder, true: colors.brand }}
        thumbColor={colors.white}
        ios_backgroundColor={colors.nightBorder}
        {...webThumb}
      />
    </View>
  );
}
