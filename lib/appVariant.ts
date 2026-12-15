import Constants from "expo-constants";

export type AppVariant = "consumer" | "courier";

export const APP_VARIANT: AppVariant =
  process.env.EXPO_PUBLIC_APP_VARIANT === "courier" ? "courier" : "consumer";

export const isCourierApp = APP_VARIANT === "courier";
export const isConsumerApp = APP_VARIANT === "consumer";

export const APP_DISPLAY_NAME = isCourierApp
  ? "Quick Serve Coursier"
  : "Quick Serve Main";

export const PRIVACY_POLICY_URL = "https://quickserve.food/confidentialite.html";

export const APP_VERSION_LABEL = `${APP_DISPLAY_NAME} · v${
  Constants.expoConfig?.version ?? "1.0.0"
}`;
