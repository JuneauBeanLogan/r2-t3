import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { registerHooks, stripTypeScriptTypes } from "node:module";
import { parseEnv } from "node:util";
import { phoneAccess, isOwner } from "../apps/lab/server/phone.ts";

// Resolve the uninstalled workspace package and transform MCP and Research Pulse
// parameter properties with Node 24 so these tests exercise the actual M2 parser.
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "@r2-t3/shared") {
      specifier = new URL("../packages/shared/src/index.ts", import.meta.url).href;
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.endsWith("/t3-adapter/src/mcp.ts") && !url.endsWith("/shared/src/types.ts")) return next(url, context);
    const source = stripTypeScriptTypes(readFileSync(new URL(url), "utf8"), { mode: "transform" });
    return { format: "module", source, shortCircuit: true };
  },
});
const { parseEnvironments } = await import("../packages/t3-adapter/src/environments.ts");
hooks.deregister();

const cli = fileURLToPath(new URL("./fleet-init.mjs", import.meta.url));
const read = "orchestration:read";
const write = "orchestration:operate";
const marker = "synthetic-secret-canary";
const row = { environmentId: "mac-1", mcpUrl: "https://mac.example/mcp", scopes: [read] };
const check = "--check-scopes";

function run(t, data, ...args) {
  const cwd = mkdtempSync(join(process.cwd(), ".fleet-test-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const path = join(cwd, ".env.fleet.example");
  const raw = typeof data === "string" ? data : JSON.stringify(data);
  if (args.includes("--input")) writeFileSync(join(cwd, "input.json"), raw);
  const result = spawnSync(process.execPath, [cli, ...args], {
    cwd, input: args.includes("--input") ? "" : raw, encoding: "utf8", env: {},
  });
  assert.ifError(result.error);
  const env = existsSync(path) ? readFileSync(path, "utf8") : undefined;
  assert.ok(![result.stdout, result.stderr, env].join("").includes(marker), "secret escaped");
  if (result.status !== 0 || args.includes(check)) {
    assert.equal(env, undefined);
    assert.equal(result.stdout, "");
  }
  return { ...result, env };
}

function reject(t, data, ...args) {
  const result = run(t, data, ...args);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /^fleet-init failed/);
}

test("six links from file produce matching JSON, M2 dotenv and three guide lines", t => {
  const links = Array.from({ length: 6 }, (_, i) => ({
    environmentId: "host-" + i, url: 'https://host-' + i + '.example:9443/mcp/',
    label: "Office " + i, token: marker, scope: read,
  }));
  const result = run(t, { links }, "--input", "input.json");
  assert.equal(result.status, 0);
  const fleet = JSON.parse(result.stdout);
  assert.deepEqual(fleet, links.map(({ environmentId, url, label }) => ({
    environmentId, mcpUrl: url.slice(0, -1), label,
  })));
  const env = parseEnv(result.env);
  assert.deepEqual(Object.keys(env), ["T3_MCP_ENVIRONMENTS"]);
  assert.deepEqual(JSON.parse(env.T3_MCP_ENVIRONMENTS), fleet);
  assert.deepEqual(parseEnvironments(env), fleet.map(entry => ({ ...entry, token: undefined })));
  assert.equal(result.stderr.trim().split("\n").length, 3);
  assert.match(result.stderr, /tailscale serve --https=443 5173/);
  assert.doesNotMatch(result.stderr, /8443|funnel/i);
  const phone = phoneAccess("macbook.example.ts.net", "you@example.com");
  const request = host => ({ socket: { remoteAddress: "127.0.0.1" },
    headers: { host, origin: "https://" + host, "tailscale-user-login": phone.owner } });
  assert.ok(isOwner(request(phone.host), phone));
  assert.ok(!isOwner(request(phone.host + ":8443"), phone));
  reject(t, fleet, check);
  assert.equal(run(t, { T3_MCP_ENVIRONMENTS: JSON.stringify(fleet.map(r => ({ ...r, token: jwt({ scope: read }) }))) }, check).status, 0);
});

test("Tailscale stdin includes Self and offline Peer, discards private metadata", t => {
  const result = run(t, {
    Self: { ID: "n123", DNSName: "mac.tail.ts.net.", HostName: "MacBook" },
    Peer: { [marker]: { DNSName: "desk.tail.ts.net.", Online: false } },
  });
  assert.equal(result.status, 0);
  assert.deepEqual(JSON.parse(result.stdout).map(r => [r.environmentId, r.mcpUrl]), [
    ["n123", "https://mac.tail.ts.net/mcp"], ["desk", "https://desk.tail.ts.net/mcp"],
  ]);
});

for (const host of ["localhost", "127.0.0.1", "127.2.3.4", "[::1]"]) {
  test("loopback " + host, t => {
    assert.equal(run(t, [{ ...row, mcpUrl: "http://" + host + ":1234/mcp" }], check).status, 0);
  });
}

for (const [name, mcpUrl] of Object.entries({
  malformed: "bad", remote: "http://remote.example/mcp", spoof: "http://localhost.example/mcp",
  shorthand: "http://127.1/mcp", scheme: "ftp://localhost/mcp", port: "https://host:65536/mcp",
  credentials: "https://user:" + marker + "@example.org/mcp", emptyUser: "https://@host/mcp",
  query: "https://host/mcp?" + marker, fragment: "https://host/mcp#", path: "https://host/" + marker,
  newline: "https://ho\nst/mcp", traversal: "https://host/a/../mcp", dns: "https://bad..host/mcp",
  backslash: "https://host\\evil/mcp", encoded: "https://%68ost/mcp",
})) test("reject URL " + name, t => reject(t, [{ ...row, mcpUrl }]));

for (const [name, data] of Object.entries({
  empty: [], invalid: "{" + marker, duplicate: [row, { ...row, environmentId: "mac-1" }],
  ambiguous: { links: [row], environments: [row] }, missingId: [{ mcpUrl: row.mcpUrl }],
  invalidId: [{ ...row, environmentId: "a/b" }], numeric: [{ ...row, environmentId: 1 }],
  bidi: [{ ...row, label: "abc\u202e" }], control: [{ ...row, name: "a\x00b" }],
  host: { Self: { DNSName: "a.example.", HostName: "a\u2066" } },
  dns: { Self: { DNSName: "a.example:443." } }, peer: { Self: { DNSName: "a.example." }, Peer: { a: {} } },
  mixed: [row, { ...row, environmentId: "other", scopes: [read, write] }],
  metadata: { links: [row], auth: { granted_scopes: write } },
  conflict: [{ ...row, scope: read + " " + write }], unknown: [{ ...row, permissions: ["*"] }],
  emptyScopes: [{ ...row, scopes: [] }], nested: [{ ...row, token: { scope: write } }],
})) test("fail closed on " + name, t => reject(t, data));

function jwt(payload) {
  return "e30." + Buffer.from(JSON.stringify(payload)).toString("base64url") + "." + marker;
}

test("inspect advertised token claims even during generation", t => {
  reject(t, [{ ...row, access_token: jwt({ scp: [read, write] }) }]);
  reject(t, [{ ...row, authorization: "Bearer " + jwt({ scope: write }) }], check);
  assert.equal(run(t, [{ ...row, token: jwt({ scope: read }) }], check).status, 0);
});

test("no inference of missing scopes from siblings, opaque tokens or malformed claims", t => {
  reject(t, [row, { environmentId: "other", url: row.mcpUrl }], check);
  reject(t, [{ ...row, token: marker }], check);
  reject(t, [{ ...row, token: jwt({}) }], check);
  reject(t, [{ ...row, token: "a.b." + marker }], check);
});

test("CLI errors never echo unknown options", t => reject(t, [row], "--" + marker));

test("duplicate JSON keys cannot conceal a write grant", t => {
  reject(t, '[{"environmentId":"mac","url":"https://mac/mcp","scope":"write","scop\\u0065":"orchestration:read"}]', check);
  const token = "e30." + Buffer.from('{"scope":"write","scope":"orchestration:read"}').toString("base64url") + ".sig";
  reject(t, [{ ...row, token }], check);
});

test("preserves an existing example without printing it", t => {
  const cwd = mkdtempSync(join(process.cwd(), ".fleet-test-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const path = join(cwd, ".env.fleet.example");
  writeFileSync(path, marker);
  const result = spawnSync(process.execPath, [cli], {
    cwd, input: JSON.stringify([row]), encoding: "utf8", env: {},
  });
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.ok(!result.stderr.includes(marker));
  assert.equal(readFileSync(path, "utf8"), marker);
});

test("M2 labels, case-sensitive IDs and dotenv quoting round-trip", t => {
  const label = "James's #1 \"Mac\" $(echo demo)";
  const result = run(t, [{ ...row, label, environmentId: "_mac.1" },
    { ...row, environmentId: "_Mac.1", label: "x".repeat(255) }]);
  assert.equal(result.status, 0);
  const parsed = parseEnvironments(parseEnv(result.env));
  assert.equal(parsed[0].label, label);
  assert.equal(parsed[1].label.length, 255);
  assert.deepEqual(JSON.parse(result.stdout), JSON.parse(JSON.stringify(parsed)));
});

test("M2 default ID and label match the runtime and token stays private", t => {
  const config = { T3_MCP_ENVIRONMENTS: JSON.stringify([{ url: row.mcpUrl + "/", token: marker }]) };
  const result = run(t, config);
  assert.equal(result.status, 0);
  const [{ token, ...expected }] = parseEnvironments(config);
  assert.deepEqual(JSON.parse(result.stdout), [expected]);
  reject(t, config, check);
});

for (const [name, entry] of Object.entries({
  labelLength: { label: "x".repeat(256) }, idLength: { environmentId: "a".repeat(129) },
  tokenType: { token: 42 }, legacySlot: { tokenEnv: "UNSUPPORTED" }, bothUrls: { url: row.mcpUrl },
})) test("M2 rejects " + name, t => {
  const config = { T3_MCP_ENVIRONMENTS: JSON.stringify([{ mcpUrl: row.mcpUrl, ...entry }]) };
  assert.throws(() => parseEnvironments(config));
  reject(t, config);
});

for (const key of ["T3_MCP_URL", "T3_MCP_TOKEN", "T3_MCP_URLS", "T3_ENVIRONMENT_ID"]) {
  test("M2 rejects conflicting " + key, t => {
    const config = { T3_MCP_ENVIRONMENTS: JSON.stringify([{ url: row.mcpUrl }]), [key]: marker };
    assert.throws(() => parseEnvironments(config));
    reject(t, config);
  });
}
