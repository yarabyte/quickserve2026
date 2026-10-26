import { isCourierApp } from "@/lib/appVariant";
import { kvDelete, kvGet, kvSet } from "@/lib/auth/kvStore";

export type AuthRole = "client" | "courier" | "restaurant";

export function roleAllowedInApp(role: AuthRole): boolean {
  return isCourierApp
    ? role === "courier"
    : role === "client" || role === "restaurant";
}

export type AuthSession = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // epoch ms
  role: AuthRole;
  accountId: string | null;
  partnerId: string | null;
};

const suffix = isCourierApp ? "_courier" : "_consumer";

const KEYS = {
  access: `qs_access_token${suffix}`,
  refresh: `qs_refresh_token${suffix}`,
  expiresAt: `qs_expires_at${suffix}`,
  role: `qs_role${suffix}`,
  accountId: `qs_account_id${suffix}`,
  partnerId: `qs_partner_id${suffix}`,
} as const;

async function setItem(key: string, value: string | null) {
  if (value == null) {
    await kvDelete(key);
    return;
  }
  await kvSet(key, value);
}

export async function saveSession(session: AuthSession): Promise<void> {
  await Promise.all([
    setItem(KEYS.access, session.accessToken),
    setItem(KEYS.refresh, session.refreshToken),
    setItem(KEYS.expiresAt, String(session.expiresAt)),
    setItem(KEYS.role, session.role),
    setItem(KEYS.accountId, session.accountId),
    setItem(KEYS.partnerId, session.partnerId),
  ]);
}

export async function loadSession(): Promise<AuthSession | null> {
  const [accessToken, refreshToken, expiresAtRaw, role, accountId, partnerId] =
    await Promise.all([
      kvGet(KEYS.access),
      kvGet(KEYS.refresh),
      kvGet(KEYS.expiresAt),
      kvGet(KEYS.role),
      kvGet(KEYS.accountId),
      kvGet(KEYS.partnerId),
    ]);

  if (!accessToken || !refreshToken || !role) return null;
  if (role !== "client" && role !== "courier" && role !== "restaurant") {
    return null;
  }

  return {
    accessToken,
    refreshToken,
    expiresAt: Number(expiresAtRaw) || 0,
    role,
    accountId,
    partnerId,
  };
}

export async function clearSession(): Promise<void> {
  await Promise.all(
    Object.values(KEYS).map((k) => kvDelete(k))
  );
}

/** Read JWT payload claims without verifying signature (routing/display only). */
export function readJwtClaims(accessToken: string): {
  sub?: string;
  qs_role?: string;
  qs_partner_id?: string;
} {
  try {
    const part = accessToken.split(".")[1];
    if (!part) return {};
    const normalized = part.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
    const json = atob(padded);
    return JSON.parse(json) as {
      sub?: string;
      qs_role?: string;
      qs_partner_id?: string;
    };
  } catch {
    return {};
  }
}
