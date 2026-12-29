import { probeFixture } from "./beta-live-probe.fixture.mjs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const secret = "private-canary-729";
const host = { environmentId: "air", label: "Air", mcpUrl: "https://private.invalid/mcp", token: secret };
const fleet = JSON.stringify([host]);

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), "preflight-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const dist = join(cwd, "apps/lab/dist");
  mkdirSync(join(dist, "assets"), { recursive: true });
  mkdirSync(join(cwd, "scripts"));
  copyFileSync(new URL("./beta-live-probe.mjs", import.meta.url), join(cwd, "scripts/beta-live-probe.mjs"));
  copyFileSync(new URL("./beta-preflight.mjs", import.meta.url), join(cwd, "scripts/beta-preflight.mjs"));
  writeFileSync(join(dist, "index.html"), '<script type="module" src="/assets/main.js"></script>');
  const entry = join(dist, "assets/main.js");
  writeFileSync(entry, 'fetch("/api/state"); new EventSource("/api/events")');
  const file = join(cwd, secret);
  function run(expected, { args = [], env = {}, free = 20, platform = "linux", json = true, major = 24 } = {}) {
    // Simulate filesystem and platform boundaries without production test flags.
    const preload = `
      import fs from "node:fs";
      import { syncBuiltinESMExports } from "node:module";
      fs.statfsSync = () => ({ bavail: ${free} * 2 ** 20, bsize: 1024 });
      syncBuiltinESMExports();
      Object.defineProperty(process, "platform", { value: "${platform}" });
      Object.defineProperty(process.versions, "node", { value: "${major}.0.0" });
    `;
    const result = spawnSync(process.execPath, [
      "--import", "data:text/javascript;base64," + Buffer.from(preload).toString("base64"),
      "scripts/beta-preflight.mjs", ...(json ? ["--json"] : []), ...args,
    ], { cwd, env: { T3_MCP_ENVIRONMENTS: fleet, ...env }, encoding: "utf8", timeout: 5000 });
    const output = result.stdout + result.stderr;
    assert(!output.includes(secret) && !output.includes("private.invalid"), "sensitive output");
    assert.equal(result.status, expected === "FAIL" ? 1 : 0);
    if (!json) {
      assert(result.stdout.startsWith(expected));
      return result.stdout;
    }
    const report = JSON.parse(result.stdout);
    assert.equal(report.status, expected);
    assert.equal(report.liveControl, "HOLD");
    for (const item of report.checks) if (item.status !== "PASS") assert(item.fix);
    return Object.fromEntries(report.checks.map(item => [item.name, item]));
  }
  return { cwd, run, entry, file, dist };
}

test("offline PASS in JSON and plain English, including Node 20 minimum", t => {
  const { run } = fixture(t);
  assert.equal(Object.keys(run("PASS", { major: 20 })).length, 6);
  assert.match(run("PASS", { json: false }), /HOLD/);
  assert.equal(run("FAIL", { major: 19 }).node.status, "FAIL");
});

test("simulator entry fails despite an unreferenced bus bundle, missing dist fails", t => {
  const { run, entry, dist } = fixture(t);
  copyFileSync(entry, join(dist, "assets/old.js"));
  writeFileSync(entry, 'console.log("simulator")');
  assert.match(run("FAIL").lab.fix, /VITE_STUDIO_BUS=true/);
  rmSync(dist, { recursive: true });
  assert.equal(run("FAIL").lab.status, "FAIL");
});

test("Linux and Mac disk defaults, low headroom and explicit thresholds", t => {
  const { run } = fixture(t);
  assert.equal(run("PASS", { free: 5 }).disk.minFreeGiB, 4);
  assert.equal(run("WARN", { platform: "darwin", free: 8 }).disk.minFreeGiB, 8);
  assert.equal(run("FAIL", { free: 3 }).disk.status, "FAIL");
  assert.equal(run("WARN", { args: ["--min-free-gib", "18"] }).disk.status, "WARN");
  run("FAIL", { args: ["--min-free-gib", "0"] });
  run("FAIL", { args: ["--min-free-gib", secret] });
});

test("private file as JSON or single assignment, ambiguous and malformed inputs rejected", t => {
  const { run, file } = fixture(t);
  const args = ["--env-file", file];
  const env = { T3_MCP_ENVIRONMENTS: undefined };
  for (const raw of [fleet, "T3_MCP_ENVIRONMENTS='" + fleet + "'"]) {
    writeFileSync(file, raw);
    run("PASS", { args, env });
  }
  run("FAIL", { args });
  writeFileSync(file, "T3_MCP_ENVIRONMENTS=" + fleet + "\nT3_LIVE_CONTROL=1");
  run("FAIL", { args, env });
  writeFileSync(file, "[" + secret);
  run("FAIL", { args, env, json: false });
  run("FAIL", { env });
});

test("rejects duplicates, unsafe endpoints, write declarations and advertised elevated scopes", t => {
  const { run } = fixture(t);
  const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
  const jwt = encode({ alg: "fixture" }) + "." + encode({ scope: "orchestration:write" }) + "." + secret;
  for (const entries of [[], [null], [host, host], ...[
    { environmentId: "" }, { label: undefined }, { mcpUrl: "http://private.invalid/mcp" },
    { mcpUrl: host.mcpUrl + "?token=" + secret }, { mcpUrl: "https://" + secret + "@private.invalid/mcp" },
    { token: jwt }, { token: "orchestration:write" }, { scope: "write" }, { allowWrite: true },
  ].map(change => [{ ...host, ...change }])]) {
    assert.equal(run("FAIL", { env: { T3_MCP_ENVIRONMENTS: JSON.stringify(entries) } }).fleet.status, "FAIL");
  }
});

test("loopback only and no live-control overrides or credential output", t => {
  const { run } = fixture(t);
  for (const key of ["LAB_HOST", "STUDIO_BUS_HOST"]) {
    assert.equal(run("FAIL", { env: { [key]: "0.0.0.0" } }).bind.status, "FAIL");
  }
  for (const key of ["STUDIO_BUS_WRITE_TOKEN", "T3_LIVE_CONTROL", "T3_MCP_SCOPE"]) {
    assert.equal(run("FAIL", { env: { [key]: secret } }).hold.status, "FAIL");
  }
  run("FAIL", { args: ["--write", secret] });
});

test("live preflight is opt-in, uses only discovery and never follows redirects or retries", async t => {
  const { run, calls, entries } = await probeFixture(t, fixture(t).cwd, "beta-preflight");
  await run({ live: false });
  assert.equal(calls.length, 0);
  const report = await run();
  assert.equal(report.status, "WARN");
  const check = report.checks.find(c => c.name === "live-probe");
  assert.equal(check.message, "1/6 hosts READY.");
  assert.deepEqual(check.hosts.map(row => row.status),
    ["READY", "AUTH_REQUIRED", "AUTH_REQUIRED", "HTTP_ERROR", "HTTP_ERROR", "UNREACHABLE"]);
  assert.deepEqual(calls.map(c => c.code).sort(), [200, 302, 401, 403, 503]);
  const text = await run({ json: false, targets: entries.slice(1), exit: 1 });
  assert.match(text, /0\/5 hosts READY/);
  assert.match(text, /Never commit tokens/);
  assert.match(text, /listening/);
  assert.equal((await run({ targets: entries.slice(0, 1) })).status, "PASS");
});

test("invalid fleet prevents even the first live request", async t => {
  const { run, calls, entries } = await probeFixture(t, fixture(t).cwd, "beta-preflight");
  await run({ targets: [entries[0], { ...entries[1], scope: "write" }], exit: 1 });
  assert.equal(calls.length, 0);
});
