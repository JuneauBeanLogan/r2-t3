// Offline engineering evidence only. Even a strict GO leaves live control on HOLD.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { lstatSync, readFileSync } from "node:fs";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const root = fileURLToPath(new URL("../", import.meta.url));
const scripts = ["beta-checks", "fleet-init", "beta-smoke", "beta-fleet-start", "beta-preflight",
  "beta-diagnose", "beta-release-manifest", "beta-scripts", "beta-release-check"];
const source = path => readFileSync(new URL("../" + path, import.meta.url));
const child = (program, args) => spawnSync(program, args, {
  cwd: root, env: { PATH: process.env.PATH }, encoding: "utf8",
  stdio: ["ignore", "pipe", "pipe"], timeout: 120000, killSignal: "SIGKILL",
});

function revision() {
  const head = child("git", ["rev-parse", "--verify", "HEAD^{commit}"]);
  assert.equal(head.status, 0);
  assert.match(head.stdout.trim(), /^[a-f0-9]{40}$/);
  return head.stdout.trim();
}

// Run in a dedicated child with no inherited credentials. The in-memory bus
// has no adapter, journal, T3 endpoint or simulator. Test both authorization
// layers so a blanket denial or a missing endpoint cannot pass.
export async function verifyHold() {
  const hooks = registerHooks({
    resolve(name, context, next) {
      if (["@r2-t3/shared", "@r2-t3/t3-adapter"].includes(name)) {
        name = new URL(`../packages/${name.split("/")[1]}/src/index.ts`, import.meta.url).href;
      }
      return next(name, context);
    },
    load(url, context, next) {
      if (!url.endsWith(".ts")) return next(url, context);
      const text = readFileSync(new URL(url), "utf8");
      return { format: "module", source: stripTypeScriptTypes(text, { mode: "transform" }), shortCircuit: true };
    },
  });
  const { StudioBus } = await import("../packages/studio-bus/src/bus.ts");
  const { startServer } = await import("../packages/studio-bus/src/server.ts");
  hooks.deregister();
  const readToken = randomUUID();
  const writeToken = randomUUID();
  const bus = new StudioBus({ mode: "t3-live" });
  const server = startServer({ bus, readToken, writeToken, webhook: {}, host: "127.0.0.1", port: 0 });
  await once(server, "listening");
  try {
    const base = "http://127.0.0.1:" + server.address().port + "/api/";
    const probe = (path, token, method = "GET") => fetch(base + path, {
      method, redirect: "error", signal: AbortSignal.timeout(3000),
      headers: { authorization: "Bearer " + token },
      body: method === "GET" ? undefined : '{"action":"pause"}',
    });
    const state = await probe("state", readToken);
    assert.equal(state.status, 200);
    assert.equal((await state.json()).mode, "t3-live");
    const control = "computer/computer-rig/control";
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      assert.equal((await probe(control, readToken, method)).status, 403);
    }
    const denied = await probe(control, writeToken, "POST");
    assert.equal(denied.status, 409);
    assert.equal((await denied.json()).error, "T3 is read-only");
  } finally {
    const closed = once(server, "close");
    server.close();
    server.closeAllConnections();
    await closed;
  }
}

function guard() {
  const override = /^(?:T3_|STUDIO_BUS_|R2_|BETA_|LIVE_|ALLOW_|ENABLE_).*(?:WRIT|CONTROL|MUTAT|DISPATCH)|^STUDIO_BUS_TOKEN$/i;
  assert(!Object.keys(process.env).some(key => override.test(key) && process.env[key]));
  const mcp = source("packages/t3-adapter/src/mcp.ts").toString();
  const tools = [...mcp.matchAll(/["'](t3_\w+)["']/g)].map(match => match[1]);
  assert.deepEqual([...new Set(tools)], ["t3_thread_list"]);
  const run = child(process.execPath, ["--input-type=module", "-e",
    'import { verifyHold } from "./scripts/beta-release-check.mjs"; await verifyHold(); console.log("HOLD");']);
  assert.equal(run.status, 0);
  assert.equal(run.stdout.trim(), "HOLD");
}

function suite(name, required) {
  const path = `scripts/${name}.test.mjs`;
  const file = lstatSync(new URL("../" + path, import.meta.url), { throwIfNoEntry: false });
  if (!file) return { status: required ? "FAIL" : "SKIP", reason: "missing" };
  assert(file.isFile());
  // Run node:test directly in one fresh child per suite. The --test CLI
  // can count an empty file as a passing wrapper test.
  const run = child(process.execPath, ["--test-reporter=tap", path]);
  assert.equal(run.status, 0);
  const counts = run.stdout.match(/\n# tests ([1-9]\d*)\n# suites \d+\n# pass (\d+)\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n# duration_ms [\d.]+\s*$/);
  assert(counts && counts[1] === counts[2]);
  return { tests: Number(counts[1]) };
}

function cleanCheckout() {
  const tree = child("git", ["status", "--porcelain=v1", "--untracked-files=all"]);
  assert.equal(tree.status, 0);
  assert.equal(tree.stdout, "");
}

function main() {
  const checks = [];
  function check(name, inspect) {
    try {
      checks.push({ name, status: "PASS", ...inspect() });
    } catch {
      // Never echo test diagnostics, command arguments or assertion diffs.
      checks.push({ name, status: "FAIL" });
    }
  }
  let sha = null;
  let requireAll = false;
  check("options", () => {
    // pnpm forwards an explicit separator. Keep subsequent options strict.
    const args = process.argv.slice(process.argv[2] === "--" ? 3 : 2);
    const { values } = parseArgs({ args, options: { json: { type: "boolean" }, "require-all": { type: "boolean" } } });
    requireAll = !!values["require-all"];
  });
  check("revision", () => { sha = revision(); cleanCheckout(); });
  check("shared-types", () => {
    const types = source("packages/shared/src/types.ts");
    assert(types.length && types.equals(source("apps/lab/src/shared.ts")));
  });
  check("liveControl", guard);
  for (const name of scripts) {
    check(name + ".test.mjs", () => suite(name, requireAll || name === "beta-checks"));
  }
  check("checkout", () => {
    assert.equal(revision(), sha);
    cleanCheckout();
  });
  const failed = checks.some(check => check.status === "FAIL");
  const status = failed ? "FAIL" : "PASS";
  const decision = failed ? "NO-GO" : "GO";
  if (process.argv.slice(2).includes("--json")) {
    console.log(JSON.stringify({ sha, status, decision, requireAll, liveControl: "HOLD", checks }));
  } else {
    console.log(`${decision} — offline Beta checks at ${sha ?? "unknown revision"}. Live control stays on HOLD.`);
    for (const { name, status, tests, reason } of checks) {
      console.log(status, name, tests ? `(${tests} tests)` : reason ?? "");
    }
  }
  if (failed) process.exitCode = 1;
}

if (import.meta.main) main();
