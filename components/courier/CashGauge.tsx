import { LinearGradient } from "expo-linear-gradient";
import { Pressable, View } from "react-native";
import { Wallet } from "@/components/icons";
import { Text } from "@/components/ui/Text";
import { colors, gradients } from "@/lib/design/tokens";
import { formatAmount, formatPrice } from "@/lib/format";

type Cash = {
  cash_balance: number;
  ceiling: number;
  remaining: number;
  level: string;
};

const LEVELS = {
  ok: { label: "Encours normal", pill: "bg-success/15", text: "text-success" },
  warning: { label: "Proche du plafond", pill: "bg-amber/20", text: "text-amber" },
  blocked: { label: "Plafond atteint", pill: "bg-red-500/20", text: "text-red-400" },
} as const;

export function cashPercent(cash: Pick<Cash, "cash_balance" | "ceiling">) {
  return Math.max(
    0,
    Math.min(100, Math.round((cash.cash_balance / Math.max(cash.ceiling, 1)) * 100))
  );
}

/**
 * Cash the courier is carrying against the ceiling. The level is spelled out in
 * words next to the percentage so it does not depend on the colour.
 */
export function CashGauge({ cash }: { cash: Cash }) {
  const level = cash.level === "blocked" || cash.level === "warning" ? cash.level : "ok";
  const tone = LEVELS[level];
  const pct = cashPercent(cash);
  return (
    <View
      className="rounded-card border border-night-border bg-night-card p-5"
      accessible
      accessibilityLabel={`Espèces en main : ${formatAmount(cash.cash_balance)} sur ${formatAmount(
        cash.ceiling
      )} francs CFA, ${pct} pour cent. ${tone.label}. Reste ${formatAmount(cash.remaining)}.`}
    >
      <View className="flex-row items-start justify-between gap-3">
        <View className="min-w-0 flex-1">
          <Text className="text-small font-bold uppercase tracking-wide text-cloud-muted">
            Espèces en main
          </Text>
          <Text numberOfLines={1} className="mt-2 text-heading font-extrabold text-cloud">
            {formatPrice(cash.cash_balance)}
          </Text>
          <Text className="mt-0.5 text-caption font-semibold text-cloud-muted">
            {`sur un plafond de ${formatPrice(cash.ceiling)}`}
          </Text>
        </View>
        <View className={`rounded-full px-3 py-1.5 ${tone.pill}`}>
          <Text className={`text-small font-extrabold ${tone.text}`}>{pct}&nbsp;%</Text>
        </View>
      </View>
      <View className="mt-4 h-2.5 overflow-hidden rounded-full bg-night-border">
        <LinearGradient
          colors={[...(level === "blocked" ? gradients.gaugeBlocked : gradients.gaugeOk)]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={{ width: `${pct}%`, height: "100%", borderRadius: 999 }}
        />
      </View>
      {/* Two blocks that wrap as a whole, so an amount is never split across lines. */}
      <View className="mt-3 flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <Text className={`text-body font-semibold ${tone.text}`}>{tone.label}</Text>
        <Text className="text-body font-semibold text-cloud-muted">
          {`Reste ${formatPrice(cash.remaining)}`}
        </Text>
      </View>
      {level !== "ok" ? (
        <Text className="mt-1.5 text-small font-medium leading-5 text-amber">
          {level === "blocked"
            ? "Déclarez une remise dans Gains avant de prendre de nouvelles courses en espèces."
            : "Remettez vos espèces avant le plafond. La course en cours n’est pas interrompue."}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * Compact version for the home screen: fits in half the width next to the
 * pause tile. Opens the Gains screen, where cash is handed in.
 */
export function CashTile({ cash, onPress }: { cash: Cash; onPress?: () => void }) {
  const level = cash.level === "blocked" || cash.level === "warning" ? cash.level : "ok";
  const tone = LEVELS[level];
  const pct = cashPercent(cash);
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={`Espèces en main : ${formatAmount(cash.cash_balance)} francs CFA sur ${formatAmount(
        cash.ceiling
      )}. ${tone.label}.`}
      className="min-h-[128px] flex-1 rounded-card border border-night-border bg-night-card p-4 active:opacity-85"
    >
      <View className="flex-row items-center justify-between">
        <View className="h-9 w-9 items-center justify-center rounded-chip bg-night-well">
          <Wallet size={18} color={colors.amber} />
        </View>
        <Text className={`text-small font-extrabold ${tone.text}`}>{pct}&nbsp;%</Text>
      </View>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} className="mt-3 text-title font-extrabold text-cloud">
        {formatPrice(cash.cash_balance)}
      </Text>
      <Text numberOfLines={1} className="mt-0.5 text-caption font-semibold text-cloud-muted">
        Espèces en main
      </Text>
      <View className="mt-3 h-1.5 overflow-hidden rounded-full bg-night-border">
        <LinearGradient
          colors={[...(level === "blocked" ? gradients.gaugeBlocked : gradients.gaugeOk)]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={{ width: `${pct}%`, height: "100%", borderRadius: 999 }}
        />
      </View>
    </Pressable>
  );
}
