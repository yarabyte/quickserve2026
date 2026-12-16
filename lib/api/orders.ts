import { authedRequest } from "@/lib/api/client";
import { newIdempotencyKey } from "@/lib/auth/uuid";
import { createIntentStore, runIntent } from "@/lib/api/intent";

export type OrderStatus =
  | "DRAFT"
  | "PAYMENT_PENDING"
  | "PAID"
  | "ACCEPTED"
  | "PREPARING"
  | "COURIER_ASSIGNED"
  | "AT_RESTAURANT"
  | "READY"
  | "PICKED_UP"
  | "DELIVERING"
  | "AT_CLIENT"
  | "DELIVERED"
  | "DELIVERY_FAILED"
  | "CANCELLED";

export type PaymentMethodKind = "cash" | "wallet" | "mobile_money" | "card";
export type DeliveryMode = "standard" | "quick_delivery";
/**
 * `fapshi` : un seul fournisseur pour MTN et Orange (l'opérateur est déduit du numéro).
 * Il n'est proposé que si le serveur le liste dans `payment_providers` (GET /config).
 */
export type MobileMoneyProvider = "mtn_momo" | "orange_money" | "fapshi";

export type QuoteItem = {
  item_id: string;
  quantity: number;
};

export type OrderQuote = {
  currency: string;
  items_gross: number;
  promo_discount: number;
  items_net: number;
  tax_items: number;
  items_base: number;
  delivery_fee: number;
  service_fee: number;
  small_order_fee: number;
  tip: number;
  total_charged: number;
  total_cash: number;
  cash_rounding: number;
};

export type QuoteAdjustment = {
  code?: string;
  kind?: string;
  label?: string;
  amount?: number;
  explanation?: string;
};

export type QuoteWallet = {
  balance?: number;
  required?: number;
  sufficient?: boolean;
  missing?: number;
  topup_endpoint?: string;
};

export type QuoteResponse = {
  quote: OrderQuote;
  quote_token: string;
  expires_at: string;
  zone_id: string;
  zone_name?: string;
  delivery_mode: DeliveryMode;
  adjustments?: QuoteAdjustment[];
  availability_premium?: QuoteAdjustment;
  wallet?: QuoteWallet;
  promised_duration_sec?: number;
  estimated_delivery_at?: string;
  eta_range?: { min_sec?: number; max_sec?: number };
  transparency?: string;
  route?: { distance_m?: number; source?: string };
};

export type Order = {
  id: string;
  version?: number;
  status: OrderStatus;
  client_id?: string;
  restaurant_id: string;
  restaurant_name?: string;
  country_code?: string;
  currency_code?: string;
  currency?: string;
  payment_method: PaymentMethodKind;
  delivery_mode?: DeliveryMode;
  items_gross: number;
  promo_discount: number;
  items_net: number;
  tax_items?: number;
  items_base?: number;
  delivery_fee: number;
  service_fee: number;
  small_order_fee?: number;
  tip: number;
  total_charged: number;
  total_cash?: number;
  cash_rounding?: number;
  promo_funded_amount?: number;
  dropoff_lat?: number;
  dropoff_lng?: number;
  dropoff_address?: string;
  dropoff_notes?: string;
  item_adjustments?: ItemAdjustment[];
  created_at: string;
  updated_at?: string;
  item_count?: number;
  rated?: boolean;
  express_surcharge?: number;
};

export type OrderListItem = {
  id: string;
  status: OrderStatus;
  restaurant_id: string;
  restaurant_name: string;
  currency: string;
  total_charged: number;
  item_count: number;
  payment_method: PaymentMethodKind;
  rated: boolean;
  created_at: string;
  delivered_at?: string;
  delivery_mode?: DeliveryMode;
  express_surcharge?: number;
  route_version?: number;
};

export type OrdersPage = {
  items: OrderListItem[];
  next_cursor?: string | null;
  has_more?: boolean;
};

export type PayRequest = {
  method: PaymentMethodKind;
  provider?: MobileMoneyProvider | "card";
  payer_ref?: string;
  return_url?: string;
};

export type PayResponse = {
  order_id: string;
  status: OrderStatus;
  method: PaymentMethodKind;
  provider?: string;
  reference?: string;
  redirect_url?: string;
  fallback?: string;
};

export type TrackingResponse = {
  order_id: string;
  status: OrderStatus;
  live: boolean;
  stream_url?: string;
  poll_url?: string;
  courier_id?: string;
  courier_name?: string;
  dropoff_lat?: number;
  dropoff_lng?: number;
  message?: string;
  waiting_limit_sec?: number;
  waiting_since?: string;
};

export type CourierPosition = {
  lat: number;
  lng: number;
  ts: number;
  heading?: number;
};

export type DeliveryCode = {
  order_id: string;
  code: string;
  expires_at: string;
  /** Contenu du QR code (`QS1.<commande>.<code>`). Absent sur un ancien serveur. */
  qr_payload?: string;
  /** 5 essais ratés : le code ne vaut plus tant qu'il n'est pas régénéré. */
  locked?: boolean;
  attempts_left?: number;
  refreshes_left?: number;
};

export type CancellationPreview = {
  order_id: string;
  status: OrderStatus;
  cancelable: boolean;
  fee: number;
  refund: number;
  currency: string;
  charged_to?: string;
};

export type RateOrderInput = {
  punctuality: number;
  respect: number;
  communication: number;
  orderCare: number;
  restaurant_rating?: number;
  comment?: string;
};

export type CourierRating = {
  orderId: string;
  courierId?: string;
  criteria: {
    punctuality: number;
    respect: number;
    communication: number;
    orderCare: number;
  };
  score: number;
  comment?: string;
  createdAt: string;
};

export function quoteOrder(
  body: {
    restaurant_id: string;
    items: QuoteItem[];
    dropoff_lat: number;
    dropoff_lng: number;
    tip?: number;
    delivery_mode?: DeliveryMode;
    promo_code?: string;
  },
  signal?: AbortSignal
) {
  return authedRequest<QuoteResponse>("/orders/quote", {
    method: "POST",
    body,
    signal,
  });
}

/**
 * `idempotencyKey`: one key per user action. Pass the SAME key when retrying
 * the same action (double tap, network retry) so the server never creates a
 * second order / payment. Omit only for a brand-new action.
 */
export function createOrder(
  body: {
    quote_token: string;
    payment_method: PaymentMethodKind;
    dropoff_lat: number;
    dropoff_lng: number;
    dropoff_address: string;
    dropoff_notes?: string;
  },
  idempotencyKey: string = newIdempotencyKey()
) {
  return authedRequest<Order>("/orders", {
    method: "POST",
    body,
    idempotencyKey,
  });
}

export function payOrder(
  orderId: string,
  body: PayRequest,
  idempotencyKey: string = newIdempotencyKey()
) {
  return authedRequest<PayResponse>(
    `/orders/${encodeURIComponent(orderId)}/pay`,
    {
      method: "POST",
      body,
      idempotencyKey,
    }
  );
}

export function getOrder(orderId: string, signal?: AbortSignal) {
  return authedRequest<Order>(`/orders/${encodeURIComponent(orderId)}`, {
    signal,
  });
}

export function listOrders(
  params: { status?: string; cursor?: string; limit?: number } = {},
  signal?: AbortSignal
) {
  const q = new URLSearchParams();
  if (params.status) q.set("status", params.status);
  if (params.cursor) q.set("cursor", params.cursor);
  if (params.limit != null) q.set("limit", String(params.limit));
  const qs = q.toString();
  return authedRequest<OrdersPage>(qs ? `/orders?${qs}` : "/orders", {
    signal,
  });
}

export function getOrderTracking(orderId: string, signal?: AbortSignal) {
  return authedRequest<TrackingResponse>(
    `/orders/${encodeURIComponent(orderId)}/tracking`,
    { signal }
  );
}

export function getCourierPosition(courierId: string, signal?: AbortSignal) {
  return authedRequest<CourierPosition>(
    `/courier/position/${encodeURIComponent(courierId)}`,
    { signal }
  );
}

export function getDeliveryCode(orderId: string, signal?: AbortSignal) {
  return authedRequest<DeliveryCode>(
    `/orders/${encodeURIComponent(orderId)}/delivery-code`,
    { signal }
  );
}

/**
 * Remplace le code de remise (perdu, expiré, bloqué). L'ancien cesse de valoir.
 * La clé suit le code qu'on remplace (`previousExpiry`) : deux appuis sur le
 * même code ne consomment qu'une régénération, le code suivant a sa clé.
 */
export function refreshDeliveryCode(orderId: string, previousExpiry = "expired") {
  return authedRequest<DeliveryCode>(
    `/orders/${encodeURIComponent(orderId)}/delivery-code/refresh`,
    {
      method: "POST",
      idempotencyKey: `delivery-code-refresh:${orderId}:${previousExpiry}`,
    }
  );
}

export function getCancellation(orderId: string, signal?: AbortSignal) {
  return authedRequest<CancellationPreview>(
    `/orders/${encodeURIComponent(orderId)}/cancellation`,
    { signal }
  );
}

/**
 * One stable key per order while an annulation's outcome is unknown (timeout,
 * network, 5xx): a retry replays the same request. A fresh key would hit an
 * order that is already cancelled and come back as "annulation impossible".
 */
const cancelIntents = createIntentStore();

export function cancelOrder(orderId: string, reason: string) {
  return runIntent(
    cancelIntents,
    `cancel:${orderId}`,
    { reason },
    ({ key, body }) =>
      authedRequest<Order>(`/orders/${encodeURIComponent(orderId)}/cancel`, {
        method: "POST",
        body,
        idempotencyKey: key,
      })
  );
}

export type OrderEta = {
  order_id?: string;
  status?: string;
  live?: boolean;
  remaining_sec?: number;
  remaining_min?: number;
  eta_min?: number;
  eta_max?: number;
  eta_at?: string;
  range?: { min_sec?: number; max_sec?: number };
  attribution?: string;
  message?: string;
  /**
   * Tracé restant du livreur jusqu'au client, `[lng, lat]`, calculé par le
   * serveur. Absent quand le routage est indisponible : l'app ne dessine alors
   * aucun faux tracé.
   */
  route?: { distance_meters?: number; coordinates?: number[][] } | null;
  /** Dernière position connue du livreur, utile avant le premier point du flux. */
  courier?: { lat?: number; lng?: number; at?: string } | null;
};

export type ItemAdjustment = {
  id: string;
  status?: string;
  item_name?: string;
  proposal?: string;
};

export type ClaimReason =
  | "missing_item"
  | "wrong_item"
  | "quality"
  | "late"
  | "damaged"
  | "not_delivered"
  | "other";

export function getOrderEta(orderId: string, signal?: AbortSignal) {
  return authedRequest<OrderEta>(
    `/orders/${encodeURIComponent(orderId)}/eta`,
    { signal, headers: { "Cache-Control": "no-store" } }
  );
}

export type AddressChange = {
  order: Order;
  previous_total?: number;
  new_total?: number;
  delivery_fee?: number;
  change_commission?: number;
};

export async function updateDeliveryAddress(
  orderId: string,
  body: {
    lat?: number;
    lng?: number;
    address: string;
    notes?: string;
  }
) {
  const raw = await authedRequest<unknown>(
    `/orders/${encodeURIComponent(orderId)}/delivery-address`,
    {
      method: "PATCH",
      body,
      idempotencyKey: newIdempotencyKey(),
    }
  );
  const envelope =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  const nested =
    envelope?.order && typeof envelope.order === "object"
      ? (envelope.order as Order)
      : null;
  if (nested?.id) {
    return {
      order: nested,
      previous_total:
        typeof envelope?.previous_total === "number"
          ? envelope.previous_total
          : undefined,
      new_total:
        typeof envelope?.new_total === "number" ? envelope.new_total : undefined,
      delivery_fee:
        typeof envelope?.delivery_fee === "number"
          ? envelope.delivery_fee
          : undefined,
      change_commission:
        typeof envelope?.change_commission === "number"
          ? envelope.change_commission
          : undefined,
    } satisfies AddressChange;
  }
  return { order: raw as Order } satisfies AddressChange;
}

export function claimOrder(
  orderId: string,
  body: { kind: ClaimReason; description?: string; item_ids?: string[] }
) {
  return authedRequest<unknown>(
    `/orders/${encodeURIComponent(orderId)}/claim`,
    {
      method: "POST",
      body,
      idempotencyKey: newIdempotencyKey(),
    }
  );
}

export function decideItemAdjustment(
  orderId: string,
  adjustmentId: string,
  decision: "accept" | "reject"
) {
  return authedRequest<Order>(
    `/orders/${encodeURIComponent(orderId)}/item-adjustments/${encodeURIComponent(adjustmentId)}/decision`,
    {
      method: "POST",
      body: { decision },
      idempotencyKey: newIdempotencyKey(),
    }
  );
}

export function rateOrder(orderId: string, body: RateOrderInput) {
  return authedRequest<CourierRating>(
    `/orders/${encodeURIComponent(orderId)}/rating`,
    {
      method: "POST",
      body,
      idempotencyKey: newIdempotencyKey(),
    }
  );
}
