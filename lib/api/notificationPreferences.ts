import { authedRequest } from "@/lib/api/client";
import { newIdempotencyKey } from "@/lib/auth/uuid";

export type NotificationChannel = "push" | "sms" | "email" | "call";
export type NotificationCategory = "marketing" | "operational";

export type NotificationPreference = {
  channel: NotificationChannel;
  category: NotificationCategory;
  enabled: boolean;
  updated_at?: string;
};

export async function getNotificationPreferences() {
  return authedRequest<{ preferences: NotificationPreference[] }>(
    "/notification-preferences"
  );
}

export async function putNotificationPreference(input: {
  channel?: NotificationChannel;
  category: NotificationCategory;
  enabled: boolean;
}) {
  await authedRequest<void>("/notification-preferences", {
    method: "PUT",
    body: {
      channel: input.channel ?? "push",
      category: input.category,
      enabled: input.enabled,
    },
    idempotencyKey: newIdempotencyKey(),
  });
}

/** Missing category means enabled by default (§3.6). */
export function isPreferenceEnabled(
  preferences: NotificationPreference[],
  category: NotificationCategory,
  channel: NotificationChannel = "push"
): boolean {
  const found = preferences.find(
    (p) => p.category === category && p.channel === channel
  );
  return found ? found.enabled : true;
}
