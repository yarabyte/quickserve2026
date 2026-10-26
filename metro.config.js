const { getDefaultConfig } = require("expo/metro-config");
const { withNativeWind } = require("nativewind/metro");
const fs = require("fs");
const path = require("path");

const INBOX_FILE = path.join(__dirname, "scripts", ".test-order-inbox.json");

function readInbox() {
  try {
    const parsed = JSON.parse(fs.readFileSync(INBOX_FILE, "utf8"));
    return Array.isArray(parsed.items) ? parsed.items : [];
  } catch {
    return [];
  }
}

function writeInbox(items) {
  fs.writeFileSync(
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

function definedOnly(item) {
  return Object.fromEntries(
    Object.entries(item).filter(([, value]) => value !== undefined)
  );
}

function mergeItem(prev, next) {
  if (!prev) return next;
  const prevRank = STATUS_RANK[prev.status] ?? 0;
  const nextRank = STATUS_RANK[next.status] ?? 0;
  return {
    ...prev,
    ...definedOnly(next),
    status: nextRank >= prevRank ? next.status : prev.status,
    items: next.items?.length ? next.items : prev.items ?? [],
  };
}

function handleInbox(req, res) {
  const cors = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "content-type,accept,authorization",
  };
  if (req.method === "OPTIONS") {
    res.writeHead(204, cors);
    res.end();
    return;
  }
  if (req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json", ...cors });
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
        const byId = new Map();
        for (const item of [...readInbox(), ...incoming]) {
          if (!item?.id) continue;
          byId.set(item.id, mergeItem(byId.get(item.id), item));
        }
        const items = [...byId.values()];
        writeInbox(items);
        res.writeHead(200, { "Content-Type": "application/json", ...cors });
        res.end(JSON.stringify({ items }));
      } catch {
        res.writeHead(400, { "Content-Type": "application/json", ...cors });
        res.end(JSON.stringify({ code: "bad_inbox" }));
      }
    });
    return;
  }
  res.writeHead(405, cors);
  res.end();
}

function withTestInbox(config) {
  const prev = config.server?.enhanceMiddleware;
  config.server = {
    ...config.server,
    enhanceMiddleware: (middleware, server) => {
      const inner = prev ? prev(middleware, server) : middleware;
      return (req, res, next) => {
        const url = (req.url || "").split("?")[0];
        if (url === "/__test/orders") {
          handleInbox(req, res);
          return;
        }
        return inner(req, res, next);
      };
    },
  };
  return config;
}

const config = getDefaultConfig(__dirname);

module.exports = withTestInbox(
  withNativeWind(config, { input: "./global.css" })
);
