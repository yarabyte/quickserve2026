import { cashChange, parseAmount, quickAmounts } from "@/lib/courier/cash";

describe("espèces", () => {
  it("lit un montant saisi avec ou sans espaces", () => {
    expect(parseAmount("20 000")).toBe(20000);
    expect(parseAmount("20 000")).toBe(20000);
    expect(parseAmount("17500")).toBe(17500);
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("abc")).toBeNull();
    expect(parseAmount("12,5")).toBeNull();
    expect(parseAmount("-5")).toBeNull();
  });

  it("calcule la monnaie sans jamais passer sous zéro", () => {
    expect(cashChange(17500, 20000)).toBe(2500);
    expect(cashChange(17500, 17500)).toBe(0);
    expect(cashChange(17500, 10000)).toBe(0);
  });

  it("propose le compte exact puis les arrondis usuels", () => {
    expect(quickAmounts(17500)).toEqual([17500, 18000, 20000, 50000]);
    expect(quickAmounts(4600)).toEqual([4600, 5000, 6000, 10000]);
    expect(quickAmounts(0)).toEqual([]);
    expect(quickAmounts(Number.NaN)).toEqual([]);
  });
});
