import { clientPushKey, parseClientPush } from "@/lib/notifications/clientPush";

describe("parseClientPush", () => {
  it("sends a message notification to the conversation", () => {
    const push = parseClientPush({ kind: "message", order_id: "ORD-1", event_id: "E1", message_id: "M1" });
    expect(push?.destination).toBe("chat");
    expect(push?.orderId).toBe("ORD-1");
    expect(push?.urgent).toBe(false);
  });

  it("also recognises the event name order_message", () => {
    expect(parseClientPush({ event: "order_message", order_id: "ORD-1" })?.destination).toBe("chat");
  });

  it("keeps the other destinations", () => {
    expect(parseClientPush({ kind: "item_unavailable", order_id: "ORD-1" })?.destination).toBe("order");
    expect(parseClientPush({ kind: "order_status", order_id: "ORD-1" })?.destination).toBe("tracking");
  });

  it("reads the data nested under `data`, and refuses a payload with neither order nor kind", () => {
    expect(parseClientPush({ data: { kind: "message", orderId: "ORD-2" } })?.orderId).toBe("ORD-2");
    expect(parseClientPush({})).toBeNull();
    expect(parseClientPush(null)).toBeNull();
  });

  it("marks a delivery code as urgent but a message never is", () => {
    expect(parseClientPush({ kind: "delivery_code_ready", order_id: "ORD-1" })?.urgent).toBe(true);
    expect(parseClientPush({ kind: "message", order_id: "ORD-1" })?.urgent).toBe(false);
  });

  it("de-duplicates on the event id, else on kind and order", () => {
    const a = parseClientPush({ kind: "message", order_id: "ORD-1", event_id: "E9" })!;
    const b = parseClientPush({ kind: "message", order_id: "ORD-1" })!;
    expect(clientPushKey(a)).toBe("E9");
    expect(clientPushKey(b)).toBe("message:ORD-1");
  });
});
