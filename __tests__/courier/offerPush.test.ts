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

describe("classifyCourierPush · offre retirée et message", () => {
  // What the backend sends for a push of the "offer" family (offer_id, ids,
  // expiry): the same keys as a new offer, with another event name.
  const offerKeys = {
    offer_id: "F1",
    mission_id: "MIS-1",
    order_id: "ORD-1",
    wave: 2,
    expires_at: "2099-01-01T00:00:00Z",
  };

  it("ne montre pas une offre retirée comme une nouvelle offre", () => {
    const result = classifyCourierPush({ ...offerKeys, event: "offer_withdrawn" });
    expect(result.kind).toBe("offer_gone");
    expect(result.goneReason).toBe("withdrawn");
    expect(result.offer).toBeUndefined();
  });

  it("garde une annulation de course distincte d'un retrait", () => {
    expect(
      classifyCourierPush({ ...offerKeys, event: "mission_cancelled" })
    ).toMatchObject({ kind: "offer_gone", goneReason: "cancelled" });
  });

  it("reconnaît un message du client avec sa commande", () => {
    expect(
      classifyCourierPush({
        kind: "message",
        event: "order_message",
        order_id: "ORD-1",
        message_id: "MSG-9",
      })
    ).toMatchObject({ kind: "message", orderId: "ORD-1", messageId: "MSG-9" });
  });

  it("ne prend pas un message pour une offre même avec des clés d'offre", () => {
    expect(
      classifyCourierPush({ ...offerKeys, event: "order_message", message_id: "M1" }).kind
    ).toBe("message");
  });
});
