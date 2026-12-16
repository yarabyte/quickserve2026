import { newIdempotencyKey } from "@/lib/auth/uuid";
import { ApiError } from "./client";

/**
 * True when a failed write may still have been applied by the server: the
 * request timed out, the network dropped, or the server answered 5xx. A retry
 * of the same user action must then reuse the same Idempotency-Key and the
 * same body (the backend answers 409 to a known key with a different body).
 */
export function isOutcomeUnknown(err: unknown): boolean {
  if (!(err instanceof ApiError)) return true;
  const { status, code } = err.problem;
  if (status >= 500) return true;
  return status === 0 && (code === "network_error" || code === "timeout");
}

export type Intent<B> = { key: string; body: B };

/**
 * One entry per user action ("accept offer X", "mark mission Y at_client").
 * `begin` returns the stored key and body while the previous attempt's outcome
 * is unknown, so a retry replays exactly the same request. `settle` forgets the
 * action after a definite answer (success or a 4xx).
 */
export function createIntentStore() {
  const intents = new Map<string, Intent<unknown>>();
  return {
    begin<B>(id: string, body: B): Intent<B> {
      const previous = intents.get(id);
      if (previous) return previous as Intent<B>;
      const next: Intent<B> = { key: newIdempotencyKey(), body };
      intents.set(id, next);
      return next;
    },
    settle(id: string, err?: unknown) {
      if (err !== undefined && isOutcomeUnknown(err)) return;
      intents.delete(id);
    },
    has: (id: string) => intents.has(id),
    clear() {
      intents.clear();
    },
  };
}

export type IntentStore = ReturnType<typeof createIntentStore>;

/** Runs `fn` with the action's stable key and body, then settles it. */
export async function runIntent<B, T>(
  store: IntentStore,
  id: string,
  body: B,
  fn: (intent: Intent<B>) => Promise<T>
): Promise<T> {
  const intent = store.begin(id, body);
  try {
    const result = await fn(intent);
    store.settle(id);
    return result;
  } catch (err) {
    store.settle(id, err);
    throw err;
  }
}
