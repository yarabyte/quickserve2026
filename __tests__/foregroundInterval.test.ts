import type { AppStateStatus } from "react-native";
import { foregroundInterval } from "@/lib/foregroundInterval";

function fakeAppState(initial: AppStateStatus = "active") {
  let listener: ((state: AppStateStatus) => void) | null = null;
  const remove = jest.fn(() => {
    listener = null;
  });
  const source = {
    currentState: initial,
    addEventListener: (_: "change", fn: (state: AppStateStatus) => void) => {
      listener = fn;
      return { remove };
    },
  };
  return {
    source,
    remove,
    go(state: AppStateStatus) {
      source.currentState = state;
      listener?.(state);
    },
  };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe("foregroundInterval", () => {
  it("runs on every beat while the app is on screen", () => {
    const app = fakeAppState();
    const run = jest.fn();
    const stop = foregroundInterval(run, 1000, app.source);
    jest.advanceTimersByTime(3000);
    expect(run).toHaveBeenCalledTimes(3);
    stop();
  });

  it("sends nothing while the app is off screen", () => {
    const app = fakeAppState();
    const run = jest.fn();
    const stop = foregroundInterval(run, 1000, app.source);
    app.go("background");
    jest.advanceTimersByTime(60_000);
    expect(run).not.toHaveBeenCalled();
    stop();
  });

  it("runs once at once when the app comes back", () => {
    const app = fakeAppState("background");
    const run = jest.fn();
    const stop = foregroundInterval(run, 60_000, app.source);
    app.go("active");
    expect(run).toHaveBeenCalledTimes(1);
    stop();
  });

  it("does not run for the inactive and background transitions", () => {
    const app = fakeAppState();
    const run = jest.fn();
    const stop = foregroundInterval(run, 1000, app.source);
    app.go("inactive");
    app.go("background");
    expect(run).not.toHaveBeenCalled();
    stop();
  });

  it("stops the timer and the listener", () => {
    const app = fakeAppState();
    const run = jest.fn();
    const stop = foregroundInterval(run, 1000, app.source);
    stop();
    jest.advanceTimersByTime(5000);
    expect(run).not.toHaveBeenCalled();
    expect(app.remove).toHaveBeenCalledTimes(1);
  });
});
