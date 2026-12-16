export type ClientPushDestination = "tracking" | "order" | "chat";

export type ClientPush = {
  kind: string;
  eventId?: string;
  orderId?: string;
  missionId?: string;
  urgent: boolean;
  destination: ClientPushDestination;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : null;
}

function pickString(
  data: Record<string, unknown>,
  ...keys: string[]
): string | undefined {
  for (const key of keys) {
    const value = data[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return undefined;
}

/** Un message du livreur : le toucher ouvre la conversation. */
const MESSAGE = /message/;

const ADJUSTMENT =
  /item|adjust|substitut|unavailable|indispon/;

const URGENT_KIND =
  /delivery_code|code_ready|client_absent|client_waiting|waiting_client/;

function textLooksUrgent(title?: string | null, body?: string | null) {
  const text = `${title ?? ""} ${body ?? ""}`.toLowerCase();
  return (
    text.includes("code de remise") ||
    text.includes("vous attend") ||
    text.includes("8 minute")
  );
}

/** Push data is only a pointer. Order state always comes from a later GET. */
export function parseClientPush(
  raw: unknown,
  hint?: { title?: string | null; body?: string | null }
): ClientPush | null {
  const data = asRecord(raw);
  if (!data) return null;
  const nested = asRecord(data.data) ?? data;
  const kind = (
    pickString(nested, "kind", "event", "type") ?? ""
  ).toLowerCase();
  const orderId = pickString(nested, "order_id", "orderId");
  if (!orderId && !kind) return null;
  const urgent =
    URGENT_KIND.test(kind) || textLooksUrgent(hint?.title, hint?.body);
  return {
    kind,
    eventId: pickString(nested, "event_id", "eventId"),
    orderId,
    missionId: pickString(nested, "mission_id", "missionId"),
    urgent,
    destination: MESSAGE.test(kind) ? "chat" : ADJUSTMENT.test(kind) ? "order" : "tracking",
  };
}

export function clientPushKey(push: ClientPush) {
  return push.eventId || `${push.kind}:${push.orderId ?? ""}`;
}
