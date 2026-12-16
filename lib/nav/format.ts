/** "350 m" under a kilometre (rounded to 10 m), "1,2 km" above. */
export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return "";
  if (meters < 1000) {
    const rounded = Math.max(10, Math.round(meters / 10) * 10);
    return rounded >= 1000 ? "1 km" : `${rounded} m`;
  }
  const km = Math.round(meters / 100) / 10;
  return `${String(km).replace(".", ",")} km`;
}

/** "1 min" at the least, "45 min", then "1 h 05". */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "";
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h} h ${String(m).padStart(2, "0")}`;
}
