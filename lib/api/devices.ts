import { authedRequest } from "@/lib/api/client";
import { newIdempotencyKey } from "@/lib/auth/uuid";

export type PushPlatform = "android" | "ios";

export type RegisterPushTokenInput = {
  token: string;
  platform: PushPlatform;
  app_version?: string;
  locale?: string;
  /**
   * Ed25519 public key, base64url without padding (32 bytes decoded).
   * If set, `device_fingerprint` is mandatory (§3 COURIER-ONBOARDING).
   */
  signing_public_key?: string;
  device_fingerprint?: string;
};

export async function registerPushToken(input: RegisterPushTokenInput) {
  await authedRequest<void>("/devices/push-token", {
    method: "PUT",
    body: input,
    idempotencyKey: newIdempotencyKey(),
  });
}

export async function deletePushToken(token: string) {
  await authedRequest<void>("/devices/push-token", {
    method: "DELETE",
    body: { token },
    idempotencyKey: newIdempotencyKey(),
  });
}
