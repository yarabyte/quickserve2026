export function formatPrice(amount: number) {
  const n = Math.round(Number.isFinite(amount) ? amount : 0);
  return `${n.toLocaleString("fr-FR")} XAF`;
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
