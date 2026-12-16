import {
  nextPayKey,
  orderSignature,
  paymentSignature,
  planAttempt,
  rememberCreateQuote,
  settleCreateFailure,
  tokenToReplay,
  type PurchaseAttempt,
} from "@/lib/checkout/attempt";

const base = {
  restaurantId: "REST-1",
  items: [{ item_id: "d1", quantity: 2 }],
  tip: 200,
  deliveryMode: "standard",
  promoCode: undefined,
  address: "Rue 1",
  addressDetail: "",
  lat: 3.87,
  lng: 11.5,
};

const keys = () => {
  let n = 0;
  return () => `k${++n}`;
};

type O = { id: string };
const sigs = (method = "cash", payerRef?: string, o = base) => ({
  orderSig: orderSignature(o),
  method,
  paySig: paymentSignature({ method, payerRef }),
});

describe("signatures", () => {
  it("order signature changes with cart, tip, mode, promo, address and coords", () => {
    const s = orderSignature(base);
    expect(orderSignature({ ...base, tip: 500 })).not.toBe(s);
    expect(orderSignature({ ...base, deliveryMode: "quick_delivery" })).not.toBe(s);
    expect(orderSignature({ ...base, promoCode: "X" })).not.toBe(s);
    expect(orderSignature({ ...base, address: "Rue 2" })).not.toBe(s);
    expect(orderSignature({ ...base, lat: 3.9 })).not.toBe(s);
    expect(orderSignature({ ...base, items: [{ item_id: "d1", quantity: 3 }] })).not.toBe(s);
    expect(orderSignature({ ...base })).toBe(s);
  });
  it("payment signature changes with method and payer ref", () => {
    expect(paymentSignature({ method: "cash" })).not.toBe(
      paymentSignature({ method: "wallet" })
    );
    expect(paymentSignature({ method: "mobile_money", payerRef: "1" })).not.toBe(
      paymentSignature({ method: "mobile_money", payerRef: "2" })
    );
  });
});

describe("planAttempt", () => {
  it("starts fresh with both keys and nothing to cancel", () => {
    const plan = planAttempt<O>(null, sigs(), keys());
    expect(plan.cancelOrderId).toBeNull();
    expect(plan.attempt.createKey).not.toBe(plan.attempt.payKey);
    expect(plan.attempt.order).toBeNull();
  });

  it("reuses the very same attempt on an identical retap (idempotent retry)", () => {
    const k = keys();
    const first = planAttempt<O>(null, sigs(), k).attempt;
    first.order = { id: "ORD-1" };
    const again = planAttempt<O>(first, sigs(), k);
    expect(again.attempt).toBe(first);
    expect(again.cancelOrderId).toBeNull();
  });

  it("payment method switch after an order exists: same order, same create key, NEW pay key", () => {
    const k = keys();
    const first = planAttempt<O>(null, sigs("mobile_money", "670"), k).attempt;
    first.order = { id: "ORD-1" };
    const next = planAttempt<O>(first, sigs("cash"), k);
    expect(next.cancelOrderId).toBeNull();
    expect(next.attempt.order).toEqual({ id: "ORD-1" });
    expect(next.attempt.createKey).toBe(first.createKey);
    expect(next.attempt.payKey).not.toBe(first.payKey);
  });

  it("corrected payer ref gets a new pay key, not a new order key", () => {
    const k = keys();
    const first = planAttempt<O>(null, sigs("mobile_money", "670"), k).attempt;
    first.order = { id: "ORD-1" };
    const next = planAttempt<O>(first, sigs("mobile_money", "671"), k);
    expect(next.attempt.payKey).not.toBe(first.payKey);
    expect(next.attempt.createKey).toBe(first.createKey);
    expect(next.attempt.order?.id).toBe("ORD-1");
  });

  it("changed order fields after an unpaid order: fresh keys and cancel the old order", () => {
    const k = keys();
    const first = planAttempt<O>(null, sigs(), k).attempt;
    first.order = { id: "ORD-1" };
    const next = planAttempt<O>(first, sigs("cash", undefined, { ...base, tip: 500 }), k);
    expect(next.cancelOrderId).toBe("ORD-1");
    expect(next.attempt.order).toBeNull();
    expect(next.attempt.createKey).not.toBe(first.createKey);
    expect(next.attempt.payKey).not.toBe(first.payKey);
  });

  it("changed order fields before any order exists: nothing to cancel", () => {
    const k = keys();
    const first = planAttempt<O>(null, sigs(), k).attempt;
    const next = planAttempt<O>(first, sigs("cash", undefined, { ...base, tip: 500 }), k);
    expect(next.cancelOrderId).toBeNull();
  });

  it("method change with no order yet re-keys the create call (body differs)", () => {
    const k = keys();
    const first: PurchaseAttempt<O> = planAttempt<O>(null, sigs("wallet"), k).attempt;
    const next = planAttempt<O>(first, sigs("cash"), k);
    expect(next.attempt.createKey).not.toBe(first.createKey);
  });

  it("payer ref change with no order yet keeps the create key", () => {
    const k = keys();
    const first = planAttempt<O>(null, sigs("mobile_money", "670"), k).attempt;
    const next = planAttempt<O>(first, sigs("mobile_money", "671"), k);
    expect(next.attempt.createKey).toBe(first.createKey);
    expect(next.attempt.payKey).not.toBe(first.payKey);
  });
});

describe("nextPayKey", () => {
  it("reuses the key for the same payment, renews it for another", () => {
    const k = keys();
    const a = nextPayKey(null, "cash||", k);
    expect(nextPayKey(a, "cash||", k)).toBe(a);
    expect(nextPayKey(a, "card||", k).key).not.toBe(a.key);
  });
});

describe("create-order retry (lost response)", () => {
  const NOW = Date.parse("2026-12-16T10:00:00Z");
  const quote = (expires_at?: string) => ({ quote_token: "QT-1", expires_at });
  const started = () => {
    const k = keys();
    const attempt = planAttempt<O>(null, sigs(), k).attempt;
    return { k, attempt };
  };

  it("a first tap has nothing to replay", () => {
    const { k, attempt } = started();
    expect(tokenToReplay(attempt, NOW, k)).toBeNull();
  });

  it("replays the SAME token and key while the quote is still valid", () => {
    const { k, attempt } = started();
    const key = attempt.createKey;
    rememberCreateQuote(attempt, quote("2026-12-16T10:05:00Z"), NOW);
    // The answer was lost (network): outcome unknown, nothing is reset.
    settleCreateFailure(attempt, true, k);
    expect(tokenToReplay(attempt, NOW + 30_000, k)).toBe("QT-1");
    expect(attempt.createKey).toBe(key);
  });

  it("an expired token is dropped and the create key is renewed with it", () => {
    const { k, attempt } = started();
    const key = attempt.createKey;
    rememberCreateQuote(attempt, quote("2026-12-16T10:05:00Z"), NOW);
    expect(tokenToReplay(attempt, NOW + 6 * 60_000, k)).toBeNull();
    expect(attempt.createKey).not.toBe(key);
    expect(attempt.createQuote).toBeNull();
  });

  it("a definite refusal (4xx) closes the attempt: new key, new quote", () => {
    const { k, attempt } = started();
    const key = attempt.createKey;
    rememberCreateQuote(attempt, quote("2026-12-16T10:05:00Z"), NOW);
    settleCreateFailure(attempt, false, k);
    expect(attempt.createKey).not.toBe(key);
    expect(tokenToReplay(attempt, NOW, k)).toBeNull();
  });

  it("a quote without a usable expiry is never replayed", () => {
    const { k, attempt } = started();
    rememberCreateQuote(attempt, quote(undefined), NOW);
    expect(tokenToReplay(attempt, NOW + 1, k)).toBeNull();
    rememberCreateQuote(attempt, quote("pas une date"), NOW);
    expect(tokenToReplay(attempt, NOW + 1, k)).toBeNull();
  });

  it("an unchanged retap keeps the memo (same attempt object)", () => {
    const { k, attempt } = started();
    rememberCreateQuote(attempt, quote("2026-12-16T10:05:00Z"), NOW);
    const again = planAttempt<O>(attempt, sigs(), k).attempt;
    expect(again).toBe(attempt);
    expect(tokenToReplay(again, NOW, k)).toBe("QT-1");
  });

  it("changed order fields start a fresh attempt without the old token", () => {
    const { k, attempt } = started();
    rememberCreateQuote(attempt, quote("2026-12-16T10:05:00Z"), NOW);
    const next = planAttempt<O>(attempt, sigs("cash", undefined, { ...base, tip: 900 }), k).attempt;
    expect(tokenToReplay(next, NOW, k)).toBeNull();
  });
});
