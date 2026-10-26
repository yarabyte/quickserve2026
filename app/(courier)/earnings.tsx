import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import {
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { CourierTabBar } from "@/components/CourierTabBar";
import { Bike, Star, TrendingUp } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { getErrorMessage } from "@/context/AuthContext";
import { useCourierSession } from "@/context/CourierSessionContext";
import { ApiError } from "@/lib/api/client";
import { formatPrice } from "@/lib/format";
import { localEarningsFromTrips } from "@/lib/courier/payout";

export default function CourierEarnings() {
  const { cash, earnings, trips, refreshAll, declareRemittance } =
    useCourierSession();
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void refreshAll();
    }, [refreshAll])
  );

  const remit = async () => {
    const n = Number(amount.replace(/\s/g, "").replace(",", "."));
    if (!Number.isFinite(n) || n <= 0) {
      Alert.alert("Montant", "Indique un montant supérieur à 0.");
      return;
    }
    setBusy(true);
    try {
      await declareRemittance(Math.round(n));
      setAmount("");
      Alert.alert(
        "Remise déclarée",
        "Le bureau doit confirmer le comptage. Ton solde ne baisse qu’après confirmation partenaire."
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
              "Tu ne peux pas remettre plus que ton encours espèces."
          );
          return;
        }
      }
      Alert.alert("Erreur", getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const local = localEarningsFromTrips(trips);
  const completed = local.courses;
  const gains = (earnings?.delivered_total ?? 0) + local.gains;
  const cashHeld =
    (earnings?.cash_balance ?? cash?.cash_balance ?? 0) + local.cash;

  return (
    <View className="flex-1 bg-night-bg">
      <SafeAreaView className="flex-1" edges={["top"]}>
        <View className="px-[22px] pb-4 pt-1.5">
          <Text className="text-[24px] font-extrabold tracking-tight text-cloud">
            Gains
          </Text>
          <Text className="mt-1 text-[13px] font-medium text-cloud-muted">
            Livraison + pourboire des courses terminées, y compris en test
          </Text>
        </View>

        <ScrollView
          className="flex-1"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingHorizontal: 22,
            paddingBottom: 20,
            gap: 16,
          }}
        >
          <View style={styles.heroShadow} className="overflow-hidden rounded-[22px]">
            <LinearGradient
              colors={["#F06A38", "#EE5A24", "#C9410F"]}
              locations={[0, 0.45, 1]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={{ padding: 22 }}
            >
              <Text className="text-[13px] font-bold text-white/80">
                Gains cumulés
              </Text>
              <Text className="mt-1.5 text-[40px] font-extrabold tracking-tight text-white">
                {formatPrice(gains)}
              </Text>
              <View className="mt-3.5 flex-row items-center gap-1.5 self-start rounded-full bg-white/20 px-3 py-1.5">
                <TrendingUp size={13} color="#fff" />
                <Text className="text-[12px] font-extrabold text-white">
                  {earnings?.currency || "XAF"}
                  {local.tips > 0
                    ? ` · dont ${formatPrice(local.tips)} pourboire`
                    : " · livraisons terminées"}
                </Text>
              </View>
            </LinearGradient>
          </View>

          <View>
            <Text className="mb-3 text-[13px] font-bold tracking-wide text-cloud-muted">
              ESPÈCES
            </Text>
            <View
              className="overflow-hidden rounded-[20px] border border-night-border bg-night-card"
              style={styles.cardShadow}
            >
              <Row
                icon={Bike}
                label="Encours à remettre"
                sub={
                  cash
                    ? `Plafond ${formatPrice(cash.ceiling)} · ${cash.level}`
                    : "Solde cash du livreur"
                }
                amount={formatPrice(cashHeld)}
              />
              <Row
                icon={Star}
                label="Pourboires"
                sub="Inclus dans tes gains quand le client a coché un tip"
                amount={formatPrice(local.tips)}
              />
              <Row
                icon={Star}
                label="En attente de confirmation"
                sub="Remises déclarées, pas encore comptées"
                amount={
                  earnings
                    ? formatPrice(earnings.upcoming_remittances)
                    : "—"
                }
                last
              />
            </View>
          </View>

          <View
            className="rounded-[20px] border border-night-border bg-night-card p-4"
            style={styles.cardShadow}
          >
            <Text className="text-[15px] font-extrabold text-cloud">
              Déclarer une remise
            </Text>
            <Text className="mt-1 text-[12px] font-medium text-cloud-muted">
              Le partenaire confirme le comptage. Un écart ouvre un litige, ça
              ne débite pas en silence.
            </Text>
            <TextInput
              value={amount}
              onChangeText={setAmount}
              keyboardType="number-pad"
              placeholder="Montant en XAF"
              placeholderTextColor="#7C7160"
              className="mt-3 h-12 rounded-2xl border border-night-border bg-night-well px-4 text-[16px] font-bold text-cloud"
            />
            <Button
              label="Déclarer la remise"
              variant="success"
              className="mt-3"
              loading={busy}
              disabled={busy}
              onPress={() => void remit()}
            />
          </View>

          <Text className="text-center text-[12px] font-medium text-cloud-faint">
            {completed} course{completed > 1 ? "s" : ""} enregistrée
            {completed > 1 ? "s" : ""} sur cet appareil
          </Text>
        </ScrollView>
      </SafeAreaView>
      <CourierTabBar />
    </View>
  );
}

function Row({
  icon: Icon,
  label,
  sub,
  amount,
  last = false,
}: {
  icon: React.ComponentType<{ size?: number; color?: string }>;
  label: string;
  sub: string;
  amount: string;
  last?: boolean;
}) {
  return (
    <View
      className={`flex-row items-center gap-3.5 px-4 py-4 ${
        last ? "" : "border-b border-night-borderAlt"
      }`}
    >
      <View className="h-11 w-11 items-center justify-center rounded-[13px] bg-night-well">
        <Icon size={20} color="#F79256" />
      </View>
      <View className="min-w-0 flex-1">
        <Text className="text-[15px] font-bold text-cloud">{label}</Text>
        <Text className="mt-0.5 text-[12px] font-medium text-cloud-muted">
          {sub}
        </Text>
      </View>
      <Text className="text-[15px] font-extrabold text-cloud">{amount}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  heroShadow: {
    ...Platform.select({
      ios: {
        shadowColor: "#EE5A24",
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.28,
        shadowRadius: 18,
      },
      android: { elevation: 6 },
      default: {},
    }),
  },
  cardShadow: {
    ...Platform.select({
      ios: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.2,
        shadowRadius: 10,
      },
      android: { elevation: 2 },
      default: {},
    }),
  },
});
