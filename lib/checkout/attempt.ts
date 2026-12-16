/**
 * Purchase-attempt bookkeeping for checkout.
 *
 * Two independent signatures:
 *  - order signature: what is bought and where it goes (cart, drop-off, mode,
 *    tip, promo). A change means the existing unpaid order is obsolete.
 *  - payment signature: method, provider and payer reference. A change only
 *    needs a new payment on the SAME order, with a new pay idempotency key.
 */

export type OrderSigInput = {
  restaurantId: string | null;
  items: { item_id: string; quantity: number }[];
  tip: number;
  deliveryMode: string;
  promoCode?: string;
  address: string;
  addressDetail?: string;
  lat: number | null;
  lng: number | null;
};

export function orderSignature(i: OrderSigInput): string {
  return [
    i.restaurantId ?? "",
    i.items.map((it) => `${it.item_id}x${it.quantity}`).join(","),
    i.tip,
    i.deliveryMode,
    i.promoCode ?? "",
    i.address.trim(),
    (i.addressDetail ?? "").trim(),
    i.lat == null ? "" : i.lat.toFixed(5),
    i.lng == null ? "" : i.lng.toFixed(5),
  ].join("|");
}

export type PaymentSigInput = {
  method: string;
  provider?: string;
  payerRef?: string;
};

export function paymentSignature(i: PaymentSigInput): string {
  return [i.method, i.provider ?? "", i.payerRef ?? ""].join("|");
}

/**
 * The quote a `createOrder` call was sent with. The backend answers 409
 * `idempotency_key_reused` to a known key sent with a different body, and the
 * quote token is part of that body: a retry after a lost response must replay
 * the SAME token, not fetch a fresh one.
 */
export type CreateQuote = { token: string; expiresAtMs: number };

export type PurchaseAttempt<O extends { id: string }> = {
  orderSig: string;
  method: string;
  paySig: string;
  createKey: string;
  payKey: string;
  order: O | null;
  /** Set once a create call was sent; cleared when its outcome is known. */
  createQuote?: CreateQuote | null;
};

export type AttemptPlan<O extends { id: string }> = {
  attempt: PurchaseAttempt<O>;
  /** An unpaid order made obsolete by changed order fields: cancel it first. */
  cancelOrderId: string | null;
};

function fresh<O extends { id: string }>(
  orderSig: string,
  method: string,
  paySig: string,
  newKey: () => string
): PurchaseAttempt<O> {
  return {
    orderSig,
    method,
    paySig,
    createKey: newKey(),
    payKey: newKey(),
    order: null,
  };
}

/**
 * Decides what a tap on "Commander" must do. Pure: the caller commits the
 * returned attempt (after cancelling `cancelOrderId`, if any).
 */
export function planAttempt<O extends { id: string }>(
  prev: PurchaseAttempt<O> | null,
  next: { orderSig: string; method: string; paySig: string },
  newKey: () => string
): AttemptPlan<O> {
  if (!prev) {
    return {
      attempt: fresh(next.orderSig, next.method, next.paySig, newKey),
      cancelOrderId: null,
    };
  }
  if (prev.orderSig !== next.orderSig) {
    return {
      attempt: fresh(next.orderSig, next.method, next.paySig, newKey),
      cancelOrderId: prev.order?.id ?? null,
    };
  }
  if (prev.paySig === next.paySig) {
    return { attempt: prev, cancelOrderId: null };
  }
  // Only the payment changed.
  const attempt: PurchaseAttempt<O> = {
    ...prev,
    paySig: next.paySig,
    payKey: newKey(),
  };
  if (!prev.order && prev.method !== next.method) {
    // No order yet: the create body carries the method, so it needs its own key.
    attempt.method = next.method;
    attempt.createKey = newKey();
  } else if (!prev.order) {
    attempt.method = next.method;
  }
  return { attempt, cancelOrderId: null };
}

/** Re-pin an attempt to new order fields without discarding its order. */
export function adoptOrderSignature<O extends { id: string }>(
  attempt: PurchaseAttempt<O>,
  orderSig: string
): PurchaseAttempt<O> {
  return { ...attempt, orderSig };
}

/** Pay key for re-paying an existing order from the confirmation screens. */
export type PayKeyState = { paySig: string; key: string };

export function nextPayKey(
  prev: PayKeyState | null,
  paySig: string,
  newKey: () => string
): PayKeyState {
  if (prev && prev.paySig === paySig) return prev;
  return { paySig, key: newKey() };
}

/**
 * Before creating the order: the quote token to replay, or null when a fresh
 * quote is needed. A token that expired while its create call was still
 * unresolved cannot be replayed, so the create key is renewed with it (a new
 * body needs a new key). Mutates `attempt`; call it once per tap.
 */
export function tokenToReplay<O extends { id: string }>(
  attempt: PurchaseAttempt<O>,
  nowMs: number,
  newKey: () => string
): string | null {
  const memo = attempt.createQuote;
  if (!memo) return null;
  if (memo.expiresAtMs > nowMs) return memo.token;
  attempt.createQuote = null;
  attempt.createKey = newKey();
  return null;
}

/** Remember the quote a create call is about to be sent with. */
export function rememberCreateQuote<O extends { id: string }>(
  attempt: PurchaseAttempt<O>,
  quote: { quote_token: string; expires_at?: string },
  nowMs: number
): void {
  const expiresAtMs = quote.expires_at ? Date.parse(quote.expires_at) : NaN;
  // No usable expiry: never replay it, which is the safe fallback.
  attempt.createQuote = {
    token: quote.quote_token,
    expiresAtMs: Number.isFinite(expiresAtMs) ? expiresAtMs : nowMs,
  };
}

/**
 * After a failed create call. An unknown outcome (timeout, network, 5xx) keeps
 * the key and the token so the retry replays the same request. A definite
 * answer (a 4xx) closes the attempt: the next tap gets a new key and a new quote.
 */
export function settleCreateFailure<O extends { id: string }>(
  attempt: PurchaseAttempt<O>,
  outcomeUnknown: boolean,
  newKey: () => string
): void {
  if (outcomeUnknown) return;
  attempt.createQuote = null;
  attempt.createKey = newKey();
}
