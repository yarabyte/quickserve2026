import { useCallback, useRef, useState } from "react";
import { Linking } from "react-native";
import { useProfile } from "@/context/ProfileContext";
import { ApiError } from "@/lib/api/client";
import { payOrder, type OrderStatus } from "@/lib/api/orders";
import { newIdempotencyKey } from "@/lib/auth/uuid";
import { momoPayerRef } from "@/lib/payments";
import {
  nextPayKey,
  paymentSignature,
  type PayKeyState,
} from "@/lib/checkout/attempt";
import {
  UNSAFE_REDIRECT_MESSAGE,
  isSafeRedirectUrl,
} from "@/lib/checkout/safeUrl";

function returnUrl(orderId: string) {
  if (typeof window !== "undefined" && window.location?.origin) {
    return `${window.location.origin}/order/${encodeURIComponent(orderId)}`;
  }
  return `quickserve://order/${encodeURIComponent(orderId)}`;
}

/**
 * Pay again on an EXISTING order (never creates one). A new payment method or
 * payer number gets a new pay idempotency key; a plain retap reuses the key.
 */
export function useRepayOrder(orderId: string | undefined) {
  const { selectedPayment, profile } = useProfile();
  const [payerRef, setPayerRef] = useState(profile.phone);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const keyRef = useRef<PayKeyState | null>(null);
  const busyRef = useRef(false);

  const repay = useCallback(async (): Promise<OrderStatus | null> => {
    if (!orderId || busyRef.current) return null;
    setError("");
    if (selectedPayment.needsPayerRef && !momoPayerRef(payerRef)) {
      setError("Indiquez le numéro Mobile Money.");
      return null;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      const ref = selectedPayment.needsPayerRef ? momoPayerRef(payerRef) : undefined;
      keyRef.current = nextPayKey(
        keyRef.current,
        paymentSignature({
          method: selectedPayment.method,
          provider: selectedPayment.provider,
          payerRef: ref,
        }),
        newIdempotencyKey
      );
      const paid = await payOrder(
        orderId,
        {
          method: selectedPayment.method,
          provider:
            selectedPayment.method === "mobile_money"
              ? selectedPayment.provider
              : selectedPayment.method === "card"
                ? "card"
                : undefined,
          payer_ref: ref,
          return_url:
            selectedPayment.method === "card" ? returnUrl(orderId) : undefined,
        },
        keyRef.current.key
      );
      if (paid.redirect_url) {
        if (isSafeRedirectUrl(paid.redirect_url)) {
          void Linking.openURL(paid.redirect_url.trim()).catch(() => undefined);
        } else {
          setError(UNSAFE_REDIRECT_MESSAGE);
        }
      }
      return paid.status;
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.problem.code === "wallet_insufficient_funds"
            ? `${err.problem.userMessage} Vous pouvez payer en espèces.`
            : err.problem.userMessage
          : "Le paiement n’a pas abouti. Réessayez."
      );
      return null;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [orderId, payerRef, selectedPayment]);

  return { selectedPayment, payerRef, setPayerRef, busy, error, repay };
}
