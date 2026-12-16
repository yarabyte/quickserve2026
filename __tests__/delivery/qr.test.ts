import { readDeliveryQr, sanitizeDeliveryCode } from "@/lib/delivery/qr";

describe("readDeliveryQr", () => {
  const order = "ORD-1ac68e44-a4f3-4a4d-a730-1d7e6a730436";

  it("lit le QR du client et rend le code en majuscules", () => {
    expect(readDeliveryQr(`QS1.${order}.ab23`)).toEqual({
      ok: true,
      orderId: order,
      code: "AB23",
    });
  });

  it("ignore les espaces autour", () => {
    expect(readDeliveryQr(`  QS1.${order}.AB23\n`, order)).toMatchObject({ ok: true });
  });

  it("refuse le QR d'une autre commande avant tout appel serveur", () => {
    expect(readDeliveryQr(`QS1.${order}.AB23`, "ORD-autre")).toEqual({
      ok: false,
      reason: "wrong_order",
    });
  });

  it("refuse tout ce qui n'est pas un QR de remise", () => {
    for (const data of [
      "",
      "https://exemple.com/QS1.x.AB23",
      `QS2.${order}.AB23`,
      `QS1.${order}.AB2`,
      `QS1.${order}.AB234`,
      `QS1.${order}.AB2O`, // O n'existe pas dans l'alphabet des codes
      `QS1..AB23`,
      `QS1.${order}.AB23.extra`,
    ]) {
      expect(readDeliveryQr(data)).toEqual({ ok: false, reason: "not_quick_serve" });
    }
  });
});

describe("sanitizeDeliveryCode", () => {
  it("garde 4 caractères de l'alphabet des codes", () => {
    expect(sanitizeDeliveryCode("ab-2 3x9z")).toBe("AB23");
    expect(sanitizeDeliveryCode("O0I1")).toBe("");
  });
});
