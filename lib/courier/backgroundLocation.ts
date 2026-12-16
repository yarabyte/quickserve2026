import * as Battery from "expo-battery";
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { Platform } from "react-native";
import { sendCourierPings, type PingLocation } from "@/lib/api/courier";
import { ApiError } from "@/lib/api/client";
import { isCourierApp } from "@/lib/appVariant";
import { newIdempotencyKey } from "@/lib/auth/uuid";
import { TEST_DISPATCH_COORDS } from "@/lib/api/zones";

export const COURIER_BG_LOCATION_TASK = "qs-courier-bg-location";

/**
 * Pings refused with a 401 in a row before the task stops itself. A refused
 * ping has already been retried once with a fresh token, so a run of them
 * means the session is over: nobody is signed in to receive this position.
 */
export const UNAUTHORIZED_PINGS_BEFORE_STOP = 3;
let unauthorizedPings = 0;

async function batteryPayload(): Promise<PingLocation["battery"] | undefined> {
  try {
    const level = await Battery.getBatteryLevelAsync();
    if (level < 0) return undefined;
    const state = await Battery.getBatteryStateAsync();
    return {
      level: Math.min(1, Math.max(0, level)),
      is_charging:
        state === Battery.BatteryState.CHARGING ||
        state === Battery.BatteryState.FULL,
    };
  } catch {
    return undefined;
  }
}

async function pingFromLocations(locations: Location.LocationObject[]) {
  if (!locations.length) return;
  const battery = await batteryPayload();
  const testPin = __DEV__ && isCourierApp;
  const batch: PingLocation[] = locations.map((pos) => ({
    uuid: newIdempotencyKey(),
    timestamp: new Date(pos.timestamp || Date.now()).toISOString(),
    is_moving: (pos.coords.speed ?? 0) > 0.8,
    coords: {
      latitude: testPin ? TEST_DISPATCH_COORDS.lat : pos.coords.latitude,
      longitude: testPin ? TEST_DISPATCH_COORDS.lng : pos.coords.longitude,
      accuracy: pos.coords.accuracy ?? undefined,
      speed: pos.coords.speed ?? undefined,
      heading: pos.coords.heading ?? undefined,
      altitude: pos.coords.altitude ?? undefined,
    },
    battery,
  }));
  try {
    await sendCourierPings(batch);
    unauthorizedPings = 0;
  } catch (err) {
    // Keep going — next update retries; uuids are unique so no duplicates.
    // Except when the session is gone: the task would keep the GPS and the
    // foreground notification alive for a courier who is signed out.
    if (err instanceof ApiError && err.problem.status === 401) {
      unauthorizedPings += 1;
      if (unauthorizedPings >= UNAUTHORIZED_PINGS_BEFORE_STOP) {
        unauthorizedPings = 0;
        await stopCourierBackgroundLocation();
      }
    }
  }
}

if (isCourierApp && !TaskManager.isTaskDefined(COURIER_BG_LOCATION_TASK)) {
  TaskManager.defineTask(COURIER_BG_LOCATION_TASK, async ({ data, error }) => {
    if (error) return;
    const locations = (
      data as { locations?: Location.LocationObject[] } | undefined
    )?.locations;
    if (!locations?.length) return;
    await pingFromLocations(locations);
  });
}

export async function startCourierBackgroundLocation(): Promise<boolean> {
  if (!isCourierApp || (Platform.OS !== "ios" && Platform.OS !== "android")) {
    return false;
  }
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== "granted") return false;

  const bg = await Location.requestBackgroundPermissionsAsync();
  if (bg.status !== "granted") return false;

  const already = await Location.hasStartedLocationUpdatesAsync(
    COURIER_BG_LOCATION_TASK
  );
  if (already) return true;

  await Location.startLocationUpdatesAsync(COURIER_BG_LOCATION_TASK, {
    accuracy: Location.Accuracy.High,
    timeInterval: 10_000,
    distanceInterval: 15,
    deferredUpdatesInterval: 10_000,
    showsBackgroundLocationIndicator: true,
    pausesUpdatesAutomatically: false,
    foregroundService: {
      notificationTitle: "Quick Serve Coursier",
      notificationBody: "Position active pour recevoir des courses",
      notificationColor: "#EE5A24",
      // Closing the app closes the tracking: without it the Android service
      // outlives the app and keeps the GPS and the notification on.
      killServiceOnDestroy: true,
    },
  });
  unauthorizedPings = 0;
  return true;
}

export async function stopCourierBackgroundLocation(): Promise<void> {
  if (!isCourierApp) return;
  try {
    const started = await Location.hasStartedLocationUpdatesAsync(
      COURIER_BG_LOCATION_TASK
    );
    if (started) {
      await Location.stopLocationUpdatesAsync(COURIER_BG_LOCATION_TASK);
    }
  } catch {
    // Task may already be stopped.
  }
}
