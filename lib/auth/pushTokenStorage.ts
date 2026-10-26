import { kvDelete, kvGet, kvSet } from "@/lib/auth/kvStore";

const PUSH_TOKEN_KEY = "qs_push_token";

export async function saveStoredPushToken(token: string): Promise<void> {
  await kvSet(PUSH_TOKEN_KEY, token);
}

export async function loadStoredPushToken(): Promise<string | null> {
  return kvGet(PUSH_TOKEN_KEY);
}

export async function clearStoredPushToken(): Promise<void> {
  await kvDelete(PUSH_TOKEN_KEY);
}
