import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Alert, TextInput, View } from "react-native";
import { CashGauge } from "@/components/courier/CashGauge";
import { CourierScreen } from "@/components/courier/CourierScreen";
import { ListRow } from "@/components/courier/ListRow";
import { NoticeCard } from "@/components/courier/NoticeCard";
import { SectionHeader } from "@/components/courier/SectionHeader";
import { StatStrip } from "@/components/courier/StatStrip";
import { Clock } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { getErrorMessage } from "@/context/AuthContext";
import { useCourierSession } from "@/context/CourierSessionContext";
import { ApiError } from "@/lib/api/client";
import { courierTotals, localEarningsFromTrips } from "@/lib/courier/payout";
import { parseRemittanceAmount } from "@/lib/courier/remittance";
import { colors } from "@/lib/design/tokens";
import { formatPrice } from "@/lib/format";

export default function CourierEarnings() {
  const { cash, earnings, trips, refreshAll, declareRemittance } =
    useCourierSession();
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const remitting = useRef(false);

  const load = useCallback(async () => {
    try {
      await refreshAll();
    } finally {
      setLoaded(true);
    }
  }, [refreshAll]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  }, [load]);

  // Whole francs only, never more than the cash the courier holds.
  const parsed = parseRemittanceAmount(amount, cash?.cash_balance);
  const valid = parsed.ok;
  const amountError = parsed.ok ? null : parsed.error;

  const remit = async () => {
    if (remitting.current) return;
    const check = parseRemittanceAmount(amount, cash?.cash_balance);
    if (!check.ok) {
      Alert.alert("Montant", check.error ?? "Saisissez un montant supérieur à 0.");
      return;
    }
    remitting.current = true;
    setBusy(true);
    try {
      await declareRemittance(check.amount);
      setAmount("");
      Alert.alert(
        "Remise déclarée",
        "Le bureau doit confirmer le comptage. Votre solde ne baisse qu’après confirmation du partenaire."
      );
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.problem.code === "invalid_amount") {
          Alert.alert("Montant invalide", err.problem.userMessage);
          return;
        }
        if (err.problem.code === "insufficient_cash") {
          Alert.alert(
            "Solde insuffisant",
            err.problem.userMessage ||
              "Vous ne pouvez pas remettre plus que vos espèces en main."
          );
          return;
        }
      }
      Alert.alert("Erreur", getErrorMessage(err));
    } finally {
      remitting.current = false;
      setBusy(false);
    }
  };

  const local = localEarningsFromTrips(trips);
  const completed = local.courses;
  const { gains } = courierTotals({ earnings, cash, trips });
  const unavailable = loaded && !refreshing && !earnings && !cash;

  return (
    <CourierScreen
      title="Gains"
      subtitle="Livraisons et pourboires des courses terminées"
      tabBar
      keyboard
      refreshing={refreshing}
      onRefresh={() => void onRefresh()}
    >
      {unavailable ? (
        <NoticeCard
          tone="warning"
          title="Gains indisponibles"
          body="Vos chiffres n’ont pas pu être chargés. Vérifiez votre connexion."
          action={{ label: "Réessayer", onPress: () => void onRefresh() }}
        />
      ) : null}

      <View
        accessible
        accessibilityLabel={`Gains cumulés : ${formatPrice(gains)}`}
        className="rounded-card border border-night-border bg-night-card p-5"
      >
        <Text className="text-small font-bold uppercase tracking-wide text-cloud-muted">
          Gains cumulés
        </Text>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.6}
          className="mt-2 text-hero font-extrabold tracking-tight text-cloud"
        >
          {formatPrice(gains)}
        </Text>
        <Text className="mt-1 text-small font-medium text-cloud-muted">
          {local.tips > 0
            ? `dont ${formatPrice(local.tips)} de pourboires`
            : "Livraisons terminées"}
        </Text>
      </View>

      <StatStrip
        items={[
          { label: `Course${completed > 1 ? "s" : ""}`, value: String(completed), weight: 0.8 },
          { label: "Pourboires", value: formatPrice(local.tips), tone: "brand", weight: 1.4 },
        ]}
      />

      <SectionHeader title="Espèces" />
      {cash ? (
        <CashGauge cash={cash} />
      ) : (
        <NoticeCard
          title={loaded ? "Espèces indisponibles" : "Chargement…"}
          body={loaded ? "Tirez vers le bas pour actualiser." : undefined}
        />
      )}
      <ListRow
        icon={Clock}
        iconColor={colors.amber}
        title="Remises en attente"
        subtitle="Déclarées, pas encore comptées"
        value={earnings ? formatPrice(earnings.upcoming_remittances) : "—"}
      />

      <SectionHeader title="Déclarer une remise" />
      <View className="rounded-card border border-night-border bg-night-card p-5">
        <Text className="text-body font-medium leading-5 text-cloud-muted">
          Le partenaire confirme le comptage. Un écart ouvre un litige, rien n’est
          débité sans vous le dire.
        </Text>
        <Text className="mt-4 text-small font-bold text-cloud">Montant remis (XAF)</Text>
        <TextInput
          value={amount}
          onChangeText={setAmount}
          keyboardType="number-pad"
          inputMode="numeric"
          returnKeyType="done"
          placeholder="Ex. 25 000"
          placeholderTextColor={colors.cloudFaint}
          accessibilityLabel="Montant remis en francs CFA"
          editable={!busy}
          maxLength={9}
          className={`mt-2 h-[52px] rounded-control border bg-night-well px-4 text-lead font-bold text-cloud ${
            amountError ? "border-red-400" : "border-night-border"
          }`}
        />
        {amountError ? (
          <Text accessibilityRole="alert" className="mt-2 text-small font-semibold text-red-400">
            {amountError}
          </Text>
        ) : null}
        <Button
          label="Déclarer la remise"
          variant="success"
          className="mt-4"
          loading={busy}
          disabled={busy || !valid}
          onPress={() => void remit()}
        />
      </View>
    </CourierScreen>
  );
}
