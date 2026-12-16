/**
 * Local simulated missions, for development builds only.
 *
 * A release build never treats a mission as local, whatever its id looks like:
 * every status change then goes through the API. This is the single place
 * where the `TEST-` prefix is allowed to appear (see __tests__/noTestMocks).
 */
const PREFIX = "TEST-";

export function isLocalTestMissionId(id: string | null | undefined): boolean {
  return __DEV__ && !!id && id.startsWith(PREFIX);
}

export function localTestMissionId(orderId: string): string {
  return `${PREFIX}${orderId}`;
}
