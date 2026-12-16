import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import * as authApi from "@/lib/api/auth";
import type { CourierVehicle } from "@/lib/api/auth";
import { isCourierApp } from "@/lib/appVariant";
import { ApiError, configureApiAuth } from "@/lib/api/client";
import { closeCourierShift } from "@/lib/api/courier";
import { deletePushToken } from "@/lib/api/devices";
import { stopCourierBackgroundLocation } from "@/lib/courier/backgroundLocation";
import { loadStoredPushToken, clearStoredPushToken } from "@/lib/auth/pushTokenStorage";
import { clearShiftOpen } from "@/lib/courier/shiftStorage";
import { looksLikeEmail, toE164 } from "@/lib/auth/phone";
import {
  saveLastIdentifier,
  upsertUserProfile,
} from "@/lib/auth/profileStorage";
import {
  clearSession,
  loadSession,
  readJwtClaims,
  roleAllowedInApp,
  saveSession,
  type AuthRole,
  type AuthSession,
} from "@/lib/auth/tokenStorage";

export type PendingSignup = {
  accountId: string;
  verificationId: string;
  channel: "email" | "phone";
  role: AuthRole;
  debugCode?: string;
  supportCode?: string;
  displayName: string;
  email?: string;
  phone?: string;
};

type AuthContextValue = {
  session: AuthSession | null;
  bootstrapping: boolean;
  pendingSignup: PendingSignup | null;
  setPendingSignup: (p: PendingSignup | null) => void;
  /** Bumps when local profile identity is written (ProfileContext reloads). */
  profileEpoch: number;
  login: (identifier: string, password: string) => Promise<AuthSession>;
  signup: (input: {
    method: "email" | "phone";
    email?: string;
    phone?: string;
    password: string;
    displayName: string;
    role: AuthRole;
    vehicle?: CourierVehicle;
  }) => Promise<PendingSignup>;
  verifySignup: (code: string) => Promise<AuthSession>;
  resendSignupOtp: () => Promise<PendingSignup>;
  logout: () => Promise<void>;
  getAccessToken: () => Promise<string | null>;
  routeForRole: (role: AuthRole) => string;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function sessionFromTokens(
  tokens: authApi.TokenResponse,
  fallbackRole: AuthRole,
  fallbackAccountId: string | null = null
): AuthSession {
  const claims = readJwtClaims(tokens.access_token);
  const roleClaim = claims.qs_role;
  const role: AuthRole =
    roleClaim === "client" ||
    roleClaim === "courier" ||
    roleClaim === "restaurant"
      ? roleClaim
      : fallbackRole;

  return {
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    expiresAt: Date.now() + tokens.expires_in * 1000,
    role,
    // JWT `sub` is authoritative post-auth (restaurant token: sub == REST-…).
    // Fallback to signup account_id only when claims are missing.
    accountId: claims.sub ?? fallbackAccountId ?? null,
    partnerId: claims.qs_partner_id ?? null,
  };
}

type RefreshOutcome =
  | { kind: "ok"; session: AuthSession }
  | { kind: "ended" }
  | { kind: "transient"; error: unknown };

function transientRefreshError(cause: unknown): ApiError {
  if (cause instanceof ApiError) return cause;
  return new ApiError({
    status: 0,
    code: "network_error",
    userMessage: "Connexion impossible. Vérifiez votre réseau et réessayez.",
    raw: { error: String(cause) },
  });
}

export function routeForRole(role: AuthRole): string {
  if (!roleAllowedInApp(role)) return "/wrong-app";
  if (role === "courier") return "/(courier)/home";
  if (role === "restaurant") return "/restaurant-pending";
  return "/(customer)/(tabs)/home";
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [bootstrapping, setBootstrapping] = useState(true);
  const [pendingSignup, setPendingSignup] = useState<PendingSignup | null>(
    null
  );
  const [profileEpoch, setProfileEpoch] = useState(0);
  const sessionRef = useRef<AuthSession | null>(null);
  const refreshPromiseRef = useRef<Promise<RefreshOutcome> | null>(null);

  const bumpProfile = useCallback(() => {
    setProfileEpoch((n) => n + 1);
  }, []);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const stored = await loadSession();
        if (!cancelled) setSession(stored);
      } finally {
        if (!cancelled) setBootstrapping(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  /**
   * Bumped when logout starts. Any refresh that began earlier must not write
   * its (late) result to storage or state: it would resurrect the session.
   */
  const logoutGenRef = useRef(0);
  /** Refresh token issued by a refresh that finished after logout began. */
  const lateRefreshTokenRef = useRef<string | null>(null);
  const loggingOutRef = useRef(false);

  const persist = useCallback(async (next: AuthSession, gen?: number) => {
    if (gen !== undefined && gen !== logoutGenRef.current) return false;
    await saveSession(next);
    if (gen !== undefined && gen !== logoutGenRef.current) {
      // Logout started while the write was pending: undo it.
      await clearSession();
      return false;
    }
    sessionRef.current = next;
    setSession(next);
    return true;
  }, []);

  const clearLocal = useCallback(async () => {
    const ended = sessionRef.current;
    await clearSession();
    sessionRef.current = null;
    setSession(null);
    setPendingSignup(null);
    // A revoked or expired session ends here, not through logout(). The phone
    // must not keep tracking a courier who is no longer signed in.
    // Not awaited: the session is already gone, and a slow native call must
    // not hold up whoever is waiting for the sign-out to finish.
    if (isCourierApp && ended?.role === "courier") {
      void stopCourierBackgroundLocation().catch(() => undefined);
      if (ended.accountId) {
        void clearShiftOpen(ended.accountId).catch(() => undefined);
      }
    }
  }, []);

  const runRefresh = useCallback((): Promise<RefreshOutcome> => {
    if (refreshPromiseRef.current) return refreshPromiseRef.current;
    if (loggingOutRef.current) return Promise.resolve({ kind: "ended" });

    const gen = logoutGenRef.current;
    const run = (async (): Promise<RefreshOutcome> => {
      const current = sessionRef.current;
      if (!current?.refreshToken) {
        if (gen === logoutGenRef.current) await clearLocal();
        return { kind: "ended" };
      }
      try {
        const { data } = await authApi.refreshSession({
          refreshToken: current.refreshToken,
        });
        if (gen !== logoutGenRef.current) {
          // Logout began mid-flight: keep the rotated token only so that
          // logout can revoke it, never persist it.
          lateRefreshTokenRef.current = data.refresh_token;
          return { kind: "ended" };
        }
        const next = sessionFromTokens(data, current.role, current.accountId);
        const saved = await persist(next, gen);
        return saved ? { kind: "ok", session: next } : { kind: "ended" };
      } catch (err) {
        if (gen !== logoutGenRef.current) return { kind: "ended" };
        if (
          err instanceof ApiError &&
          (err.problem.code === "refresh_token_revoked" ||
            err.problem.code === "invalid_refresh_token" ||
            err.problem.status === 401)
        ) {
          await clearLocal();
          return { kind: "ended" };
        }
        // Offline, timeout, 5xx: the session is still valid server-side.
        return { kind: "transient", error: err };
      } finally {
        refreshPromiseRef.current = null;
      }
    })();

    refreshPromiseRef.current = run;
    return run;
  }, [clearLocal, persist]);

  const tryRefresh = useCallback(async (): Promise<AuthSession | null> => {
    const out = await runRefresh();
    return out.kind === "ok" ? out.session : null;
  }, [runRefresh]);

  /**
   * strict: throw a network error when the token cannot be renewed for a
   * transient reason (so the request is not sent without Authorization).
   * Otherwise fall back to the current token.
   */
  const resolveAccessToken = useCallback(
    async (strict: boolean): Promise<string | null> => {
      const current = sessionRef.current;
      if (!current) return null;
      if (current.expiresAt - Date.now() >= 60_000) return current.accessToken;
      const out = await runRefresh();
      if (out.kind === "ok") return out.session.accessToken;
      if (out.kind === "ended") return null;
      if (!strict || current.expiresAt > Date.now()) return current.accessToken;
      throw transientRefreshError(out.error);
    },
    [runRefresh]
  );

  const getAccessToken = useCallback(
    () => resolveAccessToken(false),
    [resolveAccessToken]
  );

  useEffect(() => {
    configureApiAuth({
      getAccessToken: () => resolveAccessToken(true),
      refreshAccessToken: async () => {
        const out = await runRefresh();
        if (out.kind === "ok") return out.session.accessToken;
        if (out.kind === "transient") throw transientRefreshError(out.error);
        return null;
      },
    });
  }, [resolveAccessToken, runRefresh]);

  const login = useCallback(
    async (identifier: string, password: string) => {
      let id = identifier.trim();
      if (!looksLikeEmail(id)) {
        const e164 = toE164(id);
        if (!e164) {
          throw new ApiError({
            status: 400,
            code: "phone_invalid",
            userMessage:
              "Numéro de téléphone invalide. Utilisez le format international.",
            raw: {},
          });
        }
        id = e164;
      }
      const { data: tokens } = await authApi.login({ identifier: id, password });
      const next = sessionFromTokens(tokens, "client");
      if (!roleAllowedInApp(next.role)) {
        // The server already issued tokens for this unusable session: revoke
        // them (best effort, never delays the error shown to the user).
        void authApi
          .revokeSession({ refreshToken: tokens.refresh_token })
          .catch(() => {});
        throw new ApiError({
          status: 403,
          code: "wrong_app",
          userMessage: isCourierApp
            ? "Ce compte n’est pas un compte coursier. Ouvrez l’app Quick Serve."
            : "Ce compte coursier doit utiliser l’app Quick Serve Coursier.",
          raw: {},
        });
      }
      if (next.accountId) {
        await upsertUserProfile(next.accountId, {
          identifier: id,
          email: looksLikeEmail(id) ? id : undefined,
          phone: looksLikeEmail(id) ? undefined : id,
        });
        bumpProfile();
      }
      await saveLastIdentifier(id);
      await persist(next);
      return next;
    },
    [bumpProfile, persist]
  );

  const signup = useCallback(
    async (input: {
      method: "email" | "phone";
      email?: string;
      phone?: string;
      password: string;
      displayName: string;
      role: AuthRole;
      vehicle?: CourierVehicle;
    }) => {
      if (!roleAllowedInApp(input.role)) {
        throw new ApiError({
          status: 403,
          code: "wrong_app",
          userMessage: isCourierApp
            ? "L’inscription client / restaurant se fait dans l’app Quick Serve."
            : "L’inscription coursier se fait dans l’app Quick Serve Coursier.",
          raw: {},
        });
      }
      let phone = input.phone;
      if (input.method === "phone") {
        const e164 = toE164(phone ?? "");
        if (!e164) {
          throw new ApiError({
            status: 400,
            code: "phone_invalid",
            userMessage:
              "Numéro invalide. Indiquez l’indicatif pays (ex. +237…).",
            raw: {},
          });
        }
        phone = e164;
      }

      const { data } = await authApi.signup({
        method: input.method,
        email: input.email,
        phone,
        password: input.password,
        displayName: input.displayName,
        role: input.role,
        countryCode: "CM",
        vehicle: input.role === "courier" ? input.vehicle : undefined,
      });

      const pending: PendingSignup = {
        accountId: data.account_id,
        verificationId: data.verification_id,
        channel: input.method,
        role: data.role || input.role,
        debugCode: __DEV__ ? data.debug_code : undefined,
        supportCode: data.support_code,
        displayName: input.displayName.trim(),
        email: input.method === "email" ? input.email?.trim() : undefined,
        phone: input.method === "phone" ? phone : undefined,
      };
      await upsertUserProfile(data.account_id, {
        displayName: pending.displayName,
        email: pending.email,
        phone: pending.phone,
      });
      bumpProfile();
      setPendingSignup(pending);
      return pending;
    },
    [bumpProfile]
  );

  const verifySignup = useCallback(
    async (code: string) => {
      if (!pendingSignup) {
        throw new ApiError({
          status: 400,
          code: "verification_invalid",
          userMessage: "Aucune vérification en cours. Reprends l’inscription.",
          raw: {},
        });
      }
      const { data } = await authApi.verifySignup({
        accountId: pendingSignup.accountId,
        verificationId: pendingSignup.verificationId,
        channel: pendingSignup.channel,
        code,
      });
      const next = sessionFromTokens(
        data,
        pendingSignup.role,
        pendingSignup.accountId
      );
      const accountId = next.accountId || pendingSignup.accountId;
      await upsertUserProfile(accountId, {
        displayName: pendingSignup.displayName,
        email: pendingSignup.email,
        phone: pendingSignup.phone,
      });
      if (next.accountId && next.accountId !== pendingSignup.accountId) {
        await upsertUserProfile(next.accountId, {
          displayName: pendingSignup.displayName,
          email: pendingSignup.email,
          phone: pendingSignup.phone,
        });
      }
      if (pendingSignup.email || pendingSignup.phone) {
        await saveLastIdentifier(
          pendingSignup.email || pendingSignup.phone || ""
        );
      }
      bumpProfile();
      const session = { ...next, accountId };
      await persist(session);
      setPendingSignup(null);
      return session;
    },
    [bumpProfile, pendingSignup, persist]
  );

  const resendSignupOtp = useCallback(async () => {
    if (!pendingSignup) {
      throw new ApiError({
        status: 400,
        code: "resend_invalid",
        userMessage: "Aucune vérification en cours.",
        raw: {},
      });
    }
    const { data } = await authApi.resendSignupOtp({
      accountId: pendingSignup.accountId,
      channel: pendingSignup.channel,
    });
    const next: PendingSignup = {
      ...pendingSignup,
      verificationId: data.verification_id,
      debugCode: __DEV__ ? data.debug_code : undefined,
    };
    setPendingSignup(next);
    return next;
  }, [pendingSignup]);

  const logout = useCallback(async () => {
    const current = sessionRef.current;
    if (isCourierApp && current?.role === "courier") {
      try {
        await closeCourierShift();
      } catch {
        // no_open_shift or network — best-effort
      }
      try {
        await stopCourierBackgroundLocation();
      } catch {
        // ignore
      }
      if (current.accountId) {
        try {
          await clearShiftOpen(current.accountId);
        } catch {
          // ignore
        }
      }
    }
    try {
      const pushToken = await loadStoredPushToken();
      if (pushToken) {
        try {
          await deletePushToken(pushToken);
        } catch {
          // best-effort
        }
        await clearStoredPushToken();
      }
    } catch {
      // ignore
    }
    // Authenticated cleanup is done. From here on no refresh may persist
    // tokens: invalidate any in flight, let it settle, then revoke the latest
    // rotated refresh token rather than the stale one captured earlier.
    loggingOutRef.current = true;
    logoutGenRef.current += 1;
    lateRefreshTokenRef.current = null;
    const inflight = refreshPromiseRef.current;
    if (inflight) {
      try {
        await inflight;
      } catch {
        // ignore
      }
    }
    const refreshToRevoke =
      lateRefreshTokenRef.current ??
      sessionRef.current?.refreshToken ??
      current?.refreshToken;
    lateRefreshTokenRef.current = null;
    if (refreshToRevoke) {
      try {
        await authApi.revokeSession({ refreshToken: refreshToRevoke });
      } catch {
        // best-effort
      }
    }
    try {
      await clearLocal();
    } finally {
      loggingOutRef.current = false;
    }
  }, [clearLocal]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      bootstrapping,
      pendingSignup,
      setPendingSignup,
      profileEpoch,
      login,
      signup,
      verifySignup,
      resendSignupOtp,
      logout,
      getAccessToken,
      routeForRole,
    }),
    [
      session,
      bootstrapping,
      pendingSignup,
      profileEpoch,
      login,
      signup,
      verifySignup,
      resendSignupOtp,
      logout,
      getAccessToken,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

export function getErrorMessage(
  err: unknown,
  fallback = "Une erreur est survenue."
): string {
  if (err instanceof ApiError) {
    const { status, traceId, userMessage } = err.problem;
    // Server-side failures: expose the trace id so support / the backend team
    // can find the exact request (contract: "joindre l'X-Request-ID").
    return status >= 500 && traceId
      ? `${userMessage} (réf. ${traceId.slice(0, 12)})`
      : userMessage;
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}
