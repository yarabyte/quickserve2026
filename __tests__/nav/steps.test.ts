import { buildRouteIndex } from "@/lib/nav/geometry";
import {
  createStepProgress,
  deriveStepProgress,
  distanceToStepEnd,
  getStepEnds,
  updateStepProgress,
  type StepProgressState,
} from "@/lib/nav/steps";
import { offsetMeters, ORIGIN, TOTAL_M, makeRoute, makeSteps, onRoute } from "@/lib/nav/testing";

const route = makeRoute();
const index = buildRouteIndex(route.path);

describe("getStepEnds", () => {
  it("snaps each step end onto the route as an along-distance", () => {
    const ends = getStepEnds(route, index);
    expect(ends).toHaveLength(3);
    expect(ends[0]).toBeCloseTo(1000, 0);
    expect(ends[1]).toBeCloseTo(1800, 0);
    expect(ends[2]).toBeCloseTo(TOTAL_M, 0);
  });

  it("is non-decreasing and clamped to the route length", () => {
    const ends = getStepEnds(route, index);
    for (let i = 1; i < ends.length; i++) expect(ends[i]).toBeGreaterThanOrEqual(ends[i - 1]);
    expect(ends[ends.length - 1]).toBeLessThanOrEqual(index.totalMeters);
  });

  it("caches per route object", () => {
    expect(getStepEnds(route, index)).toBe(getStepEnds(route, index));
  });

  it("falls back to previous end + step length when a step end is far from the polyline", () => {
    const steps = makeSteps();
    steps[1] = { ...steps[1], end: offsetMeters(ORIGIN, -500, 1000) };
    const odd = makeRoute({ steps });
    const ends = getStepEnds(odd, buildRouteIndex(odd.path));
    expect(ends[1]).toBeCloseTo(1800, 0);
  });
});

describe("deriveStepProgress", () => {
  it("advances 10 m before each step end", () => {
    const ends = getStepEnds(route, index);
    expect(deriveStepProgress(route, index, 0)).toBe(0);
    expect(deriveStepProgress(route, index, ends[0] - 11)).toBe(0);
    expect(deriveStepProgress(route, index, ends[0] - 9)).toBe(1);
    expect(deriveStepProgress(route, index, ends[1] - 11)).toBe(1);
    expect(deriveStepProgress(route, index, ends[1] - 9)).toBe(2);
  });

  it("stays on the last step once the route is finished", () => {
    expect(deriveStepProgress(route, index, TOTAL_M)).toBe(2);
    expect(deriveStepProgress(route, index, TOTAL_M + 500)).toBe(2);
  });

  it("never goes below the previous step index", () => {
    expect(deriveStepProgress(route, index, 100, 1)).toBe(1);
    expect(deriveStepProgress(route, index, 100, 2)).toBe(2);
    expect(deriveStepProgress(route, index, 100, 99)).toBe(2);
  });

  it("skips several steps at once after a long GPS gap", () => {
    expect(deriveStepProgress(route, index, 2100)).toBe(2);
  });

  it("returns 0 for a route without steps", () => {
    const bare = makeRoute({ steps: [] });
    expect(deriveStepProgress(bare, buildRouteIndex(bare.path), 500)).toBe(0);
  });
});

describe("distanceToStepEnd", () => {
  it("measures along the route to the current step end", () => {
    expect(distanceToStepEnd(route, index, 0, 400)).toBeCloseTo(600, 0);
    expect(distanceToStepEnd(route, index, 1, 1200)).toBeCloseTo(600, 0);
  });

  it("never goes negative", () => {
    expect(distanceToStepEnd(route, index, 0, 1500)).toBe(0);
  });

  it("uses the route end when there are no steps", () => {
    const bare = makeRoute({ steps: [] });
    const bareIndex = buildRouteIndex(bare.path);
    expect(distanceToStepEnd(bare, bareIndex, 0, 300)).toBeCloseTo(bareIndex.totalMeters - 300, 6);
  });
});

describe("updateStepProgress", () => {
  it("advances through the steps in order and never regresses along a full trip", () => {
    let state = createStepProgress();
    const seen: number[] = [];
    for (let s = 0; s <= TOTAL_M; s += 5) {
      state = updateStepProgress(route, index, state, s, onRoute(s));
      seen.push(state.stepIndex);
    }
    for (let i = 1; i < seen.length; i++) {
      expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1]);
      expect(seen[i] - seen[i - 1]).toBeLessThanOrEqual(1);
    }
    expect(seen[0]).toBe(0);
    expect(seen[seen.length - 1]).toBe(2);
    expect(new Set(seen)).toEqual(new Set([0, 1, 2]));
  });

  it("keeps the step index when progress stalls or the along-distance is lower", () => {
    let state = updateStepProgress(route, index, createStepProgress(), 1500, onRoute(1500));
    expect(state.stepIndex).toBe(1);
    state = updateStepProgress(route, index, state, 200, onRoute(200));
    expect(state.stepIndex).toBe(1);
  });

  describe("spatial fallback (along-distance stuck at 0 to isolate it)", () => {
    const step0End = 1000;
    const feed = (ys: number[]): StepProgressState => {
      let state = createStepProgress();
      for (const y of ys) state = updateStepProgress(route, index, state, 0, onRoute(y));
      return state;
    };

    it("advances once the courier is 5 m past the closest approach inside 30 m", () => {
      expect(feed([800, 950, 985, 998]).stepIndex).toBe(0);
      expect(feed([800, 950, 985, 998, step0End + 3]).stepIndex).toBe(0);
      expect(feed([800, 950, 985, 998, step0End + 8]).stepIndex).toBe(1);
    });

    it("does not advance while the courier is still approaching", () => {
      expect(feed([800, 900, 950, 975, 990]).stepIndex).toBe(0);
    });

    it("does not arm when the step already starts inside the radius (hairpin)", () => {
      expect(feed([985, 1000, 1030, 1060]).stepIndex).toBe(0);
    });

    it("needs the 5 m margin, so small wobble near the end does not advance", () => {
      expect(feed([800, 960, 972, 970, 974]).stepIndex).toBe(0);
    });

    it("resets the fallback after advancing", () => {
      const state = feed([800, 950, 998, step0End + 8]);
      expect(state.stepIndex).toBe(1);
      expect(state.seenOutside).toBe(false);
      expect(state.minDistance).toBe(Infinity);
    });
  });

  it("does nothing for a route without steps", () => {
    const bare = makeRoute({ steps: [] });
    const state = createStepProgress();
    expect(updateStepProgress(bare, buildRouteIndex(bare.path), state, 500, onRoute(500))).toBe(state);
  });
});
