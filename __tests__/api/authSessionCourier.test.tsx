import React from "react";
import { act, create } from "react-test-renderer";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mockStore: { session: unknown } = { session: null };
let mockHooks: { getAccessToken: () => Promise<string | null> } | null = null;

jest.mock("@/lib/appVariant", () => ({ isCourierApp: true }));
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
  stopCourierBackgroundLocation: jest.fn(async () => {}),
}));
jest.mock("@/lib/auth/pushTokenStorage", () => ({
  loadStoredPushToken: jest.fn(async () => null),
  clearStoredPushToken: jest.fn(),
}));
jest.mock("@/lib/courier/shiftStorage", () => ({
  clearShiftOpen: jest.fn(async () => {}),
}));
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
import { AuthProvider } from "@/context/AuthContext";
import { stopCourierBackgroundLocation } from "@/lib/courier/backgroundLocation";
import { clearShiftOpen } from "@/lib/courier/shiftStorage";

const refreshSession = authApi.refreshSession as jest.Mock;
const stopGps = stopCourierBackgroundLocation as jest.Mock;
const clearShift = clearShiftOpen as jest.Mock;

const stored = (role: string) => ({
  accessToken: "a0",
  refreshToken: "r0",
  expiresAt: Date.now() + 10_000, // inside the 60 s refresh window
  role,
  accountId: "acc",
  partnerId: null,
});

async function mount() {
  await act(async () => {
    create(
      <AuthProvider>
        <></>
      </AuthProvider>
    );
  });
}

const revoked = () =>
  new ApiError({
    status: 401,
    code: "refresh_token_revoked",
    userMessage: "x",
    raw: {},
  });

beforeEach(() => {
  jest.clearAllMocks();
  mockHooks = null;
});

describe("a courier session that ends without a logout", () => {
  it("stops the GPS and forgets the open shift when the refresh is refused", async () => {
    mockStore.session = stored("courier");
    await mount();
    refreshSession.mockRejectedValueOnce(revoked());
    await act(async () => {
      expect(await mockHooks!.getAccessToken()).toBeNull();
    });
    expect(stopGps).toHaveBeenCalledTimes(1);
    expect(clearShift).toHaveBeenCalledWith("acc");
  });

  it("leaves tracking alone on a transient network failure", async () => {
    mockStore.session = stored("courier");
    await mount();
    refreshSession.mockRejectedValueOnce(
      new ApiError({ status: 0, code: "network_error", userMessage: "x", raw: {} })
    );
    await act(async () => {
      await mockHooks!.getAccessToken();
    });
    expect(stopGps).not.toHaveBeenCalled();
    expect(clearShift).not.toHaveBeenCalled();
  });

  it("does nothing for a client session", async () => {
    mockStore.session = stored("client");
    await mount();
    refreshSession.mockRejectedValueOnce(revoked());
    await act(async () => {
      await mockHooks!.getAccessToken();
    });
    expect(stopGps).not.toHaveBeenCalled();
    expect(clearShift).not.toHaveBeenCalled();
  });
});
