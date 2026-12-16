import { MAX_TIP_XAF, parseTipInput, tipProblem } from "@/lib/checkout/tip";

describe("parseTipInput", () => {
  it("reads whole francs, with a comma, a dot or spaces", () => {
    expect(parseTipInput("500")).toBe(500);
    expect(parseTipInput("1 500")).toBe(1500);
    expect(parseTipInput("250,6")).toBe(251);
  });
  it("treats nothing readable, a negative or a huge value safely", () => {
    expect(parseTipInput("")).toBe(0);
    expect(parseTipInput("abc")).toBe(0);
    expect(parseTipInput("-300")).toBe(0);
    expect(parseTipInput("Infinity")).toBe(0);
  });
});

describe("tipProblem", () => {
  it("accepts up to the ceiling and refuses above it", () => {
    expect(tipProblem(0)).toBeNull();
    expect(tipProblem(MAX_TIP_XAF)).toBeNull();
    expect(tipProblem(MAX_TIP_XAF + 1)).toMatch(/ne peut pas dépasser/);
  });
  it("catches the slipped digit (20000 typed for 2000)", () => {
    expect(tipProblem(parseTipInput("2000000"))).not.toBeNull();
  });
});
