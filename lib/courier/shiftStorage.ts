import { kvDelete, kvGet, kvSet } from "@/lib/auth/kvStore";

/**
 * A reopened app goes back online only if it was alive recently. Past this
 * silence the courier is treated as offline: the shift flag of a phone that
 * was switched off in the evening must not put it online the next morning.
 */
export const SHIFT_RESTORE_MAX_IDLE_MS = 30 * 60_000;

function key(accountId: string) {
  return `qs_courier_shift_open_${accountId}`;
}

function seenKey(accountId: string) {
  return `qs_courier_shift_seen_${accountId}`;
}

function toTime(raw: string | null): number | null {
  if (!raw) return null;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : null;
}

export async function loadShiftOpen(accountId: string): Promise<number | null> {
  return toTime(await kvGet(key(accountId)));
}

export async function saveShiftOpen(accountId: string, startedAt: number) {
  await kvSet(key(accountId), String(startedAt));
  await kvSet(seenKey(accountId), String(Date.now()));
}

/** Last moment the app proved it was alive during the shift (best effort). */
export async function touchShiftSeen(accountId: string, now = Date.now()) {
  try {
    await kvSet(seenKey(accountId), String(now));
  } catch {
    // A failed heartbeat only makes the next restore stricter.
  }
}

export async function clearShiftOpen(accountId: string) {
  await kvDelete(key(accountId));
  try {
    await kvDelete(seenKey(accountId));
  } catch {
    // The shift flag is gone; a stray heartbeat alone restores nothing.
  }
}

/**
 * Whether a stored shift may be resumed. Without a heartbeat (a flag written
 * by an older version) the start of the shift stands in for it.
 */
export function isShiftRestorable(
  startedAt: number,
  seenAt: number | null,
  now: number
): boolean {
  const lastAlive = Math.max(startedAt, seenAt ?? 0);
  return now - lastAlive <= SHIFT_RESTORE_MAX_IDLE_MS;
}

export type ShiftRestore =
  | { kind: "none" }
  | { kind: "resume"; startedAt: number }
  | { kind: "stale"; startedAt: number };

/** The stored shift, and whether the phone may go back online with it. */
export async function loadShiftForRestore(
  accountId: string,
  now = Date.now()
): Promise<ShiftRestore> {
  const startedAt = toTime(await kvGet(key(accountId)));
  if (startedAt == null) return { kind: "none" };
  const seenAt = toTime(await kvGet(seenKey(accountId)));
  return isShiftRestorable(startedAt, seenAt, now)
    ? { kind: "resume", startedAt }
    : { kind: "stale", startedAt };
}
