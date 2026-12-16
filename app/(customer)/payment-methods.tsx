import { logDev } from "@/lib/logDev";
import { router } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Linking,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { CreditCard } from "@/components/icons";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { useProfile } from "@/context/ProfileContext";
import {
  availablePaymentMethods,
  isProviderAvailable,
  momoPayerRef,
} from "@/lib/payments";
import { useBootstrap } from "@/context/BootstrapContext";
import {
  TOPUP_MAX_XAF,
  TOPUP_MIN_XAF,
  createWalletTopup,
  explainTopupError,
  getWallet,
  getWalletTopup,
  isTopupTerminal,
  topupIdFromError,
  type WalletResponse,
  type WalletTopup,
  type WalletTransaction,
} from "@/lib/api/wallet";
import { newIdempotencyKey } from "@/lib/auth/uuid";
import {
  UNSAFE_REDIRECT_MESSAGE,
  isSafeRedirectUrl,
} from "@/lib/checkout/safeUrl";
import { formatPrice } from "@/lib/format";
import { Button } from "@/components/ui/Button";
import { cardShadow } from "@/lib/shadows";

type TopupRail = "mtn_momo" | "orange_money" | "fapshi" | "card";

const RAILS: { id: TopupRail; label: string }[] = [
  { id: "mtn_momo", label: "MTN" },
  { id: "orange_money", label: "Orange" },
  { id: "fapshi", label: "MTN/Orange (Fapshi)" },
  { id: "card", label: "Carte" },
];

function topupReturnUrl() {
  if (typeof window !== "undefined" && window.location?.origin) {
    return `${window.location.origin}/payment-methods`;
  }
  return "quickserve://payment-methods";
}

function kindLabel(kind: string) {
  switch (kind) {
    case "topup":
      return "Recharge";
    case "refund":
      return "Remboursement";
    case "payment":
      return "Paiement";
    case "promotion":
      return "Promotion";
    case "adjustment":
      return "Ajustement";
    case "cashback":
      return "Cashback";
    default:
      return kind;
  }
}

function statusLabel(status: string) {
  switch (status) {
    case "pending":
      return "En attente de confirmation de l’opérateur";
    case "succeeded":
      return "Recharge créditée";
    case "failed":
      return "Recharge refusée";
    case "expired":
      return "Recharge expirée";
    default:
      return status;
  }
}

function TxRow({ tx }: { tx: WalletTransaction }) {
  const positive = tx.amount >= 0;
  return (
    <View className="border-t border-cream-border px-4 py-3">
      <View className="flex-row items-center justify-between">
        <Text className="text-[16px] font-bold text-ink">{kindLabel(tx.kind)}</Text>
        <Text
          className={`text-[16px] font-extrabold ${
            positive ? "text-success" : "text-ink"
          }`}
        >
          {positive ? "+" : ""}
          {formatPrice(tx.amount)}
        </Text>
      </View>
      {tx.memo ? (
        <Text className="mt-0.5 text-[14px] font-medium text-ink-muted">
          {tx.memo}
        </Text>
      ) : null}
    </View>
  );
}

export default function PaymentMethods() {
  const { selectedPaymentId, setSelectedPaymentId, profile } = useProfile();
  const { config } = useBootstrap();
  const providers = config?.payment_providers;
  const methods = useMemo(() => availablePaymentMethods(providers), [providers]);
  const rails = useMemo(
    () => RAILS.filter((r) => isProviderAvailable(r.id, providers)),
    [providers]
  );
  const [amount, setAmount] = useState(String(TOPUP_MIN_XAF));
  const [rail, setRail] = useState<TopupRail>("mtn_momo");
  const [payer, setPayer] = useState("");
  const [wallet, setWallet] = useState<WalletResponse | null>(null);
  const [topupBusy, setTopupBusy] = useState(false);
  const topupKeyRef = useRef<{ signature: string; key: string } | null>(null);
  const [notice, setNotice] = useState("");
  const [watchingId, setWatchingId] = useState<string | null>(null);

  useEffect(() => {
    if (!payer && profile.phone) setPayer(momoPayerRef(profile.phone));
  }, [payer, profile.phone]);

  useEffect(() => {
    let cancelled = false;
    void getWallet()
      .then((page) => {
        if (!cancelled) setWallet(page);
      })
      .catch(() => {
        if (!cancelled) setWallet(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!watchingId) return;
    let cancelled = false;
    let attempts = 0;
    const tick = async () => {
      attempts += 1;
      try {
        const row = await getWalletTopup(watchingId);
        if (cancelled) return;
        if (!isTopupTerminal(row.status)) {
          setNotice(statusLabel(row.status));
          if (attempts >= 20) {
            setWatchingId(null);
            setNotice(
              "Toujours en attente. Le solde sera crédité dès que l’opérateur confirme."
            );
          }
          return;
        }
        setWatchingId(null);
        // A finished topup closes that user action: the next tap, even with the
        // same amount and number, is a new one and needs a new key. Otherwise a
        // refused topup would replay its refusal forever.
        topupKeyRef.current = null;
        setNotice(statusLabel(row.status));
        const page = await getWallet().catch(() => null);
        if (!cancelled && page) setWallet(page);
      } catch (err) {
        if (!cancelled) setNotice(explainTopupError(err));
      }
    };
    void tick();
    const timer = setInterval(() => void tick(), 3000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [watchingId]);

  const follow = (row: WalletTopup) => {
    if (row.redirect_url) {
      if (isSafeRedirectUrl(row.redirect_url)) {
        void Linking.openURL(row.redirect_url.trim()).catch(() => undefined);
      } else {
        setNotice(UNSAFE_REDIRECT_MESSAGE);
        return;
      }
    }
    if (isTopupTerminal(row.status)) {
      setNotice(statusLabel(row.status));
      void getWallet()
        .then(setWallet)
        .catch((err) => logDev("payment-methods", err));
      return;
    }
    setNotice(statusLabel(row.status));
    setWatchingId(row.id);
  };

  const topup = async () => {
    const n = Math.round(Number(amount.replace(/\s/g, "")));
    if (!Number.isFinite(n)) {
      setNotice("Indiquez un montant en XAF.");
      return;
    }
    if (n < TOPUP_MIN_XAF || n > TOPUP_MAX_XAF) {
      setNotice(
        `Montant entre ${TOPUP_MIN_XAF.toLocaleString("fr-FR")} et ${TOPUP_MAX_XAF.toLocaleString("fr-FR")} XAF.`
      );
      return;
    }
    const phone = momoPayerRef(payer);
    if (rail !== "card" && phone.length < 9) {
      setNotice("Indiquez un numéro Mobile Money camerounais (ex. 670000000).");
      return;
    }
    // Same amount/rail/number = same user action → same Idempotency-Key, so a
    // retry after a timeout never triggers a second operator authorisation.
    const signature = `${rail}|${n}|${rail === "card" ? "" : phone}`;
    if (topupKeyRef.current?.signature !== signature) {
      topupKeyRef.current = { signature, key: newIdempotencyKey() };
    }
    const topupKey = topupKeyRef.current.key;
    setTopupBusy(true);
    setNotice("");
    try {
      const created = await createWalletTopup(
        rail === "card"
          ? {
              amount: n,
              method: "card",
              return_url: topupReturnUrl(),
            }
          : {
              amount: n,
              method: "mobile_money",
              provider: rail,
              payer_ref: phone,
            },
        topupKey
      );
      topupKeyRef.current = null;
      follow(created);
    } catch (err) {
      const existing = topupIdFromError(err);
      setNotice(explainTopupError(err));
      if (existing) setWatchingId(existing);
    } finally {
      setTopupBusy(false);
    }
  };

  const frozen = wallet?.wallet.frozen === true;
  const balance = wallet?.wallet.balance;

  return (
    <View className="flex-1 bg-cream-bg">
      <ScreenHeader title="Moyens de paiement" />

      <SafeAreaView className="flex-1" edges={["bottom"]}>
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ padding: 22, paddingBottom: 32, gap: 12 }}
          showsVerticalScrollIndicator={false}
        >
          <View
            style={cardShadow}
            className="overflow-hidden rounded-[22px] border border-cream-border bg-white"
          >
            <View className="p-4">
              <Text className="text-[16px] font-extrabold text-ink">
                Portefeuille
              </Text>
              <Text className="mt-1 text-[22px] font-extrabold text-ink">
                {balance != null ? formatPrice(balance) : "—"}
              </Text>
              <Text className="mt-1 text-[14px] font-medium text-ink-muted">
                Solde non retirable. Le crédit Mobile Money ou carte n’apparaît
                qu’après confirmation de l’opérateur.
              </Text>
              {frozen ? (
                <Text className="mt-2 text-[15px] font-bold text-brand">
                  Portefeuille gelé. La recharge est suspendue.
                </Text>
              ) : null}
              <View className="mt-3 flex-row gap-2">
                {rails.map((item) => (
                  <Pressable
                    key={item.id}
                    onPress={() => setRail(item.id)}
                    className={`rounded-full border px-3 py-1.5 ${
                      rail === item.id
                        ? "border-ink bg-ink"
                        : "border-cream-border bg-cream-bg"
                    }`}
                  >
                    <Text
                      className={`text-[14px] font-bold ${
                        rail === item.id ? "text-white" : "text-ink"
                      }`}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <TextInput
                value={amount}
                onChangeText={setAmount}
                keyboardType="number-pad"
                placeholder="Montant XAF"
                placeholderTextColor="#A79C8D"
                className="mt-3 h-12 rounded-2xl border border-cream-border bg-cream-bg px-3 text-[17px] font-bold text-ink"
              />
              {rail !== "card" ? (
                <TextInput
                  value={payer}
                  onChangeText={setPayer}
                  keyboardType="phone-pad"
                  placeholder="670000000"
                  placeholderTextColor="#A79C8D"
                  className="mt-2 h-12 rounded-2xl border border-cream-border bg-cream-bg px-3 text-[17px] font-bold text-ink"
                />
              ) : (
                <Text className="mt-2 text-[14px] font-medium text-ink-muted">
                  La carte se saisit sur la page de paiement, jamais dans Quick
                  Serve.
                </Text>
              )}
              {notice ? (
                <Text className="mt-2 text-[15px] font-semibold text-ink-soft">
                  {notice}
                </Text>
              ) : null}
              <Button
                label={rail === "card" ? "Payer par carte" : "Recharger"}
                className="mt-3"
                loading={topupBusy || !!watchingId}
                disabled={frozen}
                onPress={() => void topup()}
              />
            </View>
            {(wallet?.transactions ?? []).slice(0, 8).map((tx) => (
              <TxRow key={tx.id} tx={tx} />
            ))}
          </View>
          {methods.map((method) => {
            const selected = method.id === selectedPaymentId;
            return (
              <Pressable
                key={method.id}
                onPress={() => {
                  setSelectedPaymentId(method.id);
                  router.back();
                }}
                style={cardShadow}
                className={`flex-row items-center gap-3.5 rounded-[22px] border bg-white p-4 active:opacity-90 ${
                  selected ? "border-[1.5px] border-brand" : "border-cream-border"
                }`}
              >
                <View
                  className={`h-11 w-11 items-center justify-center rounded-[13px] ${
                    selected ? "bg-brand-tint" : "bg-cream-bg"
                  }`}
                >
                  <CreditCard
                    size={20}
                    color={selected ? "#EE5A24" : "#8C8279"}
                  />
                </View>
                <View className="min-w-0 flex-1">
                  <Text className="text-[16px] font-extrabold text-ink">
                    {method.label}
                  </Text>
                  <Text className="mt-0.5 text-[14px] font-medium text-ink-muted">
                    {method.brand}
                  </Text>
                </View>
                {selected ? (
                  <View className="h-[22px] w-[22px] rounded-full border-[6px] border-brand bg-white" />
                ) : (
                  <View className="h-[22px] w-[22px] rounded-full border-[1.5px] border-cream-borderStrong" />
                )}
              </Pressable>
            );
          })}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
