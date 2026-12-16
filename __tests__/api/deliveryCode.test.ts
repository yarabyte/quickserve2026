const mockRequest = jest.fn();
jest.mock("@/lib/api/client", () => {
  const actual = jest.requireActual("@/lib/api/client");
  return { ...actual, authedRequest: (...a: unknown[]) => mockRequest(...a) };
});

import { refreshDeliveryCode } from "@/lib/api/orders";

beforeEach(() => mockRequest.mockReset());

describe("refreshDeliveryCode", () => {
  it("poste sur la route de régénération de la commande", async () => {
    mockRequest.mockResolvedValue({ order_id: "ORD/1", code: "AB23", expires_at: "x" });
    await refreshDeliveryCode("ORD/1", "2026-12-16T15:30:00Z");
    const [path, options] = mockRequest.mock.calls[0];
    expect(path).toBe("/orders/ORD%2F1/delivery-code/refresh");
    expect(options.method).toBe("POST");
  });

  it("garde la même clé pour le même code, une autre pour le code suivant", async () => {
    mockRequest.mockResolvedValue({});
    await refreshDeliveryCode("ORD-1", "A");
    await refreshDeliveryCode("ORD-1", "A");
    await refreshDeliveryCode("ORD-1", "B");
    const keys = mockRequest.mock.calls.map((c) => c[1].idempotencyKey);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[2]).not.toBe(keys[0]);
  });
});
