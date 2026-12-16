import { ApiError, authedRequest } from "@/lib/api/client";
import { cancelOrder } from "@/lib/api/orders";

jest.mock("@/lib/api/client", () => ({
  ...jest.requireActual("@/lib/api/client"),
  authedRequest: jest.fn(),
}));

const mock = authedRequest as jest.Mock;
const keysSent = () => mock.mock.calls.map((c) => c[1].idempotencyKey);

const apiError = (status: number, code: string) =>
  new ApiError({ status, code, userMessage: code, raw: {} } as never);

beforeEach(() => mock.mockReset());

describe("cancelOrder idempotency key", () => {
  it("replays the same key after a lost answer (timeout, network, 5xx)", async () => {
    mock
      .mockRejectedValueOnce(apiError(0, "timeout"))
      .mockRejectedValueOnce(apiError(503, "unavailable"))
      .mockResolvedValueOnce({ id: "O-A", status: "CANCELLED" });
    await expect(cancelOrder("O-A", "x")).rejects.toBeTruthy();
    await expect(cancelOrder("O-A", "x")).rejects.toBeTruthy();
    await expect(cancelOrder("O-A", "x")).resolves.toMatchObject({ status: "CANCELLED" });
    const keys = keysSent();
    expect(keys).toHaveLength(3);
    expect(new Set(keys).size).toBe(1);
  });

  it("takes a new key once the answer was definite (a 4xx)", async () => {
    mock
      .mockRejectedValueOnce(apiError(409, "transition_forbidden"))
      .mockResolvedValueOnce({ id: "O-B", status: "CANCELLED" });
    await expect(cancelOrder("O-B", "x")).rejects.toBeTruthy();
    await cancelOrder("O-B", "x");
    const keys = keysSent();
    expect(keys[0]).not.toBe(keys[1]);
  });

  it("never shares a key between two orders", async () => {
    mock.mockResolvedValue({ id: "O", status: "CANCELLED" });
    await cancelOrder("O-C", "x");
    await cancelOrder("O-D", "x");
    const keys = keysSent();
    expect(keys[0]).not.toBe(keys[1]);
  });
});
