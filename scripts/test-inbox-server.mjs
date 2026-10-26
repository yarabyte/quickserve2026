import { createServer } from "node:http";
import { handleInboxRequest } from "./test-inbox-lib.mjs";

const PORT = Number(process.env.QS_TEST_INBOX_PORT || 8788);

const server = createServer((req, res) => {
  const path = (req.url || "").split("?")[0];
  if (path === "/__test/orders" || path === "/") {
    handleInboxRequest(req, res);
    return;
  }
  res.writeHead(404, { "content-type": "application/json" });
  res.end(JSON.stringify({ code: "not_found" }));
});

server.on("error", (err) => {
  if (err && err.code === "EADDRINUSE") {
    console.log(`[test-inbox] déjà actif sur http://0.0.0.0:${PORT}`);
    process.exit(0);
  }
  console.error(err);
  process.exit(1);
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`[test-inbox] http://0.0.0.0:${PORT}/__test/orders`);
});
