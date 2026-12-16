/** Aide à l'encaissement en espèces à la remise. Montants en francs CFA entiers. */

const ROUND_STEPS = [500, 1000, 2000, 5000, 10000, 20000, 50000];

/** « 20 000 » ou « 20000 » → 20000. Vide ou illisible → null. */
export function parseAmount(text: string): number | null {
  const digits = (text ?? "").replace(/[\s  ]/g, "");
  if (!/^\d{1,9}$/.test(digits)) return null;
  return Number(digits);
}

/** Monnaie à rendre : jamais négative. */
export function cashChange(due: number, received: number): number {
  return Math.max(0, Math.round(received) - Math.round(due));
}

/**
 * Montants proposés d'un geste : le compte exact, puis les arrondis que le
 * client a le plus de chances d'avoir en main (billets de 1 000, 2 000, 5 000…).
 */
export function quickAmounts(due: number, max = 4): number[] {
  if (!Number.isFinite(due) || due <= 0) return [];
  const out = [Math.round(due)];
  for (const step of ROUND_STEPS) {
    const rounded = Math.ceil(due / step) * step;
    if (!out.includes(rounded)) out.push(rounded);
  }
  return out.sort((a, b) => a - b).slice(0, max);
}
