import { telUrl } from "@/lib/chat/contact";

describe("telUrl", () => {
  it("builds a tel: link from a local or international number", () => {
    expect(telUrl("670 00 00 00")).toBe("tel:670000000");
    expect(telUrl("+237 670-00-00-00")).toBe("tel:+237670000000");
  });

  it("refuses an empty, missing or implausible number", () => {
    expect(telUrl(undefined)).toBeNull();
    expect(telUrl("")).toBeNull();
    expect(telUrl("12345")).toBeNull();
    expect(telUrl("1".repeat(16))).toBeNull();
  });

  it("lets nothing but digits and a leading + into the link", () => {
    expect(telUrl("670000000;rm -rf /")).toBe("tel:670000000");
    expect(telUrl("tel:670000000?x=1&call=evil")).toMatch(/^tel:\+?\d+$/);
    expect(telUrl("+237670000000")).toBe("tel:+237670000000");
  });
});
