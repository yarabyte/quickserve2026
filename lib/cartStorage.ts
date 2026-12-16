import { kvDelete, kvGet, kvSet } from "@/lib/auth/kvStore";

/**
 * Cart persistence, scoped per account. SecureStore values should stay small
 * (~2 KB), so the JSON is split in chunks. The header `${base}_n` ("count:length")
 * is written last: a reader either sees the previous complete cart or a header
 * that matches the chunks. Every operation goes through one promise chain so
 * overlapping writes cannot interleave (last write wins). Failures are
 * swallowed: the cart still works in memory.
 */
const LEGACY_KEY = "qs_cart_v1";
const PREFIX = "qs_cart_v2";
const CHUNK = 1500;
const MAX_CHUNKS = 40;

export type StoredCart<T> = {
  restaurantId: string | null;
  restaurantName: string | null;
  items: T[];
};

/** `null` is the signed-out (guest) scope. */
export type CartScope = string | null;

function baseKey(scope: CartScope): string {
  const id = scope ? scope.replace(/[^A-Za-z0-9._-]/g, "_") : "guest";
  return `${PREFIX}_${id}`;
}

let queue: Promise<unknown> = Promise.resolve();

/** Runs `task` after every previously queued storage task has settled. */
function enqueue<R>(task: () => Promise<R>): Promise<R> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

async function readCart<T>(key: string): Promise<StoredCart<T> | null> {
  const header = await kvGet(`${key}_n`);
  if (!header) return null;
  const [countStr, lenStr] = header.split(":");
  const count = Number(countStr);
  const len = Number(lenStr);
  if (!Number.isInteger(count) || count <= 0 || count > MAX_CHUNKS || !Number.isInteger(len)) {
    return null;
  }
  let raw = "";
  for (let i = 0; i < count; i++) {
    const part = await kvGet(`${key}_${i}`);
    if (part == null) return null;
    raw += part;
  }
  if (raw.length !== len) return null;
  const parsed = JSON.parse(raw) as StoredCart<T>;
  return parsed && Array.isArray(parsed.items) ? parsed : null;
}

async function clearChunks(key: string, from: number) {
  for (let i = from; i < from + MAX_CHUNKS; i++) {
    const exists = await kvGet(`${key}_${i}`);
    if (exists == null) break;
    await kvDelete(`${key}_${i}`);
  }
}

async function removeAll(key: string) {
  await kvDelete(`${key}_n`);
  await clearChunks(key, 0);
}

export function loadCart<T>(scope: CartScope): Promise<StoredCart<T> | null> {
  return enqueue(async () => {
    try {
      return await readCart<T>(baseKey(scope));
    } catch {
      return null;
    }
  });
}

export function saveCart<T>(scope: CartScope, cart: StoredCart<T>): Promise<void> {
  return enqueue(async () => {
    try {
      const key = baseKey(scope);
      if (cart.items.length === 0) {
        await removeAll(key);
        return;
      }
      const raw = JSON.stringify(cart);
      const parts: string[] = [];
      for (let i = 0; i < raw.length; i += CHUNK) parts.push(raw.slice(i, i + CHUNK));
      if (parts.length > MAX_CHUNKS) return;
      for (let i = 0; i < parts.length; i++) await kvSet(`${key}_${i}`, parts[i]);
      await kvSet(`${key}_n`, `${parts.length}:${raw.length}`);
      await clearChunks(key, parts.length);
    } catch {
      // Persistence is best-effort.
    }
  });
}

/** Deletes the stored cart of one scope (logout, account change). */
export function clearStoredCart(scope: CartScope): Promise<void> {
  return enqueue(async () => {
    try {
      await removeAll(baseKey(scope));
    } catch {
      // best-effort
    }
  });
}

/** Removes the pre-account-scoping global cart, whose owner is unknown. */
export function clearLegacyCart(): Promise<void> {
  return enqueue(async () => {
    try {
      await removeAll(LEGACY_KEY);
    } catch {
      // best-effort
    }
  });
}
