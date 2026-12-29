// Offline only. Run from the project root before starting the Beta fleet.
// Exit 1 blocks launch. WARN means the minimum is met with <25% headroom.
import { readFileSync, statfsSync } from "node:fs";
import { isIPv4 } from "node:net";
import { parseArgs } from "node:util";

const env = process.env;
const checks = [];
const rerun = "node scripts/beta-preflight.mjs";
const build = "VITE_STUDIO_BUS=true pnpm --filter @r2-t3/lab run bundle";
const requireValid = value => { if (!value) throw new Error(); };

function check(name, inspect, failure, fix) {
  try {
    checks.push({ name, status: "PASS", ...inspect() });
  } catch {
    // Parser errors can include credentials, private paths or whole input lines.
    checks.push({ name, status: "FAIL", message: failure, fix });
  }
}

function monitor() {
  const dist = new URL("../apps/lab/dist/", import.meta.url);
  const html = readFileSync(new URL("index.html", dist), "utf8").replace(/<!--[\s\S]*?-->/g, "");
  // Inspect the actual entry referenced by Vite, never leftover bundles.
  const entry = html.match(/<script\b[^>]*\ssrc=["']\/(assets\/[\w.-]+\.js)["']/)?.[1];
  requireValid(entry);
  const js = readFileSync(new URL(entry, dist), "utf8");
  requireValid(js.includes("/api/state") && js.includes("/api/events"));
  return { message: "The lab entry contains the Studio Bus state and event clients." };
}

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

function fleet(file) {
  let raw = env.T3_MCP_ENVIRONMENTS;
  if (file !== undefined) {
    requireValid(raw === undefined);
    raw = readFileSync(file, "utf8").trim();
    if (!raw.startsWith("[")) {
      raw = raw.match(/^T3_MCP_ENVIRONMENTS\s*=\s*(.+)$/s)?.[1].trim();
      if (raw?.startsWith("'") && raw.endsWith("'")) raw = raw.slice(1, -1);
    }
  }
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
  return { message: `${ids.size} host(s) configured. Confirm orchestration:read grants separately.` };
}

function hold() {
  const unsafe = /^(?:T3_|STUDIO_BUS_|R2_|BETA_|LIVE_|ALLOW_|ENABLE_).*(?:WRIT|CONTROL|MUTAT|DISPATCH)/i;
  const conflicts = ["STUDIO_BUS_TOKEN", "T3_MCP_URLS", "T3_MCP_URL", "T3_MCP_TOKEN",
    "T3_ENVIRONMENT_ID", "T3_WEBHOOK_SECRET", "T3_SHOW_TITLES"];
  requireValid(!Object.keys(env).some(key => env[key] && (unsafe.test(key) || conflicts.includes(key))));
  for (const key of ["T3_MCP_SCOPE", "T3_MCP_SCOPES", "T3_SCOPE"]) {
    requireValid(!env[key] || env[key] === "orchestration:read");
  }
  return { message: "Live control remains on HOLD." };
}

function disk(minFreeGiB) {
  const { bavail, bsize } = statfsSync(".");
  const free = bavail * bsize / 2 ** 30;
  requireValid(Number.isFinite(free) && free >= 0);
  const status = free < minFreeGiB ? "FAIL" : free < minFreeGiB * 1.25 ? "WARN" : "PASS";
  return {
    status, minFreeGiB,
    message: `${free.toFixed(2)} GiB available. Minimum ${minFreeGiB} GiB.`,
    ...(status !== "PASS" && { fix: "df -h . && du -sh .r2-t3 apps/lab/dist  # Review usage, free space and rerun." }),
  };
}

function main() {
  const { values, tokens } = parseArgs({ tokens: true, options: {
    json: { type: "boolean" }, "env-file": { type: "string" }, "min-free-gib": { type: "string" },
  } });
  requireValid(new Set(tokens.map(t => t.name)).size === tokens.length);
  const minimum = values["min-free-gib"] ?? (process.platform === "darwin" ? "8" : "4");
  requireValid(/^\d+(?:\.\d+)?$/.test(minimum) && Number(minimum) > 0 && Number.isFinite(Number(minimum)));
  check("node", () => {
    requireValid(Number(process.versions.node.split(".")[0]) >= 20);
    return { message: "Node meets the minimum of 20. Use Node 24 for the launcher." };
  }, "Node 20 or newer is required.", "nvm use 24");
  check("lab", monitor, "Lab build missing, unreadable or simulator-only.", build);
  check("fleet", () => fleet(values["env-file"]), "Provide one valid fleet with unique IDs and read-only grants.",
    'unset T3_MCP_ENVIRONMENTS && node scripts/beta-preflight.mjs --env-file "$HOME/.config/r2-t3/fleet.json"');
  check("hold", hold, "Conflicting credentials, scopes or control settings. Keep live control on HOLD.",
    'env -i PATH="$PATH" node scripts/beta-preflight.mjs --env-file "$HOME/.config/r2-t3/fleet.json"');
  check("bind", () => {
    for (const key of ["STUDIO_BUS_HOST", "LAB_HOST"]) requireValid(!env[key] || env[key] === "127.0.0.1");
    return { message: "Both listeners target 127.0.0.1 only." };
  }, "Use the launcher's IPv4 loopback target.", "export STUDIO_BUS_HOST=127.0.0.1 LAB_HOST=127.0.0.1");
  check("disk", () => disk(Number(minimum)), "Cannot measure available space.", "df -h .");
}

try {
  main();
} catch {
  checks.push({ name: "options", status: "FAIL", message: "Use a positive GiB minimum and supply each option once.",
    fix: rerun + " --json" });
}
const status = ["FAIL", "WARN", "PASS"].find(level => checks.some(item => item.status === level));
if (process.argv.slice(2).includes("--json")) {
  console.log(JSON.stringify({ status, liveControl: "HOLD", checks }));
} else {
  console.log(`${status} — Beta preflight. Live control is on HOLD.`);
  for (const item of checks) {
    console.log(`${item.status} ${item.name} — ${item.message}`);
    if (item.fix) console.log("  " + item.fix);
  }
}
if (status === "FAIL") process.exitCode = 1;
