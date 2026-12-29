import { isIPv4 } from "node:net";

const env = process.env;
const requireValid = value => { if (!value) throw new Error(); };

// Mirror the adapter's endpoint restrictions without loading TypeScript on Node 20.
function endpoint(value) {
  requireValid(typeof value === "string" && /^https?:\/\/[^/\\\s@?#]+\/mcp\/?$/i.test(value));
  const url = new URL(value);
  const local = url.hostname === "localhost" || url.hostname === "[::1]" ||
    (isIPv4(url.hostname) && url.hostname.startsWith("127."));
  requireValid((url.protocol === "https:" || local) && ["/mcp", "/mcp/"].includes(url.pathname));
}

function credential(token) {
  requireValid(typeof token === "string" && /^[!-~]+$/.test(token));
  requireValid(!/orchestration:(?!read$)/i.test(token));
  // An advertised broader grant is a veto. Offline inspection cannot
  // authenticate a JWT or determine the permissions of an opaque token.
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[0].startsWith("eyJ")) return;
  const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString());
  for (const key of ["scope", "scopes", "scp"]) {
    if (!(key in claims)) continue;
    const scopes = Array.isArray(claims[key]) ? claims[key] : [claims[key]];
    requireValid(scopes.length === 1 && scopes[0] === "orchestration:read");
  }
}

export function parseFleet(raw) {
  const entries = JSON.parse(raw);
  requireValid(Array.isArray(entries) && entries.length);
  const ids = new Set();
  const tokens = new Set();
  for (const entry of entries) {
    requireValid(Object.keys(entry).every(key => ["environmentId", "label", "mcpUrl", "token"].includes(key)));
    const { environmentId: id, label, mcpUrl, token } = entry;
    requireValid(typeof id === "string" && /^[\w.-]{1,128}$/.test(id) && !ids.has(id));
    ids.add(id);
    requireValid(typeof label === "string" && label.trim() && label.length <= 255 && !/[\p{Cc}\p{Bidi_Control}]/u.test(label));
    endpoint(mcpUrl);
    if (token !== undefined) {
      credential(token);
      tokens.add(token);
    }
  }
  for (const entry of entries) requireValid(!tokens.has(entry.label.trim()) && !tokens.has(entry.environmentId));
  return entries;
}

export function hold() {
  const unsafe = /^(?:T3_|STUDIO_BUS_|R2_|BETA_|LIVE_|ALLOW_|ENABLE_).*(?:WRIT|CONTROL|MUTAT|DISPATCH)/i;
  const conflicts = ["STUDIO_BUS_TOKEN", "T3_MCP_URLS", "T3_MCP_URL", "T3_MCP_TOKEN",
    "T3_ENVIRONMENT_ID", "T3_WEBHOOK_SECRET", "T3_SHOW_TITLES"];
  requireValid(!Object.keys(env).some(key => env[key] && (unsafe.test(key) || conflicts.includes(key))));
  for (const key of ["T3_MCP_SCOPE", "T3_MCP_SCOPES", "T3_SCOPE"]) {
    requireValid(!env[key] || env[key] === "orchestration:read");
  }
  return { message: "Live control remains on HOLD." };
}

// MCP transports read-only events/list over HTTP POST. Never follow a redirect,
// inspect a response body or include untrusted exception text in a receipt.
const protocol = "2026-07-28";
const method = "events/list";
const body = JSON.stringify({
  jsonrpc: "2.0", id: 1, method,
  params: { _meta: {
    "io.modelcontextprotocol/protocolVersion": protocol,
    "io.modelcontextprotocol/clientCapabilities": { extensions: { "io.modelcontextprotocol/events": {} } },
    "io.modelcontextprotocol/clientInfo": { name: "r2-t3", version: "0.1.0" },
  } },
});
const errors = new Set(["ECONNREFUSED", "ETIMEDOUT", "ENOTFOUND", "EHOSTUNREACH", "ENETUNREACH",
  "EAI_AGAIN", "ECONNRESET", "CERT_HAS_EXPIRED", "DEPTH_ZERO_SELF_SIGNED_CERT"]);

async function probe({ mcpUrl, token }, index) {
  const alias = "host-" + (index + 1);
  const signal = AbortSignal.timeout(3000);
  try {
    const response = await fetch(mcpUrl, {
      method: "POST", body, redirect: "manual", signal, credentials: "omit",
      headers: {
        "content-type": "application/json", accept: "application/json, text/event-stream",
        "mcp-method": method, "mcp-protocol-version": protocol,
        ...(token && { authorization: "Bearer " + token }),
      },
    });
    const code = response.status;
    await response.body?.cancel().catch(() => {});
    const status = response.ok ? "READY" : [401, 403].includes(code) ? "AUTH_REQUIRED" : "HTTP_ERROR";
    return { alias, status, code };
  } catch (error) {
    const code = error.cause?.code;
    const errno = signal.aborted || code === "UND_ERR_CONNECT_TIMEOUT" ? "ETIMEDOUT" :
      errors.has(code) ? code : "EIO";
    return { alias, status: "UNREACHABLE", errno };
  }
}

export async function probeFleet(entries) {
  const hosts = await Promise.all(entries.map(probe));
  const ready = hosts.filter(host => host.status === "READY").length;
  return { hosts, ready, status: ready === 0 ? "FAIL" : ready === hosts.length ? "PASS" : "WARN" };
}

export function printTable(hosts) {
  console.log("  Host        Status          HTTP / errno");
  for (const { alias, status, code, errno } of hosts) {
    console.log("  " + alias.padEnd(12) + status.padEnd(16) + (code ?? errno));
  }
}
