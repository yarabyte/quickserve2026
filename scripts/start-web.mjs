import { spawn } from "node:child_process";
import { createServer } from "node:http";
import https from "node:https";
import { handleInboxRequest } from "./test-inbox-lib.mjs";

const PORT = Number(process.env.QS_API_PROXY_PORT || 8787);
const TARGET_HOST = "api.quickserve.food";

function corsHeaders(origin) {
  return {
    "access-control-allow-origin": origin || "*",
    "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    "access-control-allow-headers":
      "content-type,authorization,idempotency-key,accept,if-match",
    "access-control-max-age": "86400",
  };
}

function startProxy() {
  return new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      const origin = req.headers.origin;
      if (req.method === "OPTIONS") {
        res.writeHead(204, corsHeaders(origin));
        res.end();
        return;
      }

      const path = (req.url || "").split("?")[0];
      if (path === "/__test/orders") {
        handleInboxRequest(req, res);
        return;
      }

      const headers = { ...req.headers, host: TARGET_HOST };
      delete headers.origin;
      delete headers.referer;

      const proxyReq = https.request(
        {
          hostname: TARGET_HOST,
          path: req.url,
          method: req.method,
          headers,
        },
        (proxyRes) => {
          res.writeHead(proxyRes.statusCode || 502, {
            ...proxyRes.headers,
            ...corsHeaders(origin),
          });
          proxyRes.pipe(res);
        }
      );
      proxyReq.on("error", () => {
        res.writeHead(502, {
          "content-type": "application/json",
          ...corsHeaders(origin),
        });
        res.end(
          JSON.stringify({
            code: "proxy_error",
            user_message: "Impossible de joindre l’API. Réessaie.",
          })
        );
      });
      req.pipe(proxyReq);
    });

    server.on("error", (err) => {
      if (err && err.code === "EADDRINUSE") {
        console.log(
          `[api-proxy] déjà actif sur http://127.0.0.1:${PORT} — réutilisation`
        );
        resolve(null);
        return;
      }
      reject(err);
    });
    server.listen(PORT, "0.0.0.0", () => {
      console.log(`[api-proxy] http://0.0.0.0:${PORT} → https://${TARGET_HOST}`);
      console.log(`[api-proxy] inbox test http://127.0.0.1:${PORT}/__test/orders`);
      resolve(server);
    });
  });
}

function startLanInbox() {
  const port = Number(process.env.QS_TEST_INBOX_PORT || 8788);
  return new Promise((resolve) => {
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
        console.log(`[test-inbox] déjà actif sur http://0.0.0.0:${port}`);
        resolve(null);
        return;
      }
      console.warn("[test-inbox]", err);
      resolve(null);
    });
    server.listen(port, "0.0.0.0", () => {
      console.log(`[test-inbox] http://0.0.0.0:${port}/__test/orders`);
      resolve(server);
    });
  });
}

await startProxy();
await startLanInbox();

if (process.argv.includes("--proxy-only")) {
  // Metro is already running; keep this process for CORS.
} else {
  const variant = process.env.EXPO_PUBLIC_APP_VARIANT || "consumer";
  const expo = spawn("npx", ["expo", "start", "--web"], {
    stdio: "inherit",
    env: {
      ...process.env,
      EXPO_PUBLIC_APP_VARIANT: variant,
      EXPO_PUBLIC_API_BASE_URL: `http://127.0.0.1:${PORT}/v1`,
    },
  });
  expo.on("exit", (code) => process.exit(code ?? 0));
}
