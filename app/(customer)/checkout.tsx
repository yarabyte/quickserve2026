import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Clock, CreditCard, MapPin } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { SelectableRow } from "@/components/ui/SelectableRow";
import { useAuth } from "@/context/AuthContext";
import { useBootstrap } from "@/context/BootstrapContext";
import { useCart } from "@/context/CartContext";
import { useOrderTracking } from "@/context/OrderTrackingContext";
import { useProfile } from "@/context/ProfileContext";
import { ApiError } from "@/lib/api/client";
import {
  createOrder,
  payOrder,
  quoteOrder,
  type DeliveryMode,
  type QuoteResponse,
} from "@/lib/api/orders";
import { trackDiscovery } from "@/lib/api/discovery";
import { getWallet } from "@/lib/api/wallet";
import { authRoutes } from "@/lib/auth/appRoutes";
import { formatPrice } from "@/lib/format";
import { momoPayerRef } from "@/lib/payments";
import { shortOrderNumber } from "@/lib/orderStatus";
import { COVERED_FALLBACK_COORDS } from "@/lib/api/zones";
import { getRestaurantMeta } from "@/lib/restaurantMetaCache";
import { softShadow } from "@/lib/shadows";

const TIP_PRESETS = [0, 200, 500, 1000] as const;

function InfoRow({
  icon,
  label,
  value,
  onEdit,
  darkIcon = false,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  onEdit: () => void;
  darkIcon?: boolean;
}) {
  return (
    <View
      style={softShadow}
      className="flex-row items-center gap-3.5 rounded-[20px] border border-cream-border bg-white p-4"
    >
      <View
        className={`h-11 w-11 items-center justify-center rounded-[13px] ${
          darkIcon ? "bg-ink" : "bg-brand-tint"
        }`}
      >
        {icon}
      </View>
      <View className="min-w-0 flex-1">
        <Text className="text-[12px] font-bold tracking-wide text-ink-muted">
          {label}
        </Text>
        <Text className="mt-0.5 text-[15px] font-bold text-ink" numberOfLines={2}>
          {value}
        </Text>
      </View>
      <Pressable onPress={onEdit} hitSlop={8}>
        <Text className="text-[13px] font-bold text-brand">Modifier</Text>
      </Pressable>
    </View>
  );
}

function cardReturnUrl(orderId: string) {
  if (typeof window !== "undefined" && window.location?.origin) {
    return `${window.location.origin}/order/${encodeURIComponent(orderId)}`;
  }
  return `quickserve://order/${encodeURIComponent(orderId)}`;
}

export default function Checkout() {
  const insets = useSafeAreaInsets();
  const cart = useCart();
  const { session } = useAuth();
  const { coords, restaurants, zone } = useBootstrap();
  const {
    profile,
    deliveryMode,
    setDeliveryMode,
    appliedPromo,
    clearPromo,
    selectedPayment,
  } = useProfile();
  const { confirmOrder } = useOrderTracking();
  const [tip, setTip] = useState<number | "other">(200);
  const [customTip, setCustomTip] = useState("500");
  const [showDeliverySheet, setShowDeliverySheet] = useState(false);
  const [quote, setQuote] = useState<QuoteResponse | null>(null);
  const [quoteError, setQuoteError] = useState("");
  const [quoting, setQuoting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [payerRef, setPayerRef] = useState(profile.phone);
  const [walletBalance, setWalletBalance] = useState<number | null>(null);

  const restaurantName =
    cart.restaurantName ||
    getRestaurantMeta(cart.restaurantId ?? "")?.name ||
    restaurants.find((r) => r.id === cart.restaurantId)?.name ||
    "Restaurant";

  const discovered = restaurants.find((r) => r.id === cart.restaurantId);
  const restaurantMeta = getRestaurantMeta(cart.restaurantId ?? "");
  const restaurantOpen =
    discovered?.open_now ?? restaurantMeta?.openNow ?? true;
  const dropoff = zone?.covered
    ? coords
    : COVERED_FALLBACK_COORDS;
  const etaMin = Math.max(15, Math.round((discovered?.prep_time_sec ?? 1200) / 60));
  const etaMax = etaMin + 10;

  const tipAmount =
    tip === "other" ? Math.max(0, Math.round(parseFloat(customTip.replace(",", ".")) || 0)) : tip;

  const addressLine = [profile.address, profile.addressDetail]
    .filter(Boolean)
    .join(" · ");

  const deliveryLabel =
    deliveryMode === "quick_delivery"
      ? "Livraison Express"
      : `Standard · ${etaMin}–${etaMax} min`;

  const quoteItems = useMemo(
    () =>
      cart.items.map((it) => ({
        item_id: it.dishId,
        quantity: it.quantity,
      })),
    [cart.items]
  );

  const refreshQuote = useCallback(async () => {
    if (!session || !cart.restaurantId || cart.items.length === 0) {
      setQuote(null);
      return;
    }
    if (cart.restaurantId && !cart.restaurantId.startsWith("REST-")) {
      setQuote(null);
      setQuoteError(
        "Ce restaurant n’est pas un partenaire actif. Choisis un restaurant de la liste d’accueil."
      );
      return;
    }
    if (!restaurantOpen) {
      setQuote(null);
      setQuoteError(
        "Ce restaurant est fermé pour le moment. Choisis un restaurant ouvert (sans badge Fermé)."
      );
      return;
    }
    setQuoting(true);
    setQuoteError("");
    try {
      const next = await quoteOrder({
        restaurant_id: cart.restaurantId,
        items: quoteItems,
        dropoff_lat: dropoff.lat,
        dropoff_lng: dropoff.lng,
        tip: tipAmount,
        delivery_mode: deliveryMode,
        promo_code: appliedPromo?.code,
      });
      setQuote(next);
      trackDiscovery({
        restaurantId: cart.restaurantId,
        kind: "quote",
      });
    } catch (err) {
      setQuote(null);
      if (err instanceof ApiError) {
        if (err.problem.code === "quick_delivery_unavailable") {
          setDeliveryMode("standard");
          setQuoteError("Livraison Express indisponible. Passage en standard.");
        } else if (err.problem.code === "promo_invalid") {
          clearPromo();
          setQuoteError("Code promo invalide ou épuisé.");
        } else if (err.problem.code === "restaurant_not_accepting_orders") {
          setQuoteError(
            "Ce restaurant est fermé ou n’accepte plus de commandes. Choisis un restaurant ouvert."
          );
        } else if (err.problem.code === "outside_coverage") {
          setQuoteError(
            "Cette position n’est pas encore livrée. Indique une adresse dans une zone couverte (Yaoundé)."
          );
        } else if (err.problem.code === "different_city") {
          setQuoteError(
            "Ce restaurant ne livre pas dans la ville de cette adresse."
          );
        } else if (err.problem.code === "item_unavailable") {
          setQuoteError("Un article du panier n’est plus disponible.");
        } else if (err.problem.code === "empty_cart") {
          setQuoteError("Le panier est vide.");
        } else if (err.problem.code === "cart_too_large") {
          setQuoteError("Le panier dépasse 50 articles.");
        } else if (err.problem.code === "delivery_mode_invalid") {
          setQuoteError("Ce mode de livraison n’est pas disponible.");
        } else {
          setQuoteError(err.problem.userMessage);
        }
      } else {
        setQuoteError("Impossible de calculer le devis.");
      }
    } finally {
      setQuoting(false);
    }
  }, [
    session,
    cart.restaurantId,
    cart.items.length,
    restaurantOpen,
    quoteItems,
    dropoff.lat,
    dropoff.lng,
    tipAmount,
    deliveryMode,
    appliedPromo?.code,
    setDeliveryMode,
    clearPromo,
  ]);

  useEffect(() => {
    if (!session) return;
    const t = setTimeout(() => void refreshQuote(), 250);
    return () => clearTimeout(t);
  }, [session, refreshQuote]);

  useEffect(() => {
    setPayerRef(profile.phone);
  }, [profile.phone]);

  useEffect(() => {
    if (selectedPayment.method !== "wallet" || !session) {
      setWalletBalance(null);
      return;
    }
    let cancelled = false;
    getWallet()
      .then((res) => {
        if (!cancelled) setWalletBalance(res.wallet.balance);
      })
      .catch(() => {
        if (!cancelled) setWalletBalance(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedPayment.method, session]);

  const totals = quote?.quote;
  const total = totals?.total_charged ?? 0;

  const placeOrder = async () => {
    setSubmitError("");
    if (!session) {
      router.push(authRoutes().login);
      return;
    }
    if (!cart.restaurantId || cart.items.length === 0) return;
    if (!restaurantOpen) {
      setSubmitError(
        "Ce restaurant est fermé pour le moment. Choisis un restaurant ouvert."
      );
      return;
    }
    if (!profile.address.trim()) {
      setSubmitError("Ajoute une adresse de livraison.");
      return;
    }
    if (selectedPayment.needsPayerRef && !momoPayerRef(payerRef)) {
      setSubmitError("Indique le numéro Mobile Money.");
      return;
    }

    setSubmitting(true);
    try {
      let current = quote;
      try {
          current = await quoteOrder({
            restaurant_id: cart.restaurantId,
            items: quoteItems,
            dropoff_lat: dropoff.lat,
            dropoff_lng: dropoff.lng,
            tip: tipAmount,
            delivery_mode: deliveryMode,
            promo_code: appliedPromo?.code,
          });
        setQuote(current);
      } catch (err) {
        if (err instanceof ApiError && err.problem.code === "quick_delivery_unavailable") {
          setDeliveryMode("standard");
          current = await quoteOrder({
            restaurant_id: cart.restaurantId,
            items: quoteItems,
            dropoff_lat: dropoff.lat,
            dropoff_lng: dropoff.lng,
            tip: tipAmount,
            delivery_mode: "standard",
            promo_code: appliedPromo?.code,
          });
          setQuote(current);
        } else {
          throw err;
        }
      }

      const created = await createOrder({
        quote_token: current.quote_token,
        payment_method: selectedPayment.method,
        dropoff_lat: dropoff.lat,
        dropoff_lng: dropoff.lng,
        dropoff_address: profile.address.trim(),
        dropoff_notes: profile.addressDetail.trim() || undefined,
      });

      const snapshotItems = cart.items.map((it) => ({
        name: it.name,
        quantity: it.quantity,
        price: it.price,
        note: it.note,
        image: it.image,
        dishId: it.dishId,
      }));

      let redirectUrl: string | undefined;
      let status = created.status;
      try {
        const paid = await payOrder(created.id, {
          method: selectedPayment.method,
          provider:
            selectedPayment.method === "mobile_money"
              ? selectedPayment.provider
              : selectedPayment.method === "card"
                ? "card"
                : undefined,
          payer_ref: selectedPayment.needsPayerRef
            ? momoPayerRef(payerRef)
            : undefined,
          return_url:
            selectedPayment.method === "card"
              ? cardReturnUrl(created.id)
              : undefined,
        });
        status = paid.status;
        redirectUrl = paid.redirect_url || undefined;
        if (redirectUrl) {
          void Linking.openURL(redirectUrl);
        }
      } catch (err) {
        confirmOrder({
          orderId: created.id,
          orderNumber: shortOrderNumber(created.id),
          status: created.status,
          restaurantId: created.restaurant_id,
          restaurantName,
          items: snapshotItems,
          subtotal: created.items_net,
          deliveryFee: created.delivery_fee,
          serviceFee: created.service_fee,
          discount: created.promo_discount,
          tip: created.tip,
          total: created.total_charged,
          address: profile.address,
          addressDetail: profile.addressDetail,
          paymentLabel: selectedPayment.label,
          paymentMethod: selectedPayment.method,
          deliveryLabel,
          etaMin,
          etaMax,
          placedAt: Date.now(),
        });
        if (err instanceof ApiError && err.problem.code === "wallet_insufficient_funds") {
          throw new Error(
            `${err.problem.userMessage} Tu peux payer en espèces.`
          );
        }
        throw err;
      }

      confirmOrder({
        orderId: created.id,
        orderNumber: shortOrderNumber(created.id),
        status,
        restaurantId: created.restaurant_id,
        restaurantName,
        items: snapshotItems,
        subtotal: created.items_net,
        deliveryFee: created.delivery_fee,
        serviceFee: created.service_fee,
        discount: created.promo_discount,
        tip: created.tip,
        total: created.total_charged,
        address: profile.address,
        addressDetail: profile.addressDetail,
        paymentLabel: selectedPayment.label,
        paymentMethod: selectedPayment.method,
        deliveryLabel,
        etaMin,
        etaMax,
        placedAt: Date.now(),
        redirectUrl,
      });

      cart.clearCart();
      clearPromo();
      router.replace("/(customer)/order-confirmed");
    } catch (err) {
      if (err instanceof ApiError) {
        setSubmitError(
          err.problem.code === "cash_blocked_unpaid_failure"
            ? "Le paiement en espèces est bloqué après une livraison non réglée. Paie en ligne ou contacte le support."
            : err.problem.code === "cash_not_accepted"
              ? "Ce restaurant n’accepte pas les espèces. Choisis le portefeuille, Mobile Money ou la carte."
              : err.problem.code === "quote_expired" ||
                  err.problem.code === "quote_invalid"
                ? "Le devis a expiré. Vérifie le total, puis recommande."
                : err.problem.code === "forbidden"
                  ? "Ce devis ne correspond pas à ton compte. Recalcule le panier."
                  : err.problem.userMessage
        );
      } else if (err instanceof Error) {
        setSubmitError(err.message);
      } else {
        setSubmitError("Impossible de passer la commande.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View className="flex-1 bg-cream-bg">
      <ScreenHeader title="Paiement" />

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 22, paddingBottom: 28 }}
        showsVerticalScrollIndicator={false}
      >
        {!session ? (
          <View className="mb-4 rounded-[20px] border border-cream-border bg-white p-4">
            <Text className="text-[14px] font-semibold text-ink">
              Connecte-toi pour commander.
            </Text>
            <View className="mt-3">
              <Button
                label="Se connecter"
                size="md"
                onPress={() => router.push(authRoutes().login)}
              />
            </View>
          </View>
        ) : null}

        {zone && !zone.covered ? (
          <View className="mb-4 rounded-[20px] border border-amber-200 bg-amber-50 px-4 py-3">
            <Text className="text-[13px] font-bold text-ink">
              Position hors zone livrée
            </Text>
            <Text className="mt-1 text-[12px] font-medium text-ink-muted">
              Le devis utilise Yaoundé (zone couverte). Ajoute une adresse dans
              cette zone pour une livraison réelle.
            </Text>
          </View>
        ) : null}
        {!restaurantOpen ? (
          <View className="mb-4 rounded-[20px] border border-red-200 bg-red-50 px-4 py-3">
            <Text className="text-[13px] font-bold text-red-700">
              Restaurant fermé
            </Text>
            <Text className="mt-1 text-[12px] font-medium text-ink-muted">
              Ce restaurant n’accepte pas de commande pour le moment. Reviens à
              l’accueil et choisis un restaurant sans badge « Fermé ».
            </Text>
          </View>
        ) : null}

        <View className="gap-3">
          <InfoRow
            icon={<MapPin size={20} color="#EE5A24" />}
            label="ADRESSE DE LIVRAISON"
            value={addressLine || "Ajouter une adresse"}
            onEdit={() => router.push("/(customer)/addresses")}
          />
          <InfoRow
            icon={<Clock size={20} color="#EE5A24" />}
            label="LIVRAISON"
            value={deliveryLabel}
            onEdit={() => setShowDeliverySheet(true)}
          />
          <InfoRow
            icon={<CreditCard size={20} color="#fff" />}
            label="PAIEMENT"
            value={
              selectedPayment.method === "wallet" && walletBalance != null
                ? `${selectedPayment.label} · ${formatPrice(walletBalance)}`
                : selectedPayment.label
            }
            onEdit={() => router.push("/(customer)/payment-methods")}
            darkIcon
          />
        </View>

        {selectedPayment.needsPayerRef ? (
          <View className="mt-4">
            <Text className="mb-2 text-[13px] font-bold text-ink">
              Numéro {selectedPayment.brand}
            </Text>
            <View className="h-12 flex-row items-center rounded-2xl border border-cream-border bg-white px-4">
              <TextInput
                value={payerRef}
                onChangeText={setPayerRef}
                keyboardType="phone-pad"
                placeholder="670000000"
                placeholderTextColor="#A79C8D"
                className="flex-1 text-[15px] font-semibold text-ink"
              />
            </View>
          </View>
        ) : null}

        <View className="mt-6">
          <Text className="mb-3 text-[17px] font-extrabold tracking-tight text-ink">
            Pourboire livreur
          </Text>
          <View className="flex-row flex-wrap gap-2.5">
            {TIP_PRESETS.map((amount) => {
              const selected = tip === amount;
              return (
                <Pressable
                  key={amount}
                  onPress={() => setTip(amount)}
                  className={`min-w-[72px] flex-1 items-center rounded-2xl py-3 ${
                    selected
                      ? "border-[1.5px] border-brand bg-brand-tint"
                      : "border border-cream-border bg-white"
                  }`}
                >
                  <Text
                    className={`text-[14px] ${
                      selected
                        ? "font-extrabold text-brand-dark"
                        : "font-bold text-ink-soft"
                    }`}
                  >
                    {amount === 0 ? "0" : formatPrice(amount)}
                  </Text>
                </Pressable>
              );
            })}
            <Pressable
              onPress={() => setTip("other")}
              className={`min-w-[72px] flex-1 items-center rounded-2xl py-3 ${
                tip === "other"
                  ? "border-[1.5px] border-brand bg-brand-tint"
                  : "border border-cream-border bg-white"
              }`}
            >
              <Text
                className={`text-[14px] ${
                  tip === "other"
                    ? "font-extrabold text-brand-dark"
                    : "font-bold text-ink-soft"
                }`}
              >
                Autre
              </Text>
            </Pressable>
          </View>
          {tip === "other" ? (
            <View className="mt-3 h-12 flex-row items-center rounded-2xl border border-cream-border bg-white px-4">
              <TextInput
                value={customTip}
                onChangeText={setCustomTip}
                keyboardType="number-pad"
                placeholder="Montant"
                placeholderTextColor="#A79C8D"
                className="flex-1 text-[15px] font-semibold text-ink"
              />
              <Text className="text-[15px] font-bold text-ink-muted">XAF</Text>
            </View>
          ) : null}
        </View>

        {quote?.eta_range?.min_sec != null && quote.eta_range.max_sec != null ? (
          <Text className="mt-4 text-[13px] font-semibold text-ink-soft">
            Arrivée estimée{" "}
            {Math.round(quote.eta_range.min_sec / 60)}–
            {Math.round(quote.eta_range.max_sec / 60)} min
          </Text>
        ) : null}
        {quote?.route?.distance_m != null ? (
          <Text className="mt-1 text-[12px] font-medium text-ink-muted">
            Trajet {(quote.route.distance_m / 1000).toFixed(1).replace(".", ",")} km
          </Text>
        ) : null}
        {quote?.transparency ? (
          <Text className="mt-2 text-[12px] font-medium leading-5 text-ink-muted">
            {quote.transparency}
          </Text>
        ) : null}

        {totals ? (
          <View className="mt-6 rounded-[20px] border border-cream-border bg-white px-4 py-4">
            <View className="mb-2 flex-row justify-between">
              <Text className="text-[14px] font-medium text-ink-muted">Articles</Text>
              <Text className="text-[14px] font-semibold text-ink">
                {formatPrice(totals.items_net)}
              </Text>
            </View>
            {(quote?.adjustments ?? []).map((row, index) => (
              <View key={`${row.code ?? row.label ?? "adj"}-${index}`} className="mb-2">
                <View className="flex-row justify-between">
                  <Text className="text-[14px] font-medium text-ink-muted">
                    {row.label || row.code || "Ajustement"}
                  </Text>
                  <Text className="text-[14px] font-semibold text-ink">
                    {formatPrice(row.amount ?? 0)}
                  </Text>
                </View>
                {row.explanation ? (
                  <Text className="mt-0.5 text-[11px] font-medium text-ink-muted">
                    {row.explanation}
                  </Text>
                ) : null}
              </View>
            ))}
            {quote?.wallet && quote.wallet.sufficient === false ? (
              <Text className="mb-2 text-[12px] font-semibold text-brand">
                Portefeuille insuffisant
                {typeof quote.wallet.missing === "number"
                  ? ` · il manque ${formatPrice(quote.wallet.missing)}`
                  : ""}
                . Recharge-le ou choisis un autre paiement.
              </Text>
            ) : null}
            <View className="mb-2 flex-row justify-between">
              <Text className="text-[14px] font-medium text-ink-muted">Livraison</Text>
              <Text className="text-[14px] font-semibold text-ink">
                {formatPrice(totals.delivery_fee)}
              </Text>
            </View>
            <View className="mb-2 flex-row justify-between">
              <Text className="text-[14px] font-medium text-ink-muted">
                Frais de service
              </Text>
              <Text className="text-[14px] font-semibold text-ink">
                {formatPrice(totals.service_fee)}
              </Text>
            </View>
            {totals.promo_discount > 0 ? (
              <View className="mb-2 flex-row justify-between">
                <Text className="text-[13px] font-medium text-success">
                  Promo {appliedPromo?.code}
                </Text>
                <Text className="text-[13px] font-semibold text-success">
                  −{formatPrice(totals.promo_discount)}
                </Text>
              </View>
            ) : null}
            {totals.tip > 0 ? (
              <View className="flex-row justify-between">
                <Text className="text-[14px] font-medium text-ink-muted">Pourboire</Text>
                <Text className="text-[14px] font-semibold text-ink">
                  {formatPrice(totals.tip)}
                </Text>
              </View>
            ) : null}
          </View>
        ) : quoting ? (
          <View className="mt-6 items-center py-4">
            <ActivityIndicator color="#EE5A24" />
            <Text className="mt-2 text-[13px] font-medium text-ink-muted">
              Calcul du devis…
            </Text>
          </View>
        ) : null}

        {quoteError ? (
          <Text className="mt-3 text-[13px] font-semibold text-red-500">
            {quoteError}
          </Text>
        ) : null}
        {submitError ? (
          <Text className="mt-3 text-[13px] font-semibold text-red-500">
            {submitError}
          </Text>
        ) : null}
      </ScrollView>

      <View
        className="border-t border-cream-border bg-cream-card px-[22px] pt-4"
        style={{ paddingBottom: Math.max(insets.bottom, 16) }}
      >
        <View className="mb-3.5 flex-row justify-between">
          <Text className="text-[18px] font-extrabold text-ink">Total</Text>
          <Text className="text-[18px] font-extrabold text-ink">
            {totals ? formatPrice(total) : "—"}
          </Text>
        </View>
        <Button
          label={
            totals ? `Commander · ${formatPrice(total)}` : "Commander"
          }
          onPress={() => void placeOrder()}
          loading={submitting}
          disabled={!session || !totals || submitting || quoting}
        />
      </View>

      <Modal
        visible={showDeliverySheet}
        transparent
        animationType="slide"
        onRequestClose={() => setShowDeliverySheet(false)}
      >
        <Pressable
          className="flex-1 justify-end bg-black/40"
          onPress={() => setShowDeliverySheet(false)}
        >
          <Pressable
            onPress={(e) => e.stopPropagation?.()}
            className="rounded-t-[28px] bg-cream-card px-[22px] pb-10 pt-4"
          >
            <View className="mb-4 h-1 w-10 self-center rounded-full bg-cream-borderStrong" />
            <Text className="mb-4 text-[18px] font-extrabold tracking-tight text-ink">
              Mode de livraison
            </Text>
            <View className="gap-2.5">
              {(["standard", "quick_delivery"] as DeliveryMode[]).map((mode) => (
                <SelectableRow
                  key={mode}
                  label={mode === "quick_delivery" ? "Livraison Express" : "Standard"}
                  subtitle={
                    mode === "quick_delivery"
                      ? "Plus rapide si un livreur express est disponible"
                      : `${etaMin}–${etaMax} min`
                  }
                  selected={mode === deliveryMode}
                  onPress={() => {
                    setDeliveryMode(mode);
                    setShowDeliverySheet(false);
                  }}
                />
              ))}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}
