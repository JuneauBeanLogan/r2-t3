import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const optional = ["fleet-init", "beta-smoke", "beta-fleet-start", "beta-preflight",
  "beta-diagnose", "beta-release-manifest", "beta-scripts", "beta-release-check"];
const canary = "private-release-canary";
const passing = `
  import test from "node:test";
  import assert from "node:assert/strict";
  test("offline fixture", () => assert.equal(process.env.T3_MCP_TOKEN, undefined));
`;

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), "beta-release-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const env = { PATH: process.env.PATH, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null" };
  const git = (...args) => execFileSync("git", args, { cwd, env, encoding: "utf8" }).trim();
  git("init", "-q");
  for (const path of ["packages/shared/src", "packages/studio-bus/src", "packages/t3-adapter/src",
    "apps/lab/src/shared.ts", "scripts/beta-release-check.mjs", "scripts/beta-checks.test.mjs",
    "scripts/beta-abba.mjs", "scripts/beta-evidence.mjs"]) {
    cpSync(new URL("../" + path, import.meta.url), join(cwd, path), { recursive: true });
  }
  const write = (path, body) => writeFileSync(join(cwd, path), body);
  const suite = name => "scripts/" + name + ".test.mjs";
  // Stub the gate suite as well so nested fixture runs terminate.
  for (const name of optional) write(suite(name), passing);
  function commit() {
    git("add", ".");
    git("-c", "user.name=Fixture", "-c", "user.email=test@example.invalid", "commit", "-qm", "Fixture");
  }
  function run(expected, args = ["--require-all"], extra = {}) {
    const child = spawnSync(process.execPath, ["scripts/beta-release-check.mjs", "--json", ...args], {
      cwd, encoding: "utf8", timeout: 20000, env: { ...env, T3_MCP_TOKEN: canary, ...extra },
    });
    assert(!(child.stdout + child.stderr).includes(canary), "private output escaped");
    assert.equal(child.stderr, "");
    assert.equal(child.status, expected === "PASS" ? 0 : 1);
    const report = JSON.parse(child.stdout);
    assert.equal(report.sha, git("rev-parse", "HEAD"));
    assert.equal(report.liveControl, "HOLD");
    assert.equal(report.status, expected);
    assert.equal(report.decision, expected === "PASS" ? "GO" : "NO-GO");
    return Object.fromEntries(report.checks.map(check => [check.name, check]));
  }
  return { cwd, write, suite, commit, run };
}

test("strict full GO runs every registered suite and returns repeatable evidence", t => {
  const f = fixture(t);
  f.commit();
  const checks = f.run("PASS");
  assert.deepEqual(checks, f.run("PASS"));
  assert(Object.values(checks).every(check => check.status === "PASS"));
  for (const name of optional) assert.equal(checks[name + ".test.mjs"].tests, 1);
  assert(checks["beta-checks.test.mjs"].tests > 0);
});

test("missing optional suite skips by default and blocks strict GO", t => {
  const f = fixture(t);
  rmSync(join(f.cwd, f.suite("beta-smoke")));
  f.commit();
  assert.equal(f.run("PASS", [])["beta-smoke.test.mjs"].status, "SKIP");
  assert.equal(f.run("FAIL")["beta-smoke.test.mjs"].reason, "missing");
  assert.equal(f.run("FAIL", ["--", "--require-all"])["beta-smoke.test.mjs"].reason, "missing");
});

test("baseline is always required", t => {
  const f = fixture(t);
  rmSync(join(f.cwd, f.suite("beta-checks")));
  f.commit();
  assert.equal(f.run("FAIL", [])["beta-checks.test.mjs"].status, "FAIL");
});

test("byte-level shared contract drift blocks a clean commit", t => {
  const f = fixture(t);
  f.write("apps/lab/src/shared.ts", canary);
  f.commit();
  const checks = f.run("FAIL");
  assert.equal(checks["shared-types"].status, "FAIL");
  assert.equal(checks.checkout.status, "PASS");
});

test("failing, skipped and empty suites fail closed without exposing diagnostics", t => {
  const f = fixture(t);
  f.write(f.suite("fleet-init"), passing + `test("broken", () => { throw new Error("${canary}"); });`);
  f.write(f.suite("beta-smoke"), passing + 'test.skip("pending", () => {});');
  f.write(f.suite("beta-preflight"), "");
  f.commit();
  const checks = f.run("FAIL");
  for (const name of ["fleet-init", "beta-smoke", "beta-preflight"]) {
    assert.equal(checks[name + ".test.mjs"].status, "FAIL");
  }
  assert.equal(checks["beta-fleet-start.test.mjs"].status, "PASS");
});

test("a control override or missing bus read-only check prevents GO", t => {
  const f = fixture(t);
  f.commit();
  assert.equal(f.run("FAIL", [], { STUDIO_BUS_WRITE_TOKEN: canary }).liveControl.status, "FAIL");
  const server = "packages/studio-bus/src/server.ts";
  const text = readFileSync(join(f.cwd, server), "utf8");
  // The board GET route has its own identical guard. Break only the
  // simulator boundary after the POST method check in the copied server.
  const post = text.indexOf('if (req.method !== "POST")');
  assert(post >= 0);
  const routes = text.slice(post);
  const broken = routes.replace('if (bus.store.mode !== "simulator") throw', 'if (false) throw');
  assert.notEqual(broken, routes);
  f.write(server, text.slice(0, post) + broken);
  f.commit();
  assert.equal(f.run("FAIL").liveControl.status, "FAIL");
});
