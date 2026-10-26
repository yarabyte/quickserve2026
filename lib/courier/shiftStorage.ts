import { kvDelete, kvGet, kvSet } from "@/lib/auth/kvStore";

function key(accountId: string) {
  return `qs_courier_shift_open_${accountId}`;
}

export async function loadShiftOpen(accountId: string): Promise<number | null> {
  const raw = await kvGet(key(accountId));
  if (!raw) return null;
  const started = Number(raw);
  return Number.isFinite(started) && started > 0 ? started : null;
}

export async function saveShiftOpen(accountId: string, startedAt: number) {
  await kvSet(key(accountId), String(startedAt));
}

export async function clearShiftOpen(accountId: string) {
  await kvDelete(key(accountId));
}
