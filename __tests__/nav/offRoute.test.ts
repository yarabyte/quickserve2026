import {
  createOffRouteState,
  nextOffRouteState,
  offRouteThreshold,
  type OffRouteSample,
  type OffRouteState,
} from "@/lib/nav/offRoute";

function run(samples: OffRouteSample[], from: OffRouteState = createOffRouteState()) {
  const states: OffRouteState[] = [];
  let s = from;
  for (const sample of samples) {
    s = nextOffRouteState(s, sample);
    states.push(s);
  }
  return states;
}

const far = (crossTrackMeters: number, accuracy = 5): OffRouteSample => ({ crossTrackMeters, accuracy });

describe("off-route trigger", () => {
  it("needs 3 consecutive usable fixes beyond 35 m", () => {
    const [a, b, c] = run([far(50), far(50), far(50)]);
    expect(a.offRoute).toBe(false);
    expect(b.offRoute).toBe(false);
    expect(c.offRoute).toBe(true);
  });

  it("does not trigger at or below the 35 m minimum threshold", () => {
    const states = run([far(35), far(35), far(35), far(30), far(30)]);
    expect(states.every((s) => !s.offRoute)).toBe(true);
  });

  it("resets the strike count when a fix is back within the threshold", () => {
    const states = run([far(50), far(50), far(10), far(50), far(50)]);
    expect(states[2].strikes).toBe(0);
    expect(states[4].offRoute).toBe(false);
    expect(run([far(50)], states[4])[0].offRoute).toBe(true);
  });

  it("triggers immediately for a single usable fix beyond 80 m", () => {
    expect(run([far(95)])[0].offRoute).toBe(true);
    expect(run([far(80)])[0].offRoute).toBe(false);
  });

  it("scales the threshold with accuracy: max(35, 2 x accuracy)", () => {
    expect(offRouteThreshold(5)).toBe(35);
    expect(offRouteThreshold(25)).toBe(50);
    expect(offRouteThreshold(undefined)).toBe(35);
    // 45 m with 25 m accuracy is inside 2 x accuracy = 50 m: never counts.
    expect(run([far(45, 25), far(45, 25), far(45, 25)]).every((s) => !s.offRoute)).toBe(true);
    // 55 m with 25 m accuracy is beyond it: three strikes trigger.
    expect(run([far(55, 25), far(55, 25), far(55, 25)])[2].offRoute).toBe(true);
  });

  it("ignores fixes with accuracy > 30 m for the trigger, even far ones", () => {
    const states = run([far(150, 45), far(150, 45), far(150, 45), far(60, 31)]);
    expect(states.every((s) => !s.offRoute && s.strikes === 0)).toBe(true);
  });

  it("neither counts nor resets strikes on an ignored fix", () => {
    const states = run([far(50), far(50), far(500, 60), far(50)]);
    expect(states[2].strikes).toBe(2);
    expect(states[3].offRoute).toBe(true);
  });

  it("accepts accuracy exactly 30 m as usable", () => {
    expect(run([far(100, 30)])[0].offRoute).toBe(true);
  });

  it("ignores a non-finite cross-track", () => {
    const start = createOffRouteState();
    expect(nextOffRouteState(start, { crossTrackMeters: NaN })).toBe(start);
  });
});

describe("off-route clear", () => {
  const offRoute = run([far(120)])[0];

  it("clears after 2 consecutive fixes below 20 m", () => {
    const [a, b] = run([far(10), far(12)], offRoute);
    expect(a.offRoute).toBe(true);
    expect(b.offRoute).toBe(false);
    expect(b).toEqual(createOffRouteState());
  });

  it("is interrupted by a fix at or above 20 m", () => {
    const states = run([far(10), far(20), far(10)], offRoute);
    expect(states[1].clears).toBe(0);
    expect(states[2].offRoute).toBe(true);
  });

  it("stays off route while the courier is still away", () => {
    const states = run([far(60), far(90), far(45)], offRoute);
    expect(states.every((s) => s.offRoute)).toBe(true);
  });

  it("can clear using low-accuracy fixes so a courier is never stuck off route", () => {
    const [, b] = run([far(8, 45), far(9, 45)], offRoute);
    expect(b.offRoute).toBe(false);
  });

  it("starts a fresh episode after clearing (3 strikes needed again)", () => {
    const cleared = run([far(5), far(5)], offRoute)[1];
    expect(run([far(50), far(50)], cleared).every((s) => !s.offRoute)).toBe(true);
  });
});
