import Constants from "expo-constants";
import { Platform } from "react-native";

export type OrderLiveState = {
  title: string;
  subtitle: string;
  /** Epoch ms when ETA ends (countdown on Dynamic Island). */
  etaEndsAt: number;
  progress: number;
};

type LiveActivityApi = {
  startActivity: (
    state: {
      title: string;
      subtitle?: string;
      progressBar?: { date?: number; progress?: number };
      imageName?: string;
      dynamicIslandImageName?: string;
    },
    config?: Record<string, unknown>
  ) => string | undefined;
  updateActivity: (id: string, state: Record<string, unknown>) => void;
  stopActivity: (id: string, state: Record<string, unknown>) => void;
};

const CONFIG = {
  backgroundColor: "#1A1512",
  titleColor: "#F5EFE6",
  subtitleColor: "#A99C89",
  progressViewTint: "#EE5A24",
  progressViewLabelColor: "#F5EFE6",
  deepLinkUrl: "/(customer)/tracking",
  timerType: "circular" as const,
  padding: { horizontal: 16, top: 14, bottom: 14 },
  imagePosition: "left" as const,
  imageAlign: "center" as const,
  imageSize: { width: 36, height: 36 },
  contentFit: "cover" as const,
};

function getLiveActivity(): LiveActivityApi | null {
  if (Platform.OS !== "ios") return null;
  // Expo Go cannot host Live Activity native targets.
  if (Constants.appOwnership === "expo") return null;
  try {
    // Optional native module — null when the app wasn't prebuilt with the plugin.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Native = require("expo-live-activity/build/ExpoLiveActivityModule").default;
    if (!Native) return null;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("expo-live-activity") as LiveActivityApi;
  } catch {
    return null;
  }
}

function toNativeState(state: OrderLiveState) {
  return {
    title: state.title,
    subtitle: state.subtitle,
    progressBar: {
      date: state.etaEndsAt,
    },
    imageName: "qs_mark",
    dynamicIslandImageName: "qs_island",
  };
}

/** True when ActivityKit Live Activities can run (iOS + custom native build). */
export function canUseNativeLiveActivity(): boolean {
  return getLiveActivity() !== null;
}

export function startOrderLiveActivity(state: OrderLiveState): string | null {
  const api = getLiveActivity();
  if (!api) return null;
  try {
    const id = api.startActivity(toNativeState(state), CONFIG);
    return id ?? null;
  } catch {
    return null;
  }
}

export function updateOrderLiveActivity(id: string, state: OrderLiveState) {
  const api = getLiveActivity();
  if (!api) return;
  try {
    api.updateActivity(id, toNativeState(state));
  } catch {
    // ignore
  }
}

export function stopOrderLiveActivity(id: string, state: OrderLiveState) {
  const api = getLiveActivity();
  if (!api) return;
  try {
    api.stopActivity(id, toNativeState(state));
  } catch {
    // ignore
  }
}
