import { formatDistance, formatDuration } from "@/lib/nav/format";

describe("formatDistance", () => {
  it.each([
    [4, "10 m"],
    [86, "90 m"],
    [350, "350 m"],
    [996, "1 km"],
    [1000, "1 km"],
    [1240, "1,2 km"],
    [5200, "5,2 km"],
  ])("%d m → %s", (input, expected) => {
    expect(formatDistance(input)).toBe(expected);
  });

  it("returns an empty string for a bad value", () => {
    expect(formatDistance(NaN)).toBe("");
    expect(formatDistance(-5)).toBe("");
  });
});

describe("formatDuration", () => {
  it.each([
    [0, "1 min"],
    [29, "1 min"],
    [780, "13 min"],
    [3540, "59 min"],
    [3600, "1 h 00"],
    [3900, "1 h 05"],
  ])("%d s → %s", (input, expected) => {
    expect(formatDuration(input)).toBe(expected);
  });
});
