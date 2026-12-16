import { dispatchUntilOffered } from "@/lib/api/dispatch";
import { authedRequest } from "@/lib/api/client";

jest.mock("@/lib/api/client", () => ({
  ...jest.requireActual("@/lib/api/client"),
  authedRequest: jest.fn(),
}));

describe("dispatchUntilOffered idempotency keys", () => {
  it("uses one stable key per step, even when wave 3 is called twice", async () => {
    const mock = authedRequest as jest.Mock;
    mock.mockReset();
    mock.mockResolvedValue({ offers: [], next_wave: 3, rejected: {} });
    await dispatchUntilOffered("o1", (step) => `k${step}`);
    const keys = mock.mock.calls.map((c) => c[1].idempotencyKey);
    expect(keys).toEqual(["k1", "k2", "k3"]);
  });
});
