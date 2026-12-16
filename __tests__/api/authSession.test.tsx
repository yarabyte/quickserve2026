import React from "react";
import { act, create } from "react-test-renderer";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mockStore: { session: unknown } = { session: null };
let mockHooks: {
  getAccessToken: () => Promise<string | null>;
  refreshAccessToken: () => Promise<string | null>;
} | null = null;

jest.mock("@/lib/api/auth", () => ({
  refreshSession: jest.fn(),
  revokeSession: jest.fn(async () => {}),
  login: jest.fn(),
  signup: jest.fn(),
  verifySignup: jest.fn(),
  resendSignupOtp: jest.fn(),
}));
jest.mock("@/lib/api/courier", () => ({ closeCourierShift: jest.fn() }));
jest.mock("@/lib/api/devices", () => ({ deletePushToken: jest.fn() }));
jest.mock("@/lib/courier/backgroundLocation", () => ({
  stopCourierBackgroundLocation: jest.fn(),
}));
jest.mock("@/lib/auth/pushTokenStorage", () => ({
  loadStoredPushToken: jest.fn(async () => null),
  clearStoredPushToken: jest.fn(),
}));
jest.mock("@/lib/courier/shiftStorage", () => ({ clearShiftOpen: jest.fn() }));
jest.mock("@/lib/auth/profileStorage", () => ({
  saveLastIdentifier: jest.fn(),
  upsertUserProfile: jest.fn(),
}));
jest.mock("@/lib/auth/tokenStorage", () => ({
  ...jest.requireActual("@/lib/auth/tokenStorage"),
  loadSession: jest.fn(async () => mockStore.session),
  saveSession: jest.fn(async (s: unknown) => {
    mockStore.session = s;
  }),
  clearSession: jest.fn(async () => {
    mockStore.session = null;
  }),
  readJwtClaims: jest.fn(() => ({})),
}));
jest.mock("@/lib/api/client", () => ({
  ...jest.requireActual("@/lib/api/client"),
  configureApiAuth: (h: typeof mockHooks) => {
    mockHooks = h;
  },
}));

import * as authApi from "@/lib/api/auth";
import { ApiError } from "@/lib/api/client";
import { AuthProvider, useAuth } from "@/context/AuthContext";

const refreshSession = authApi.refreshSession as jest.Mock;
const revokeSession = authApi.revokeSession as jest.Mock;
const loginApi = authApi.login as jest.Mock;

const stored = (over: Record<string, unknown> = {}) => ({
  accessToken: "a0",
  refreshToken: "r0",
  expiresAt: Date.now() + 10_000, // inside the 60 s refresh window
  role: "client",
  accountId: "acc",
  partnerId: null,
  ...over,
});

const tokens = (n: number) => ({
  access_token: `a${n}`,
  refresh_token: `r${n}`,
  token_type: "Bearer",
  expires_in: 900,
});

let auth!: ReturnType<typeof useAuth>;
function Probe() {
  auth = useAuth();
  return null;
}

async function mount() {
  await act(async () => {
    create(
      <AuthProvider>
        <Probe />
      </AuthProvider>
    );
  });
}

const deferred = <T,>() => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

beforeEach(() => {
  jest.clearAllMocks();
  mockStore.session = stored();
  mockHooks = null;
});

describe("logout vs in-flight refresh", () => {
  it("drops a refresh that lands after logout and revokes the rotated token", async () => {
    await mount();
    const d = deferred<{ data: ReturnType<typeof tokens> }>();
    refreshSession.mockReturnValueOnce(d.promise);

    let tokenP!: Promise<string | null>;
    await act(async () => {
      tokenP = auth.getAccessToken();
    });
    let logoutP!: Promise<void>;
    await act(async () => {
      logoutP = auth.logout();
      await Promise.resolve();
    });
    await act(async () => {
      d.resolve({ data: tokens(1) });
      await logoutP;
      await tokenP;
    });

    expect(revokeSession).toHaveBeenCalledTimes(1);
    expect(revokeSession).toHaveBeenCalledWith({ refreshToken: "r1" });
    expect(mockStore.session).toBeNull();
    expect(auth.session).toBeNull();
  });
});

describe("transient refresh failure", () => {
  const offline = () =>
    new ApiError({
      status: 0,
      code: "network_error",
      userMessage: "offline",
      raw: {},
    });

  it("keeps the session and the still-valid token when offline", async () => {
    await mount();
    refreshSession.mockRejectedValueOnce(offline());
    await act(async () => {
      expect(await auth.getAccessToken()).toBe("a0");
    });
    expect(auth.session).not.toBeNull();
  });

  it("raises a network error (not a null token) for the API client once the token is expired", async () => {
    mockStore.session = stored({ expiresAt: Date.now() - 1000 });
    await mount();
    refreshSession.mockRejectedValueOnce(offline());
    await act(async () => {
      await expect(mockHooks!.getAccessToken()).rejects.toMatchObject({
        problem: { code: "network_error" },
      });
    });
    expect(auth.session).not.toBeNull();
  });

  it("ends the session on a definitive refusal", async () => {
    await mount();
    refreshSession.mockRejectedValueOnce(
      new ApiError({
        status: 401,
        code: "refresh_token_revoked",
        userMessage: "x",
        raw: {},
      })
    );
    await act(async () => {
      expect(await mockHooks!.getAccessToken()).toBeNull();
    });
    expect(auth.session).toBeNull();
  });
});

describe("login with a wrong-app account", () => {
  it("revokes the tokens the server issued before throwing", async () => {
    mockStore.session = null;
    await mount();
    // A courier token in the consumer app (default variant) is wrong_app.
    const claims = jest.requireMock("@/lib/auth/tokenStorage").readJwtClaims;
    claims.mockReturnValue({ qs_role: "courier", sub: "c1" });
    loginApi.mockResolvedValueOnce({ data: tokens(7) });
    await act(async () => {
      await expect(auth.login("a@b.co", "pw")).rejects.toMatchObject({
        problem: { code: "wrong_app" },
      });
    });
    expect(revokeSession).toHaveBeenCalledWith({ refreshToken: "r7" });
    expect(mockStore.session).toBeNull();
  });
});
