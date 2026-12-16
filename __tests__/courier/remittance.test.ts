import { parseRemittanceAmount } from "@/lib/courier/remittance";

describe("parseRemittanceAmount", () => {
  it("accepts whole francs with spaces as thousand separators", () => {
    expect(parseRemittanceAmount("25 000")).toEqual({ ok: true, amount: 25000 });
    expect(parseRemittanceAmount("25 000")).toEqual({ ok: true, amount: 25000 });
  });

  it("is quiet while the field is empty", () => {
    expect(parseRemittanceAmount("  ")).toEqual({ ok: false, error: null });
  });

  it("refuses decimals, signs, letters and zero", () => {
    for (const raw of ["12,5", "12.5", "-100", "1e5", "abc", "0", "000"]) {
      const result = parseRemittanceAmount(raw);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toBeTruthy();
    }
  });

  it("refuses more than the cash the courier holds", () => {
    expect(parseRemittanceAmount("20000", 18500).ok).toBe(false);
    expect(parseRemittanceAmount("18500", 18500)).toEqual({ ok: true, amount: 18500 });
  });
});
