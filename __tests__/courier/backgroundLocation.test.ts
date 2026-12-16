const mockStart = jest.fn(async () => {});
const mockStop = jest.fn(async () => {});
const mockHasStarted = jest.fn(async () => true);
const mockPings = jest.fn();

jest.mock("@/lib/appVariant", () => ({ isCourierApp: true }));
jest.mock("expo-battery", () => ({
  getBatteryLevelAsync: jest.fn(async () => 0.8),
  getBatteryStateAsync: jest.fn(async () => 1),
  BatteryState: { CHARGING: 2, FULL: 3 },
}));
jest.mock("expo-task-manager", () => ({
  isTaskDefined: () => false,
  defineTask: jest.fn(),
}));
jest.mock("expo-location", () => ({
  Accuracy: { High: 4 },
  requestForegroundPermissionsAsync: jest.fn(async () => ({ status: "granted" })),
  requestBackgroundPermissionsAsync: jest.fn(async () => ({ status: "granted" })),
  hasStartedLocationUpdatesAsync: (...args: unknown[]) => mockHasStarted(...(args as [])),
  startLocationUpdatesAsync: (...args: unknown[]) => (mockStart as jest.Mock)(...args),
  stopLocationUpdatesAsync: (...args: unknown[]) => (mockStop as jest.Mock)(...args),
}));
jest.mock("@/lib/api/courier", () => ({
  sendCourierPings: (...args: unknown[]) => mockPings(...args),
}));
jest.mock("@/lib/api/zones", () => ({ TEST_DISPATCH_COORDS: { lat: 0, lng: 0 } }));
jest.mock("@/lib/auth/uuid", () => ({ newIdempotencyKey: () => "k" }));

import * as TaskManager from "expo-task-manager";
import { ApiError } from "@/lib/api/client";
import {
  UNAUTHORIZED_PINGS_BEFORE_STOP,
  startCourierBackgroundLocation,
} from "@/lib/courier/backgroundLocation";

const fix = {
  data: {
    locations: [
      {
        timestamp: 1,
        coords: { latitude: 3.86, longitude: 11.5, speed: 2, accuracy: 8 },
      },
    ],
  },
};

const refused = (status: number, code: string) =>
  new ApiError({ status, code, userMessage: "x", raw: {} });

// The task is defined when the module loads; read it back from the mock.
const taskBody = (TaskManager.defineTask as jest.Mock).mock.calls[0][1] as (
  arg: unknown
) => Promise<void>;
const runTask = () => taskBody(fix);

beforeEach(() => {
  mockStart.mockClear();
  mockStop.mockClear();
  mockPings.mockReset();
  mockHasStarted.mockResolvedValue(true);
});

describe("background location service", () => {
  it("asks the foreground service to die with the app instead of outliving it", async () => {
    mockHasStarted.mockResolvedValueOnce(false);
    await startCourierBackgroundLocation();
    expect(mockStart).toHaveBeenCalledTimes(1);
    const options = (mockStart.mock.calls[0] as unknown[])[1] as {
      foregroundService: { killServiceOnDestroy?: boolean };
    };
    expect(options.foregroundService.killServiceOnDestroy).toBe(true);
  });
});

describe("background location task after the session ends", () => {
  it("stops itself after repeated 401 answers", async () => {
    mockPings.mockRejectedValue(refused(401, "unauthorized"));
    for (let i = 0; i < UNAUTHORIZED_PINGS_BEFORE_STOP - 1; i += 1) {
      await runTask();
    }
    expect(mockStop).not.toHaveBeenCalled();
    await runTask();
    expect(mockStop).toHaveBeenCalledTimes(1);
  });

  it("does not stop for one odd 401 between good pings", async () => {
    mockPings.mockRejectedValueOnce(refused(401, "unauthorized"));
    mockPings.mockRejectedValueOnce(refused(401, "unauthorized"));
    mockPings.mockResolvedValueOnce({});
    mockPings.mockRejectedValueOnce(refused(401, "unauthorized"));
    mockPings.mockRejectedValueOnce(refused(401, "unauthorized"));
    for (let i = 0; i < 5; i += 1) await runTask();
    expect(mockStop).not.toHaveBeenCalled();
  });

  it("keeps tracking through network errors and server faults", async () => {
    mockPings.mockRejectedValue(refused(0, "network_error"));
    for (let i = 0; i < 6; i += 1) await runTask();
    mockPings.mockRejectedValue(refused(500, "internal_error"));
    for (let i = 0; i < 6; i += 1) await runTask();
    expect(mockStop).not.toHaveBeenCalled();
  });

  it("keeps tracking when no session is configured in this context", async () => {
    mockPings.mockRejectedValue(refused(0, "auth_not_configured"));
    for (let i = 0; i < 6; i += 1) await runTask();
    expect(mockStop).not.toHaveBeenCalled();
  });
});
