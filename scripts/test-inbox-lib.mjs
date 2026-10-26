import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const INBOX_FILE = join(
  dirname(fileURLToPath(import.meta.url)),
  ".test-order-inbox.json"
);

export function readInbox() {
  try {
    const parsed = JSON.parse(readFileSync(INBOX_FILE, "utf8"));
    return Array.isArray(parsed.items) ? parsed.items : [];
  } catch {
    return [];
  }
}

export function writeInbox(items) {
  writeFileSync(
    INBOX_FILE,
    JSON.stringify({ items, updated_at: Date.now() })
  );
}

const STATUS_RANK = {
  DRAFT: 0,
  CANCELLED: 0,
  PAYMENT_PENDING: 1,
  PAID: 2,
  ACCEPTED: 3,
  PREPARING: 4,
  READY: 5,
  COURIER_ASSIGNED: 6,
  AT_RESTAURANT: 7,
  PICKED_UP: 8,
  DELIVERING: 9,
  AT_CLIENT: 10,
  DELIVERED: 11,
  DELIVERY_FAILED: 11,
};

function statusRank(status) {
  return STATUS_RANK[status] ?? 0;
}

function definedOnly(item) {
  return Object.fromEntries(
    Object.entries(item).filter(([, value]) => value !== undefined)
  );
}

function mergeItem(prev, next) {
  if (!prev) return next;
  const keepStatus =
    statusRank(next.status) >= statusRank(prev.status) ? next.status : prev.status;
  return {
    ...prev,
    ...definedOnly(next),
    status: keepStatus,
    items:
      next.items?.length ? next.items : prev.items?.length ? prev.items : [],
  };
}

export function mergeInbox(incoming) {
  const byId = new Map();
  for (const item of [...readInbox(), ...incoming]) {
    if (!item?.id) continue;
    byId.set(item.id, mergeItem(byId.get(item.id), item));
  }
  const items = [...byId.values()];
  writeInbox(items);
  return items;
}

export function corsHeaders(origin) {
  return {
    "access-control-allow-origin": origin || "*",
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-headers": "content-type,accept,authorization",
    "access-control-max-age": "86400",
  };
}

export function handleInboxRequest(req, res) {
  const origin = req.headers.origin;
  const cors = corsHeaders(origin);
  if (req.method === "OPTIONS") {
    res.writeHead(204, cors);
    res.end();
    return;
  }
  if (req.method === "GET") {
    res.writeHead(200, { "content-type": "application/json", ...cors });
    res.end(JSON.stringify({ items: readInbox() }));
    return;
  }
  if (req.method === "POST") {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
        const incoming = Array.isArray(body.items) ? body.items : [];
        const items = mergeInbox(incoming);
        res.writeHead(200, { "content-type": "application/json", ...cors });
        res.end(JSON.stringify({ items }));
      } catch {
        res.writeHead(400, {
          "content-type": "application/json",
          ...cors,
        });
        res.end(JSON.stringify({ code: "bad_inbox" }));
      }
    });
    return;
  }
  res.writeHead(405, cors);
  res.end();
}
