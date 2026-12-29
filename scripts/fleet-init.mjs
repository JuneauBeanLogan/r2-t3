#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { isIPv4 } from "node:net";
import { parseArgs } from "node:util";

const READ = "orchestration:read";
const help = `node scripts/fleet-init.mjs [--input FILE] [--check-scopes]
Reads JSON from stdin by default. Supply an array (or links/environments wrapper)
of {environmentId, mcpUrl or url, optional label}, or Tailscale status JSON.
Tailscale Self and Peer DNS names assume HTTPS /mcp on the default port.
Review candidates before use. Discovery does not establish trust or availability.
Writes the T3_MCP_ENVIRONMENTS array to stdout and creates .env.fleet.example
in the current directory without overwriting. The private studio guide goes to stderr.
--check-scopes validates only. Each endpoint needs explicit read-only evidence.
JWT claims are inspected offline, never authenticated. Opaque tokens cannot be checked.
Output omits tokens and scope metadata. IDs and labels are public to readers.
Add per-host read-only token strings only in a private copy. Leave T3_MCP_URL,
T3_MCP_URLS, T3_ENVIRONMENT_ID and T3_MCP_TOKEN unset. The phone studio is a
separate static workshop, not a fleet monitor. Reserve port 443 before use.`;

const guide = [
  "pnpm studio:phone --host macbook.example.ts.net --owner you@example.com  # MacBook: replace both values",
  "tailscale serve --https=443 5173  # Second terminal, only on an unused dedicated HTTPS origin",
  "# iPhone: sign in to Tailscale as the same owner and open the printed HTTPS URL with #flow.",
].join("\n");

class FleetError extends Error {}

function requireValid(ok, message) {
  if (!ok) throw new FleetError(message);
}

function record(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function dns(name) {
  return name.length <= 253 && name.split(".").every(part =>
    /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part));
}

function endpoint(raw) {
  // Check the original text before URL can discard whitespace or resolve dot segments.
  const match = typeof raw === "string" &&
    /^https?:\/\/(\[[0-9a-f:]+\]|[a-z0-9.-]+)(?::[0-9]{1,5})?\/mcp\/?$/i.exec(raw);
  requireValid(match && URL.canParse(raw), "Invalid MCP URL");
  const url = new URL(raw);
  const host = url.hostname;
  requireValid(url.port !== "0" && url.pathname.startsWith("/mcp") &&
    (host.startsWith("[") || (dns(host) && host === match[1].toLowerCase())), "Invalid MCP host");
  const local = host === "localhost" || host === "[::1]" || (isIPv4(host) && host.startsWith("127."));
  requireValid(url.protocol === "https:" || local, "HTTPS required outside loopback");
  return url.origin + "/mcp";
}

function checkGrant(value) {
  const scopes = typeof value === "string" ? value.split(" ") : value;
  requireValid(Array.isArray(scopes) && scopes.length > 0 && scopes.every(s => s === READ),
    "Expected orchestration:read only");
}

// JSON.parse keeps only the last duplicate key. Count the key tokens in
// validated JSON and compare them with the surviving object properties.
function parseJson(raw) {
  let count = 0;
  const parsed = JSON.parse(raw, (_, value) => {
    if (record(value)) count += Object.keys(value).length;
    return value;
  });
  for (const [token] of raw.matchAll(/"(?:[^"\\]|\\.)*"\s*:?/g)) {
    if (token.endsWith(":")) count--;
  }
  requireValid(count === 0, "Duplicate JSON key");
  return parsed;
}

function claims(token) {
  try {
    const parts = token.split(".");
    if (parts.length !== 3 || !parts.every(p => /^[\w-]+$/.test(p))) return null;
    const payload = parseJson(Buffer.from(parts[1], "base64url").toString("utf8"));
    return record(payload) ? payload : null;
  } catch {
    return null;
  }
}

// Scan even metadata that will be omitted from the output. Evidence from one
// sibling must never authorize another endpoint or token.
function inspect(obj, strict) {
  let evidence = false;
  for (const [key, value] of Object.entries(obj)) {
    const field = key.toLowerCase().replace(/[-_]/g, "");
    if (/(?:scopes?|scp|permissions?)$/.test(field)) {
      checkGrant(value);
      evidence = true;
    } else if (field.endsWith("token") || field === "authorization") {
      const payload = typeof value === "string" ? claims(value.replace(/^Bearer /i, "")) : value;
      const known = record(payload) && inspect(payload, true);
      requireValid(known || (!strict && typeof value === "string" && !value.includes(".")), "Unverifiable token scopes");
      evidence ||= known;
    } else if (value && typeof value === "object") {
      inspect(value, strict);
    }
  }
  return evidence;
}

function tailscale(node) {
  requireValid(record(node) && typeof node.DNSName === "string", "Missing MagicDNS name");
  const name = node.DNSName.replace(/\.$/, "");
  requireValid(dns(name) && name.includes("."), "Invalid MagicDNS name");
  return { ...node, environmentId: Object.hasOwn(node, "ID") ? node.ID : name.split(".")[0], mcpUrl: 'https://' + name + '/mcp' };
}

function inventory(input, strict) {
  requireValid(record(input) || Array.isArray(input), "Expected fleet JSON");
  const runtime = Object.hasOwn(input, "T3_MCP_ENVIRONMENTS");
  let rows = input;
  if (record(input)) {
    const sources = ["Self", "links", "environments", "T3_MCP_ENVIRONMENTS"].filter(k => Object.hasOwn(input, k));
    requireValid(sources.length === 1, "Expected one fleet source");
    const source = sources[0];
    for (const key of ["T3_MCP_URL", "T3_MCP_URLS", "T3_ENVIRONMENT_ID", "T3_MCP_TOKEN"]) {
      requireValid(!Object.hasOwn(input, key), "Conflicting fleet settings");
    }
    if (source === "Self") {
      requireValid(input.Peer === undefined || record(input.Peer), "Invalid Tailscale peers");
      rows = [input.Self, ...Object.values(input.Peer ?? {})].map(tailscale);
    } else {
      rows = input[source];
      if (source === "T3_MCP_ENVIRONMENTS" && typeof rows === "string") rows = parseJson(rows);
    }
    const { [source]: ignored, ...metadata } = input;
    inspect(metadata, strict);
  }
  requireValid(Array.isArray(rows) && rows.length, "Empty or invalid fleet");
  const seen = new Set();
  return rows.map(row => {
    requireValid(record(row), "Invalid environment");
    if (runtime) {
      requireValid(Object.keys(row).every(key => ["environmentId", "label", "url", "mcpUrl", "token"].includes(key)),
        "Unknown M2 field");
    }
    const { mcpUrl, url } = row;
    requireValid((url === undefined) !== (mcpUrl === undefined), "Expected exactly one MCP URL");
    const address = endpoint(mcpUrl ?? url);
    const environmentId = runtime && row.environmentId === undefined
      ? createHash("sha256").update(address).digest("hex").slice(0, 24)
      : row.environmentId;
    requireValid(typeof environmentId === "string" && /^[A-Za-z0-9._-]{1,128}$/.test(environmentId),
      "Invalid environmentId");
    requireValid(!seen.has(environmentId), "Duplicate environmentId");
    seen.add(environmentId);
    for (const key of ["label", "name", "displayName", "hostLabel", "host", "hostname", "hostName", "HostName", "environmentName"]) {
      if (!Object.hasOwn(row, key)) continue;
      const label = row[key];
      requireValid(typeof label === "string" && label.trim() && label.length <= 255 && !/[\p{C}\p{Zl}\p{Zp}]/u.test(label),
        "Invalid host label");
    }
    requireValid(row.token === undefined || typeof row.token === "string", "Invalid token type");
    const evidence = inspect(row, strict);
    requireValid(!strict || evidence, "Missing read-only scope");
    const label = row.label?.trim() ?? new URL(address).host;
    requireValid(label.length <= 255, "Host label too long");
    return { environmentId, label, mcpUrl: address };
  });
}

try {
  const { values } = parseArgs({ options: {
    input: { type: "string" }, "check-scopes": { type: "boolean" }, help: { type: "boolean" },
  } });
  if (values.help) {
    console.log(help);
  } else {
    const raw = readFileSync(values.input && values.input !== "-" ? values.input : 0, "utf8");
    const fleet = inventory(parseJson(raw), !!values["check-scopes"]);
    if (!values["check-scopes"]) {
      // Keep the single-quoted dotenv assignment safe even for apostrophes in labels.
      const json = JSON.stringify(fleet).replaceAll("'", "\\u0027");
      const env = "T3_MCP_ENVIRONMENTS='" + json + "'\n";
      writeFileSync(".env.fleet.example", env, { flag: "wx", mode: 0o600 });
      console.log(JSON.stringify(fleet, null, 2));
      console.error(guide);
    }
  }
} catch (error) {
  // JSON, filesystem and argument errors can include fragments of the input.
  console.error("fleet-init failed. " + (error instanceof FleetError
    ? error.message : "Check input, options and output path. See --help."));
  process.exitCode = 1;
}
