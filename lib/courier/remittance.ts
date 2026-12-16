export type RemittanceParse =
  | { ok: true; amount: number }
  | { ok: false; error: string | null };

/**
 * Reads the cash amount the courier types for a remittance. Only whole francs
 * (XAF has no decimals), digits and spaces as thousand separators. An empty
 * field is not an error yet (`error: null`).
 */
export function parseRemittanceAmount(
  raw: string,
  balance?: number | null
): RemittanceParse {
  const compact = raw.replace(/[\s  ]/g, "");
  if (!compact) return { ok: false, error: null };
  if (!/^\d+$/.test(compact)) {
    return { ok: false, error: "Saisissez un montant en francs, chiffres uniquement." };
  }
  const amount = Number(compact);
  if (!Number.isSafeInteger(amount) || amount < 1) {
    return { ok: false, error: "Saisissez un montant supérieur à 0." };
  }
  if (balance != null && Number.isFinite(balance) && amount > balance) {
    return {
      ok: false,
      error: "Le montant dépasse les espèces que vous détenez.",
    };
  }
  return { ok: true, amount };
}
