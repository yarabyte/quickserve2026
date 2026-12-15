/**
 * Development-only trace for failures we deliberately do not surface to the
 * user (best-effort refreshes, cleanup). Silent in release builds.
 * Logs the message only: never a request body, header or token.
 */
export function logDev(scope: string, err?: unknown): void {
  if (!__DEV__) return;
  const detail = err instanceof Error ? err.message : err;
  console.warn(`[${scope}]`, detail ?? "");
}
