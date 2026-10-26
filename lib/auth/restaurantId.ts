import type { AuthSession } from "@/lib/auth/tokenStorage";

/**
 * Restaurant API `{id}` is the JWT `sub` (REST-…), not `qs_partner_id` (PTN-…).
 * @see RESTAURANT-ONBOARDING-CONTRACT §2.4
 */
export function restaurantResourceId(
  session: Pick<AuthSession, "accountId" | "partnerId"> | null | undefined
): string | null {
  if (!session) return null;
  const { accountId, partnerId } = session;
  if (accountId?.startsWith("REST-")) return accountId;
  if (partnerId?.startsWith("REST-")) return partnerId;
  return null;
}
