import type {
  MobileMoneyProvider,
  PaymentMethodKind,
} from "@/lib/api/orders";

export type ClientPaymentMethod = {
  id: string;
  method: PaymentMethodKind;
  provider?: MobileMoneyProvider;
  label: string;
  brand: string;
  needsPayerRef?: boolean;
};

export const CLIENT_PAYMENT_METHODS: ClientPaymentMethod[] = [
  {
    id: "cash",
    method: "cash",
    label: "Espèces à la livraison",
    brand: "Cash",
  },
  {
    id: "wallet",
    method: "wallet",
    label: "Portefeuille Quick Serve",
    brand: "Wallet",
  },
  {
    id: "mtn",
    method: "mobile_money",
    provider: "mtn_momo",
    label: "MTN Mobile Money",
    brand: "MTN",
    needsPayerRef: true,
  },
  {
    id: "orange",
    method: "mobile_money",
    provider: "orange_money",
    label: "Orange Money",
    brand: "Orange",
    needsPayerRef: true,
  },
  {
    id: "fapshi",
    method: "mobile_money",
    provider: "fapshi",
    label: "Mobile Money (MTN ou Orange)",
    brand: "Fapshi",
    needsPayerRef: true,
  },
  {
    id: "card",
    method: "card",
    label: "Carte bancaire",
    brand: "Carte",
  },
];

/** Fournisseurs qui n'existent que si le serveur les a activés. */
const SERVER_ENABLED_PROVIDERS: ReadonlySet<string> = new Set(["fapshi"]);

/**
 * Un fournisseur à activation serveur n'est proposé que si `GET /config` le liste.
 * Sans liste (ancien serveur, config pas encore chargée), il reste masqué : mieux vaut
 * ne pas l'afficher que de proposer un moyen qui échouerait au paiement.
 */
export function isProviderAvailable(
  provider: string | undefined,
  available: readonly string[] | null | undefined
): boolean {
  if (!provider || !SERVER_ENABLED_PROVIDERS.has(provider)) return true;
  return Array.isArray(available) && available.includes(provider);
}

export function availablePaymentMethods(
  available: readonly string[] | null | undefined
): ClientPaymentMethod[] {
  return CLIENT_PAYMENT_METHODS.filter((m) => isProviderAvailable(m.provider, available));
}

export function getClientPaymentMethod(id: string) {
  return (
    CLIENT_PAYMENT_METHODS.find((m) => m.id === id) ?? CLIENT_PAYMENT_METHODS[0]
  );
}

/** Local digits expected by HR-Skills Pay (example: 670000000). */
export function momoPayerRef(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("237") && digits.length > 9) {
    return digits.slice(3);
  }
  if (digits.startsWith("0") && digits.length > 1) {
    return digits.slice(1);
  }
  return digits;
}
