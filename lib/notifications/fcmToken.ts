import { Platform } from "react-native";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { registerPushToken } from "@/lib/api/devices";
import { saveStoredPushToken } from "@/lib/auth/pushTokenStorage";

const APNS_HEX = /^[0-9a-fA-F]{64}$/;

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Native APNs device token — must never be sent to a FCM-only backend. */
export function looksLikeApnsToken(token: string) {
  return APNS_HEX.test(token.trim()) && !token.includes(":");
}

/** FCM registration token (contains `:`, typically 150–170+ chars). */
export function looksLikeFcmToken(token: string) {
  const t = token.trim();
  return t.includes(":") && t.length > 100;
}

async function waitForApnsToken(): Promise<void> {
  if (Platform.OS !== "ios") return;
  for (let i = 0; i < 10; i += 1) {
    try {
      const device = await Notifications.getDevicePushTokenAsync();
      if (typeof device.data === "string" && device.data.trim()) return;
    } catch {
      // APNs may not be ready yet.
    }
    await delay(500);
  }
}

async function messagingGetToken(): Promise<string | null> {
  try {
    const {
      getMessaging,
      getToken,
      registerDeviceForRemoteMessages,
    } = await import("@react-native-firebase/messaging");
    const messaging = getMessaging();
    if (Platform.OS === "ios") {
      await registerDeviceForRemoteMessages(messaging);
    }
    const token = await getToken(messaging);
    return typeof token === "string" && token.trim() ? token.trim() : null;
  } catch {
    return null;
  }
}

/**
 * Returns a FCM registration token suitable for PUT /v1/devices/push-token.
 * Never returns a raw APNs hex token.
 */
export async function getFcmRegistrationToken(): Promise<string | null> {
  if (Platform.OS !== "ios" && Platform.OS !== "android") return null;

  await waitForApnsToken();

  const fcm = await messagingGetToken();
  if (fcm && looksLikeFcmToken(fcm)) return fcm;
  if (fcm && looksLikeApnsToken(fcm)) return null;

  // Android without RN Firebase still often yields an FCM token via expo-notifications.
  if (Platform.OS === "android") {
    try {
      const device = await Notifications.getDevicePushTokenAsync();
      const token = typeof device.data === "string" ? device.data.trim() : "";
      if (looksLikeFcmToken(token)) return token;
    } catch {
      // ignore
    }
  }

  return null;
}

export async function registerPushTokenFromString(
  token: string
): Promise<string | null> {
  if (Platform.OS !== "ios" && Platform.OS !== "android") return null;
  if (!looksLikeFcmToken(token)) return null;

  await registerPushToken({
    token,
    platform: Platform.OS,
    app_version: Constants.expoConfig?.version ?? "1.0.0",
    locale: "fr",
  });
  await saveStoredPushToken(token);
  return token;
}

export async function registerCurrentFcmToken(): Promise<string | null> {
  if (Platform.OS !== "ios" && Platform.OS !== "android") return null;

  const { status: existing } = await Notifications.getPermissionsAsync();
  let finalStatus = existing;
  if (existing !== "granted") {
    const asked = await Notifications.requestPermissionsAsync();
    finalStatus = asked.status;
  }
  if (finalStatus !== "granted") return null;

  const token = await getFcmRegistrationToken();
  if (!token) return null;

  return registerPushTokenFromString(token);
}

let refreshUnsub: (() => void) | null = null;

/** Subscribe to FCM token rotations; returns unsubscribe. */
export function subscribeFcmTokenRefresh(
  onToken: (token: string) => void
): () => void {
  refreshUnsub?.();
  refreshUnsub = null;
  let active = true;

  void (async () => {
    try {
      const { getMessaging, onTokenRefresh } = await import(
        "@react-native-firebase/messaging"
      );
      if (!active) return;
      refreshUnsub = onTokenRefresh(getMessaging(), (token: string) => {
        if (typeof token === "string" && looksLikeFcmToken(token)) {
          onToken(token);
        }
      });
    } catch {
      // RN Firebase unavailable (Expo Go / missing native module).
    }
  })();

  return () => {
    active = false;
    refreshUnsub?.();
    refreshUnsub = null;
  };
}
