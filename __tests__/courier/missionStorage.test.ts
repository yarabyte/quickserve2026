const mockKvSet = jest.fn();
jest.mock("@/lib/auth/kvStore", () => ({
  kvSet: (...args: unknown[]) => mockKvSet(...args),
  kvGet: jest.fn(),
  kvDelete: jest.fn(),
}));

import { saveActiveMission } from "@/lib/courier/missionStorage";

const mission = { id: "MIS-1", status: "assigned", order_ids: ["ORD-1"] } as never;

describe("saveActiveMission", () => {
  beforeEach(() => mockKvSet.mockReset());

  it("stores the mission and the offer under the account key", async () => {
    mockKvSet.mockResolvedValue(undefined);
    await expect(saveActiveMission("acc-1", mission, null)).resolves.toBe(true);
    expect(mockKvSet).toHaveBeenCalledWith(
      "qs_courier_active_mission_acc-1",
      JSON.stringify({ mission, offer: null })
    );
  });

  it("never throws when the device refuses to store the value", async () => {
    // The server has already accepted the action at this point: a storage
    // failure must not surface as a failed acceptance.
    mockKvSet.mockRejectedValue(new Error("value cannot be stored"));
    await expect(saveActiveMission("acc-1", mission, null)).resolves.toBe(false);
  });
});

describe("saveActiveMission meta", () => {
  it("stores the accepted delivery proof with the mission", async () => {
    mockKvSet.mockReset();
    mockKvSet.mockResolvedValue(undefined);
    await saveActiveMission(
      "acc",
      { id: "MIS-1", status: "at_client" } as never,
      null,
      { deliveryProofFor: "MIS-1:ORD-1" }
    );
    const stored = JSON.parse(mockKvSet.mock.calls.at(-1)[1]);
    expect(stored.meta).toEqual({ deliveryProofFor: "MIS-1:ORD-1" });
  });
});
