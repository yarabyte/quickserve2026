/**
 * Highest tip the app lets through. The backend enforces no ceiling of its own,
 * so a slipped digit ("20000" for "2000") would be charged as typed.
 */
export const MAX_TIP_XAF = 20_000;

/** Whole francs from what the customer typed; anything unreadable counts as 0. */
export function parseTipInput(raw: string): number {
  const n = Math.round(parseFloat(raw.replace(",", ".").replace(/\s/g, "")) || 0);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

/** A message when the tip is refused, otherwise null. */
export function tipProblem(amount: number): string | null {
  if (amount > MAX_TIP_XAF) {
    return `Le pourboire ne peut pas dépasser ${MAX_TIP_XAF.toLocaleString("fr-FR")} XAF.`;
  }
  return null;
}
