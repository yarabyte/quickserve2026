import { ApiError, authedRequest } from "@/lib/api/client";
import { newIdempotencyKey } from "@/lib/auth/uuid";

export const TOPUP_MIN_XAF = 500;
export const TOPUP_MAX_XAF = 200_000;

export type Wallet = {
  id: string;
  owner_id: string;
  currency: string;
  balance: number;
  frozen: boolean;
  withdrawable: boolean;
};

export type WalletTransaction = {
  id: number;
  order_id?: string;
  kind: string;
  amount: number;
  balance_after: number;
  memo?: string;
  created_at: string;
};

export type WalletResponse = {
  wallet: Wallet;
  transactions: WalletTransaction[];
};

export function getWallet(signal?: AbortSignal) {
  return authedRequest<WalletResponse>("/wallet?currency=XAF", { signal });
}

export type WalletTopupStatus =
  | "pending"
  | "succeeded"
  | "failed"
  | "expired"
  | string;

export type WalletTopup = {
  id: string;
  currency?: string;
  amount?: number;
  method?: string;
  provider?: string;
  reference?: string;
  status: WalletTopupStatus;
  redirect_url?: string;
  created_at?: string;
  settled_at?: string;
};

export function createWalletTopup(
  body: {
    amount: number;
    method: "mobile_money" | "card";
    provider?: "mtn_momo" | "orange_money" | "fapshi" | "card";
    payer_ref?: string;
    return_url?: string;
  },
  idempotencyKey: string = newIdempotencyKey()
) {
  return authedRequest<WalletTopup>("/wallet/topups", {
    method: "POST",
    body,
    idempotencyKey,
  });
}

export function isTopupTerminal(status: string) {
  return status === "succeeded" || status === "failed" || status === "expired";
}

function readAmount(raw: Record<string, unknown>, key: string) {
  const value = raw[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export function topupIdFromError(err: unknown) {
  if (!(err instanceof ApiError)) return undefined;
  const id = err.problem.raw.topup_id;
  return typeof id === "string" && id.trim() ? id : undefined;
}

export function explainTopupError(err: unknown) {
  if (!(err instanceof ApiError)) {
    return err instanceof Error ? err.message : "Recharge impossible.";
  }
  const { code, userMessage, raw } = err.problem;
  if (code === "topup_limit") {
    const min = readAmount(raw, "min");
    const max = readAmount(raw, "max");
    const maxBalance = readAmount(raw, "max_balance");
    const daily = readAmount(raw, "daily_max");
    const rules = [
      min != null && max != null
        ? `Entre ${min.toLocaleString("fr-FR")} et ${max.toLocaleString("fr-FR")} XAF par recharge.`
        : "",
      maxBalance != null
        ? `Solde maximum ${maxBalance.toLocaleString("fr-FR")} XAF.`
        : "",
      daily != null
        ? `Cumul sur 24 h : ${daily.toLocaleString("fr-FR")} XAF.`
        : "",
    ].filter(Boolean);
    return [userMessage, ...rules].join(" ");
  }
  if (code === "wallet_frozen") {
    return "Ce portefeuille est gelé. Contactez le support.";
  }
  if (code === "provider_required") {
    return "Choisissez MTN Mobile Money ou Orange Money.";
  }
  if (code === "payer_ref_invalid") {
    return userMessage || "Indiquez un numéro Mobile Money camerounais.";
  }
  if (code === "payment_provider_unavailable") {
    return "L’opérateur n’a pas répondu. Le suivi de la recharge continue.";
  }
  if (code === "payment_method_unavailable") {
    return "Ce moyen de recharge n’est pas disponible pour le moment.";
  }
  return userMessage;
}

export function getWalletTopup(topupId: string, signal?: AbortSignal) {
  return authedRequest<WalletTopup>(
    `/wallet/topups/${encodeURIComponent(topupId)}`,
    { signal }
  );
}
