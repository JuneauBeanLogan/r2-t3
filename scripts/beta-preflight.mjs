// Offline unless --live-probe is explicitly requested. Run from the project root before starting the Beta fleet.
// Exit 1 blocks launch. WARN means the minimum is met with <25% headroom.
import { readFileSync, statfsSync } from "node:fs";
import { hold, parseFleet, probeFleet, printTable } from "./beta-live-probe.mjs";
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
  return parseFleet(raw);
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

async function main() {
  const { values, tokens } = parseArgs({ args: process.argv.slice(process.argv[2] === "--" ? 3 : 2), tokens: true, options: {
    "live-probe": { type: "boolean" },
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
  let entries;
  check("fleet", () => {
    entries = fleet(values["env-file"]);
    return { message: `${entries.length} host(s) configured. Confirm orchestration:read grants separately.` };
  }, "Provide one valid fleet with unique IDs and read-only grants.",
    'unset T3_MCP_ENVIRONMENTS && node scripts/beta-preflight.mjs --env-file "$HOME/.config/r2-t3/fleet.json"');
  check("hold", hold, "Conflicting credentials, scopes or control settings. Keep live control on HOLD.",
    'env -i PATH="$PATH" node scripts/beta-preflight.mjs --env-file "$HOME/.config/r2-t3/fleet.json"');
  check("bind", () => {
    for (const key of ["STUDIO_BUS_HOST", "LAB_HOST"]) requireValid(!env[key] || env[key] === "127.0.0.1");
    return { message: "Both listeners target 127.0.0.1 only." };
  }, "Use the launcher's IPv4 loopback target.", "export STUDIO_BUS_HOST=127.0.0.1 LAB_HOST=127.0.0.1");
  check("disk", () => disk(Number(minimum)), "Cannot measure available space.", "df -h .");
  if (!values["live-probe"] || !entries || checks.some(c => c.name === "hold" && c.status === "FAIL")) return;
  const { hosts, status, ready } = await probeFleet(entries);
  const hints = [];
  if (hosts.some(h => h.status === "AUTH_REQUIRED")) {
    hints.push("Supply an approved read-only token per host via T3_MCP_ENVIRONMENTS. Never commit tokens.");
  }
  if (hosts.some(h => h.status === "UNREACHABLE")) {
    hints.push("Verify the T3 MCP service is listening on the configured host and port.");
  }
  if (hosts.some(h => h.status === "HTTP_ERROR")) hints.push("Check the MCP endpoint and service response.");
  checks.push({ name: "live-probe", status, hosts, message: `${ready}/${hosts.length} hosts READY.`,
    ...(hints.length && { fix: hints.join(" ") }) });
}

try {
  await main();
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
    if (item.hosts) printTable(item.hosts);
    if (item.fix) console.log("  " + item.fix);
  }
}
if (status === "FAIL") process.exitCode = 1;
