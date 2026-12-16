import { buildRouteIndex } from "@/lib/nav/geometry";
import {
  SPEED_RATIO_MAX,
  SPEED_RATIO_MIN,
  clampSpeedRatio,
  etaSeconds,
  plannedSecondsAt,
  pushProgressSample,
  remainingDistance,
  speedRatio,
  type ProgressSample,
} from "@/lib/nav/eta";
import { makeRoute, pathFromCorners, ORIGIN, offsetMeters, TOTAL_M } from "@/lib/nav/testing";
import type { NavRoute, NavStep } from "@/lib/nav/types";

const route = makeRoute();
const index = buildRouteIndex(route.path);

/** Samples at `every` metres, taking `secondsPer100m` per 100 m, starting at t0 (ms). */
function samplesFor(from: number, to: number, secondsPer100m: number, every = 100, t0 = 0): ProgressSample[] {
  const out: ProgressSample[] = [];
  for (let a = from; a <= to; a += every) {
    out.push({ alongMeters: a, ts: t0 + ((a - from) / 100) * secondsPer100m * 1000 });
  }
  return out;
}

describe("remainingDistance", () => {
  it("is the route length minus progress, never negative", () => {
    expect(remainingDistance(index, 0)).toBeCloseTo(TOTAL_M, 0);
    expect(remainingDistance(index, 1000)).toBeCloseTo(1300, 0);
    expect(remainingDistance(index, TOTAL_M + 50)).toBe(0);
  });
});

describe("plannedSecondsAt", () => {
  it("interpolates the step durations along the route", () => {
    expect(plannedSecondsAt(route, index, 0)).toBe(0);
    expect(plannedSecondsAt(route, index, 500)).toBeCloseTo(50, 0);
    expect(plannedSecondsAt(route, index, 1000)).toBeCloseTo(100, 0);
    expect(plannedSecondsAt(route, index, 1400)).toBeCloseTo(160, 0);
    expect(plannedSecondsAt(route, index, TOTAL_M)).toBeCloseTo(280, 0);
  });

  it("scales the route duration when there are no steps", () => {
    const bare = makeRoute({ steps: [] });
    expect(plannedSecondsAt(bare, buildRouteIndex(bare.path), 1150)).toBeCloseTo(140, 0);
  });
});

describe("etaSeconds", () => {
  it("is the whole planned duration at the start", () => {
    expect(etaSeconds(route, index, 0, 0)).toBeCloseTo(280, 0);
  });

  it("pro-rates the current step by the distance still ahead", () => {
    // Half of step 0 left (50 s) + step 1 (120 s) + step 2 (60 s).
    expect(etaSeconds(route, index, 500, 0)).toBeCloseTo(230, 0);
    // Half of step 1 left (60 s) + step 2 (60 s).
    expect(etaSeconds(route, index, 1400, 1)).toBeCloseTo(120, 0);
  });

  it("sums only the steps that are still ahead", () => {
    expect(etaSeconds(route, index, 1000, 1)).toBeCloseTo(180, 0);
    expect(etaSeconds(route, index, TOTAL_M, 2)).toBeCloseTo(0, 0);
  });

  it("multiplies by the speed ratio", () => {
    expect(etaSeconds(route, index, 500, 0, 1.5)).toBeCloseTo(345, 0);
    expect(etaSeconds(route, index, 500, 0, 0.8)).toBeCloseTo(184, 0);
  });

  it("clamps the speed ratio to [0.6, 1.8] and treats garbage as 1", () => {
    expect(etaSeconds(route, index, 500, 0, 5)).toBeCloseTo(230 * 1.8, 0);
    expect(etaSeconds(route, index, 500, 0, 0.1)).toBeCloseTo(230 * 0.6, 0);
    expect(etaSeconds(route, index, 500, 0, NaN)).toBeCloseTo(230, 0);
  });

  it("falls back to the route duration when steps are missing", () => {
    const bare = makeRoute({ steps: [] });
    expect(etaSeconds(bare, buildRouteIndex(bare.path), 1150, 0)).toBeCloseTo(140, 0);
  });
});

describe("clampSpeedRatio", () => {
  it("clamps both ends and keeps values in range", () => {
    expect(clampSpeedRatio(0.2)).toBe(SPEED_RATIO_MIN);
    expect(clampSpeedRatio(3)).toBe(SPEED_RATIO_MAX);
    expect(clampSpeedRatio(1.25)).toBe(1.25);
    expect(clampSpeedRatio(Infinity)).toBe(1);
  });
});

describe("speedRatio", () => {
  it("defaults to 1 without enough samples or distance", () => {
    expect(speedRatio(route, index, [])).toBe(1);
    expect(speedRatio(route, index, [{ alongMeters: 0, ts: 0 }])).toBe(1);
    expect(speedRatio(route, index, samplesFor(0, 100, 30))).toBe(1);
  });

  it("is actual / planned: 125 s for a 100 s stretch gives 1.25", () => {
    // 0 -> 1000 m is planned at 100 s.
    const r = speedRatio(route, index, [
      { alongMeters: 0, ts: 0 },
      { alongMeters: 1000, ts: 125_000 },
    ]);
    expect(r).toBeCloseTo(1.25, 2);
  });

  it("is below 1 when the courier is faster than planned", () => {
    const r = speedRatio(route, index, [
      { alongMeters: 0, ts: 0 },
      { alongMeters: 1000, ts: 80_000 },
    ]);
    expect(r).toBeCloseTo(0.8, 2);
  });

  it("clamps to 1.8 when much slower than planned", () => {
    const r = speedRatio(route, index, samplesFor(0, 1000, 40));
    expect(r).toBe(1.8);
  });

  it("clamps to 0.6 when much faster than planned", () => {
    const r = speedRatio(route, index, samplesFor(0, 1000, 4));
    expect(r).toBe(0.6);
  });

  it("only looks at about the last 2 km", () => {
    // 6 km straight, 1 km / 100 s per step.
    const steps: NavStep[] = Array.from({ length: 6 }, (_, i) => ({
      id: i + 1,
      instruction: "Continuez",
      voiceInstruction: "Continuez",
      distanceMeters: 1000,
      durationSeconds: 100,
      maneuver: "straight",
      start: offsetMeters(ORIGIN, 0, i * 1000),
      end: offsetMeters(ORIGIN, 0, (i + 1) * 1000),
    }));
    const long: NavRoute = {
      distanceMeters: 6000,
      durationSeconds: 600,
      path: pathFromCorners([
        [0, 0],
        [0, 6000],
      ]),
      steps,
    };
    const longIndex = buildRouteIndex(long.path);

    // 3 km at 3x slower than planned, then 2.5 km right on plan.
    let samples: ProgressSample[] = [];
    const slow = samplesFor(0, 3000, 30);
    const fast = samplesFor(3100, 5500, 10, 100, slow[slow.length - 1].ts + 10_000);
    for (const s of [...slow, ...fast]) samples = pushProgressSample(samples, s);

    expect(speedRatio(long, longIndex, samples)).toBeCloseTo(1, 1);
    // Without trimming, the slow first 3 km would dominate.
    expect(speedRatio(long, longIndex, [...slow, ...fast])).toBeGreaterThan(1.3);
  });
});

describe("pushProgressSample", () => {
  it("keeps roughly a 2 km window with one older anchor", () => {
    let samples: ProgressSample[] = [];
    for (const s of samplesFor(0, 5000, 10)) samples = pushProgressSample(samples, s);
    const newest = samples[samples.length - 1].alongMeters;
    expect(newest).toBe(5000);
    expect(samples[0].alongMeters).toBeLessThanOrEqual(newest - 2000);
    expect(samples[0].alongMeters).toBeGreaterThanOrEqual(newest - 2100);
    expect(samples.length).toBeLessThan(25);
  });

  it("ignores out-of-order timestamps and does not mutate its input", () => {
    const base = [
      { alongMeters: 0, ts: 1000 },
      { alongMeters: 50, ts: 5000 },
    ];
    const next = pushProgressSample(base, { alongMeters: 60, ts: 3000 });
    expect(next).toEqual(base);
    expect(next).not.toBe(base);
    const appended = pushProgressSample(base, { alongMeters: 90, ts: 9000 });
    expect(appended).toHaveLength(3);
    expect(base).toHaveLength(2);
  });
});
