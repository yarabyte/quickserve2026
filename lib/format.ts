/**
 * Whole amount grouped by thousands with no-break spaces: 87 800.
 * Done by hand because Intl output differs between Hermes builds (U+202F or
 * nothing at all on some Android devices), which made figures run together.
 */
export function formatAmount(amount: number) {
  const n = Math.round(Number.isFinite(amount) ? amount : 0);
  const grouped = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00A0");
  return n < 0 ? `\u2212${grouped}` : grouped;
}

/** 87 800 XAF, with a no-break space so the currency never wraps alone. */
export function formatPrice(amount: number) {
  return `${formatAmount(amount)}\u00A0XAF`;
}

const MONTHS_FR = [
  "janvier", "février", "mars", "avril", "mai", "juin",
  "juillet", "août", "septembre", "octobre", "novembre", "décembre",
];

/**
 * "15 décembre 2026" from an ISO date, in the device's local time. Built by
 * hand for the same reason as formatAmount. Returns "" for an unreadable date.
 */
export function formatDateFr(iso?: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getDate()}\u00A0${MONTHS_FR[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatDistanceM(meters?: number | null) {
  if (meters == null || !Number.isFinite(meters)) return "";
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1).replace(".", ",")} km`;
}

export function formatDurationSec(totalSec: number) {
  const sec = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h <= 0) return `${m} min`;
  return `${h}h${m.toString().padStart(2, "0")}`;
}
