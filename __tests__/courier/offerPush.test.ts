import { classifyCourierPush } from "@/lib/courier/offerPayload";

describe("classifyCourierPush · offer_gone", () => {
  it("tells a cancellation from an expired or taken offer", () => {
    expect(classifyCourierPush({ event: "order_cancelled", order_id: "O1" })).toMatchObject({
      kind: "offer_gone",
      goneReason: "cancelled",
    });
    expect(classifyCourierPush({ event: "offer_expired", offer_id: "F1" })).toMatchObject({
      kind: "offer_gone",
      goneReason: "expired",
    });
    expect(classifyCourierPush({ event: "offer_taken", offer_id: "F1" })).toMatchObject({
      kind: "offer_gone",
      goneReason: "taken",
    });
  });
});
