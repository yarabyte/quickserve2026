import { distanceMeters } from "@/lib/map/geo";
import { buildRouteIndex } from "@/lib/nav/geometry";
import { SNAP_ACCEPT_DISTANCE_M, snapToRoute, type SnapResult } from "@/lib/nav/snap";
import {
  ORIGIN,
  TOTAL_M,
  gaussian,
  makeRoute,
  mulberry32,
  offsetMeters,
  onRoute,
  pathFromCorners,
  type Meters,
} from "@/lib/nav/testing";

const route = makeRoute();
const index = buildRouteIndex(route.path);

describe("snapToRoute basics", () => {
  it("snaps an on-route point to its along-distance with ~0 cross-track", () => {
    const r = snapToRoute(index, onRoute(400));
    expect(r.alongMeters).toBeCloseTo(400, 0);
    expect(r.crossTrackMeters).toBeLessThan(0.5);
    expect(distanceMeters(r.point, onRoute(400))).toBeLessThan(0.5);
  });

  it("reports the perpendicular distance for a point beside the road", () => {
    const r = snapToRoute(index, onRoute(400, 20, 0));
    expect(r.crossTrackMeters).toBeCloseTo(20, 0);
    expect(r.alongMeters).toBeCloseTo(400, 0);
  });

  it("returns the bearing of the matched leg (north, then east)", () => {
    expect(snapToRoute(index, onRoute(300)).bearingDeg).toBeCloseTo(0, 0);
    expect(snapToRoute(index, onRoute(1400)).bearingDeg).toBeCloseTo(90, 0);
  });

  it("follows the corner: along-distance continues past the turn", () => {
    const r = snapToRoute(index, onRoute(1200));
    expect(r.alongMeters).toBeCloseTo(1200, 0);
    expect(r.segmentIndex).toBeGreaterThan(index.segmentCount / 3);
  });

  it("clamps beyond the route end to the total length", () => {
    const r = snapToRoute(index, offsetMeters(ORIGIN, 800, 1700));
    expect(r.alongMeters).toBeCloseTo(TOTAL_M, 0);
    expect(r.crossTrackMeters).toBeCloseTo(200, 0);
  });
});

describe("snapToRoute monotonic progress", () => {
  it("never moves backwards along a noisy track (+-8 m jitter)", () => {
    const rand = mulberry32(42);
    let hint: SnapResult | null = null;
    let prev = -Infinity;
    for (let s = 0; s <= TOTAL_M; s += 8) {
      const fix = onRoute(s, (rand() - 0.5) * 16, (rand() - 0.5) * 16);
      const r: SnapResult = snapToRoute(index, fix, hint);
      expect(r.alongMeters).toBeGreaterThanOrEqual(prev);
      prev = r.alongMeters;
      hint = r;
    }
    expect(prev).toBeGreaterThan(TOTAL_M - 20);
  });

  it("holds the previous along-distance when the fix falls behind it", () => {
    const first = snapToRoute(index, onRoute(500));
    const back = snapToRoute(index, onRoute(490), first);
    expect(back.alongMeters).toBe(first.alongMeters);
    expect(back.crossTrackMeters).toBeLessThan(0.5);
    expect(distanceMeters(back.point, first.point)).toBeLessThan(0.01);
  });

  it("does not follow a courier who reverses several segments", () => {
    let hint = snapToRoute(index, onRoute(600));
    for (const s of [580, 540, 500, 460]) {
      hint = snapToRoute(index, onRoute(s), hint);
      expect(hint.alongMeters).toBeGreaterThanOrEqual(600 - 1e-9);
    }
  });

  it("advances normally when the fix is ahead of the hint", () => {
    const first = snapToRoute(index, onRoute(500));
    const next = snapToRoute(index, onRoute(540), first);
    expect(next.alongMeters).toBeCloseTo(540, 0);
    expect(next.alongMeters).toBeGreaterThan(first.alongMeters);
  });
});

describe("snapToRoute search window", () => {
  // Up the street and back down the very same street: both legs overlap.
  const outAndBack: Meters[] = [
    [0, 0],
    [0, 1000],
    [0, 0],
  ];
  const loopRoute = buildRouteIndex(pathFromCorners(outAndBack));

  it("sticks to the leg the previous match was on", () => {
    const outbound = snapToRoute(loopRoute, offsetMeters(ORIGIN, 0, 250));
    expect(outbound.alongMeters).toBeCloseTo(250, 0);
    const still = snapToRoute(loopRoute, offsetMeters(ORIGIN, 0, 300), outbound);
    expect(still.alongMeters).toBeCloseTo(300, 0);

    // The return leg: along = 2000 - y. A hint near it must not snap back to the outbound leg.
    const returning = snapToRoute(loopRoute, offsetMeters(ORIGIN, 0, 700), {
      alongMeters: 1250,
      segmentIndex: loopRoute.cumulative.findIndex((c) => c >= 1250),
    });
    expect(returning.alongMeters).toBeCloseTo(1300, 0);
  });

  it("widens the window when the courier jumped far ahead (GPS gap)", () => {
    const start = snapToRoute(index, onRoute(0));
    const jumped = snapToRoute(index, onRoute(1500), start);
    expect(jumped.alongMeters).toBeCloseTo(1500, 0);
    expect(jumped.crossTrackMeters).toBeLessThan(1);
  });

  it("does not teleport progress when nothing is within 100 m", () => {
    const start = snapToRoute(index, onRoute(0));
    // 300 m west of the first corner: close to nothing, and not a reason to jump ahead.
    const lost = snapToRoute(index, onRoute(1000, -300, 0), start);
    expect(lost.crossTrackMeters).toBeGreaterThan(SNAP_ACCEPT_DISTANCE_M);
    expect(lost.alongMeters).toBeLessThan(900);
  });

  it("recovers once the courier is back near the route after being lost", () => {
    const start = snapToRoute(index, onRoute(0));
    const lost = snapToRoute(index, onRoute(1000, -300, 0), start);
    const back = snapToRoute(index, onRoute(1050), lost);
    expect(back.crossTrackMeters).toBeLessThan(1);
    expect(back.alongMeters).toBeCloseTo(1050, 0);
  });

  it("tolerates a hint whose segment index is out of range", () => {
    const r = snapToRoute(index, onRoute(300), { alongMeters: 0, segmentIndex: 9999 });
    expect(r.alongMeters).toBeCloseTo(300, 0);
  });

  it("works on a single-point route", () => {
    const one = buildRouteIndex([ORIGIN]);
    const r = snapToRoute(one, offsetMeters(ORIGIN, 30, 40));
    expect(r.alongMeters).toBe(0);
    expect(r.crossTrackMeters).toBeCloseTo(50, 0);
  });
});

describe("snapToRoute accuracy on noisy tracks", () => {
  it("keeps the cross-track of a gaussian-jittered track below 12 m", () => {
    const rand = mulberry32(7);
    let hint: SnapResult | null = null;
    let worst = 0;
    for (let s = 0; s <= TOTAL_M; s += 10) {
      const noisy = onRoute(s, gaussian(rand) * 3, gaussian(rand) * 3);
      const r: SnapResult = snapToRoute(index, noisy, hint);
      worst = Math.max(worst, r.crossTrackMeters);
      hint = r;
    }
    expect(worst).toBeLessThan(12);
  });
});
