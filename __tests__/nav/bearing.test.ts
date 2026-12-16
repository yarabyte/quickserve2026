import { normalizeBearing, shortestDelta, unwrapBearing } from "@/lib/nav/bearing";

describe("normalizeBearing", () => {
  it("wraps into [0, 360)", () => {
    expect(normalizeBearing(360)).toBe(0);
    expect(normalizeBearing(-10)).toBe(350);
    expect(normalizeBearing(725)).toBe(5);
    expect(normalizeBearing(0)).toBe(0);
  });

  it("returns 0 for non-finite input", () => {
    expect(normalizeBearing(NaN)).toBe(0);
    expect(normalizeBearing(Infinity)).toBe(0);
  });
});

describe("shortestDelta", () => {
  it("takes the short way round", () => {
    expect(shortestDelta(350, 10)).toBe(20);
    expect(shortestDelta(10, 350)).toBe(-20);
    expect(shortestDelta(90, 100)).toBe(10);
  });
});

describe("unwrapBearing", () => {
  it("continues past 360 instead of flipping 359 -> 0", () => {
    expect(unwrapBearing(359, 1)).toBeCloseTo(361, 9);
    expect(unwrapBearing(359, 0)).toBeCloseTo(360, 9);
  });

  it("continues below 0 when turning left across north", () => {
    expect(unwrapBearing(1, 359)).toBeCloseTo(-1, 9);
  });

  it("returns to the 0..360 range when the series comes back", () => {
    expect(unwrapBearing(361, 359)).toBeCloseTo(359, 9);
  });

  it("produces a continuous series (no step larger than 180) for more than a full clockwise turn", () => {
    let prev = 350;
    const series = [prev];
    for (const raw of [355, 2, 9, 20, 100, 200, 300, 355, 4]) {
      prev = unwrapBearing(prev, raw);
      series.push(prev);
    }
    for (let i = 1; i < series.length; i++) {
      expect(Math.abs(series[i] - series[i - 1])).toBeLessThan(180);
    }
    expect(series[series.length - 1]).toBeCloseTo(724, 9);
    expect(normalizeBearing(series[series.length - 1])).toBeCloseTo(4, 9);
  });

  it("keeps the same angle when nothing changed", () => {
    expect(unwrapBearing(725, 5)).toBe(725);
  });

  it("falls back to a normalised value without a usable previous angle", () => {
    expect(unwrapBearing(NaN, 370)).toBe(10);
    expect(unwrapBearing(40, NaN)).toBe(40);
  });
});
