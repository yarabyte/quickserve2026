import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import {
  CORNERS,
  makeRoute,
  offsetMeters,
  onRoute,
  ORIGIN,
  pathFromCorners,
} from "@/lib/nav/testing";
import type { NavUpdate } from "@/lib/nav/navigator";
import type { NavRoute } from "@/lib/nav/types";
import { type GuidanceFix, useGuidance } from "@/lib/nav/useGuidance";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Props = {
  route: NavRoute | null;
  fix: GuidanceFix | null;
  legKey?: string;
  requestReroute: () => Promise<NavRoute | null>;
  speak: (text: string, kind: "alert" | "pre" | "arrive") => void;
  out: { current: NavUpdate | null };
};

function Harness({ out, legKey = "leg-1", ...rest }: Props) {
  out.current = useGuidance({ legKey, ...rest });
  return null;
}

const T0 = Date.UTC(2026, 11, 15, 10, 0, 0);

describe("useGuidance", () => {
  let renderer: ReactTestRenderer;
  const out: Props["out"] = { current: null };
  const speak = jest.fn();
  let clock = T0;

  const fixAt = (point: { lat: number; lng: number }, accuracy = 5): GuidanceFix => {
    clock += 1000;
    jest.setSystemTime(clock);
    return { ...point, accuracy, ts: clock };
  };

  const render = (props: Partial<Props> & Pick<Props, "route" | "fix" | "requestReroute">) => {
    const element = <Harness out={out} speak={speak} {...props} />;
    if (!renderer) act(() => { renderer = create(element); });
    else act(() => renderer.update(element));
  };

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(T0);
    clock = T0;
    speak.mockClear();
    out.current = null;
    renderer = undefined as unknown as ReactTestRenderer;
  });

  afterEach(() => {
    act(() => renderer?.unmount());
    jest.useRealTimers();
  });

  it("stays silent until it has both a route and a fix", () => {
    render({ route: null, fix: fixAt(onRoute(0)), requestReroute: async () => null });
    expect(out.current).toBeNull();
  });

  it("follows the courier along the route and reports less distance each time", () => {
    const route = makeRoute();
    const reroute = jest.fn(async () => null);
    render({ route, fix: fixAt(onRoute(100)), requestReroute: reroute });
    const early = out.current!.remainingMeters;
    render({ route, fix: fixAt(onRoute(400)), requestReroute: reroute });
    const later = out.current!.remainingMeters;
    expect(later).toBeLessThan(early);
    expect(out.current!.offRoute).toBe(false);
    expect(reroute).not.toHaveBeenCalled();
  });

  it("speaks each announcement once, however many fixes arrive", () => {
    const route = makeRoute();
    const step = route.steps[0];
    const approach = Math.max(0, step.distanceMeters - 100);
    render({ route, fix: fixAt(onRoute(approach)), requestReroute: async () => null });
    render({ route, fix: fixAt(onRoute(approach + 5)), requestReroute: async () => null });
    render({ route, fix: fixAt(onRoute(approach + 10)), requestReroute: async () => null });
    const spoken = speak.mock.calls.map((c) => c[0]);
    expect(spoken.length).toBeGreaterThan(0);
    expect(new Set(spoken).size).toBe(spoken.length);
  });

  it("asks for a new route after leaving the road, and follows the new one", async () => {
    const route = makeRoute();
    // Same road, shifted 120 m east: it passes exactly where the courier is.
    const replacement = makeRoute({
      path: pathFromCorners(CORNERS, 20, offsetMeters(ORIGIN, 120, 0)),
    });
    const reroute = jest.fn(async () => replacement);
    render({ route, fix: fixAt(onRoute(300)), requestReroute: reroute });
    for (let i = 0; i < 6; i++) {
      await act(async () => {
        render({ route, fix: fixAt(onRoute(300, 120, 0)), requestReroute: reroute });
      });
    }
    expect(reroute).toHaveBeenCalledTimes(1);
    // The context now publishes the new route as the `route` prop.
    await act(async () => {
      render({ route: replacement, fix: fixAt(onRoute(310, 120, 0)), requestReroute: reroute });
    });
    expect(out.current!.offRoute).toBe(false);
    expect(out.current!.crossTrackMeters).toBeLessThan(15);
  });

  it("does not hammer the backend when it keeps returning the same route", async () => {
    const route = makeRoute();
    const reroute = jest.fn(async () => makeRoute()); // identical to `route`
    render({ route, fix: fixAt(onRoute(300)), requestReroute: reroute });
    for (let i = 0; i < 12; i++) {
      await act(async () => {
        render({ route, fix: fixAt(onRoute(300, 120, 0)), requestReroute: reroute });
      });
    }
    // Backoff: at most the first attempt inside the few seconds covered here.
    expect(reroute.mock.calls.length).toBeLessThanOrEqual(1);
  });

  it("treats a failed reroute request as a failure, not as a new route", async () => {
    const route = makeRoute();
    const reroute = jest.fn(async () => {
      throw new Error("503");
    });
    render({ route, fix: fixAt(onRoute(300)), requestReroute: reroute });
    for (let i = 0; i < 8; i++) {
      await act(async () => {
        render({ route, fix: fixAt(onRoute(300, 120, 0)), requestReroute: reroute });
      });
    }
    expect(reroute.mock.calls.length).toBeLessThanOrEqual(1);
    expect(out.current).not.toBeNull();
  });

  it("drops its state when the route goes away", () => {
    const route = makeRoute();
    render({ route, fix: fixAt(onRoute(100)), requestReroute: async () => null });
    expect(out.current).not.toBeNull();
    render({ route: null, fix: fixAt(onRoute(120)), requestReroute: async () => null });
    expect(out.current).toBeNull();
  });
});

describe("geometry helpers used above", () => {
  it("offsets a point by metres", () => {
    const p = offsetMeters(ORIGIN, 0, 111);
    expect(p.lat).toBeGreaterThan(ORIGIN.lat);
  });
});
