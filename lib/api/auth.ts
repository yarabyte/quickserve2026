import { apiRequest } from "@/lib/api/client";
import type { AuthRole } from "@/lib/auth/tokenStorage";
import { newIdempotencyKey } from "@/lib/auth/uuid";

export type SignupMethod = "email" | "phone";

export type CourierVehicle =
  | "bicycle"
  | "foot"
  | "scooter"
  | "motorcycle"
  | "car";

export type TokenResponse = {
  access_token: string;
  token_type: string;
  expires_in: number;
  refresh_token: string;
};

export type SignupResponse = {
  account_id: string;
  role: AuthRole;
  verification_id: string;
  verification_required: boolean;
  debug_code?: string;
  support_code?: string;
};

export type PasswordResetRequestResponse = {
  verification_id: string;
  message: string;
};

export async function signup(input: {
  method: SignupMethod;
  email?: string;
  phone?: string;
  password: string;
  displayName: string;
  role: AuthRole;
  countryCode?: string;
  vehicle?: CourierVehicle;
  idempotencyKey?: string;
}): Promise<{ data: SignupResponse; idempotencyKey: string }> {
  const key = input.idempotencyKey ?? newIdempotencyKey();
  const body: Record<string, string> = {
    method: input.method,
    password: input.password,
    display_name: input.displayName.trim(),
    role: input.role,
  };
  if (input.method === "email" && input.email) body.email = input.email.trim();
  if (input.method === "phone" && input.phone) body.phone = input.phone;
  if (input.countryCode) body.country_code = input.countryCode;
  if (input.role === "courier" && input.vehicle) body.vehicle = input.vehicle;

  const data = await apiRequest<SignupResponse>("/auth/signup", {
    method: "POST",
    body,
    idempotencyKey: key,
  });
  return { data, idempotencyKey: key };
}

export async function verifySignup(input: {
  accountId: string;
  verificationId: string;
  channel: SignupMethod;
  code: string;
  idempotencyKey?: string;
}): Promise<{ data: TokenResponse; idempotencyKey: string }> {
  const key = input.idempotencyKey ?? newIdempotencyKey();
  const data = await apiRequest<TokenResponse>("/auth/signup/verify", {
    method: "POST",
    body: {
      account_id: input.accountId,
      verification_id: input.verificationId,
      channel: input.channel,
      code: input.code,
    },
    idempotencyKey: key,
  });
  return { data, idempotencyKey: key };
}

export async function resendSignupOtp(input: {
  accountId: string;
  channel: SignupMethod;
  idempotencyKey?: string;
}): Promise<{ data: SignupResponse; idempotencyKey: string }> {
  const key = input.idempotencyKey ?? newIdempotencyKey();
  const data = await apiRequest<SignupResponse>("/auth/signup/resend", {
    method: "POST",
    body: {
      account_id: input.accountId,
      channel: input.channel,
    },
    idempotencyKey: key,
  });
  return { data, idempotencyKey: key };
}

export async function loginWithGoogle(input: {
  idToken: string;
  role?: AuthRole;
  displayName?: string;
  vehicle?: CourierVehicle;
  idempotencyKey?: string;
}): Promise<{ data: TokenResponse; idempotencyKey: string }> {
  const key = input.idempotencyKey ?? newIdempotencyKey();
  const body: Record<string, string> = {
    id_token: input.idToken,
    role: input.role ?? "client",
  };
  if (input.displayName?.trim()) body.display_name = input.displayName.trim();
  if ((input.role ?? "client") === "courier" && input.vehicle) {
    body.vehicle = input.vehicle;
  }
  const data = await apiRequest<TokenResponse>("/auth/oauth/google", {
    method: "POST",
    body,
    idempotencyKey: key,
  });
  return { data, idempotencyKey: key };
}

export async function login(input: {
  identifier: string;
  password: string;
}): Promise<{ data: TokenResponse }> {
  const data = await apiRequest<TokenResponse>("/auth/login", {
    method: "POST",
    body: {
      identifier: input.identifier.trim(),
      password: input.password,
    },
  });
  return { data };
}

export async function refreshSession(input: {
  refreshToken: string;
  idempotencyKey?: string;
}): Promise<{ data: TokenResponse; idempotencyKey: string }> {
  const key = input.idempotencyKey ?? newIdempotencyKey();
  const data = await apiRequest<TokenResponse>("/auth/refresh", {
    method: "POST",
    body: { refresh_token: input.refreshToken },
    idempotencyKey: key,
  });
  return { data, idempotencyKey: key };
}

export async function revokeSession(input: {
  refreshToken: string;
  idempotencyKey?: string;
}): Promise<void> {
  const key = input.idempotencyKey ?? newIdempotencyKey();
  await apiRequest<void>("/auth/revoke", {
    method: "POST",
    body: { refresh_token: input.refreshToken },
    idempotencyKey: key,
  });
}

export async function passwordResetRequest(
  email: string
): Promise<{ data: PasswordResetRequestResponse }> {
  const data = await apiRequest<PasswordResetRequestResponse>(
    "/auth/password-reset/request",
    {
      method: "POST",
      body: { email: email.trim() },
    }
  );
  return { data };
}

export async function passwordResetConfirm(input: {
  email: string;
  verificationId: string;
  code: string;
  newPassword: string;
}): Promise<void> {
  await apiRequest<void>("/auth/password-reset/confirm", {
    method: "POST",
    body: {
      email: input.email.trim(),
      verification_id: input.verificationId,
      code: input.code,
      new_password: input.newPassword,
    },
  });
}
