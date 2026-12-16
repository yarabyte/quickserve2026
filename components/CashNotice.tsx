import { Text, View } from "react-native";
import type { Order } from "@/lib/api/orders";
import { formatPrice } from "@/lib/format";
import { isActiveOrderStatus } from "@/lib/orderStatus";

type Props = {
  order: Pick<Order, "payment_method" | "total_cash" | "total_charged" | "status"> | null;
};

/**
 * Rappel pour une commande payée en espèces : combien préparer. Le livreur
 * déclare ce qu'il a reçu et le client en est notifié avec la monnaie à rendre.
 */
export function CashNotice({ order }: Props) {
  if (!order || order.payment_method !== "cash" || !isActiveOrderStatus(order.status)) {
    return null;
  }
  const due = order.total_cash ?? order.total_charged;
  if (!(due > 0)) return null;
  return (
    <View
      className="mb-4 rounded-2xl border border-brand/25 bg-brand-tint px-4 py-3.5"
      accessible
      accessibilityLabel={`Paiement en espèces à la livraison. Préparez ${due} francs CFA, de préférence le compte juste.`}
    >
      <Text className="text-[15px] font-extrabold text-brand-dark">
        Paiement en espèces à la livraison
      </Text>
      <Text className="mt-1 text-[15px] font-medium leading-5 text-ink-soft">
        {`Préparez ${formatPrice(due)}, de préférence le compte juste. Vous serez notifié du montant que le livreur déclare avoir reçu.`}
      </Text>
    </View>
  );
}
