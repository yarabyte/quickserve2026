import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

/**
 * SecureStore is native-only. On web it stubs native methods and throws
 * `getValueWithKeyAsync is not a function`. Use localStorage instead.
 */
const webKey = (key: string) => `qs_kv_${key}`;

export async function kvGet(key: string): Promise<string | null> {
  if (Platform.OS === "web") {
    try {
      return localStorage.getItem(webKey(key));
    } catch {
      return null;
    }
  }
  return SecureStore.getItemAsync(key);
}

export async function kvSet(key: string, value: string): Promise<void> {
  if (Platform.OS === "web") {
    localStorage.setItem(webKey(key), value);
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

export async function kvDelete(key: string): Promise<void> {
  if (Platform.OS === "web") {
    localStorage.removeItem(webKey(key));
    return;
  }
  await SecureStore.deleteItemAsync(key);
}
