import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { once } from "node:events";
import { copyFileSync, linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const secret = "private-diagnostic-canary";
const payload = JSON.stringify({ title: secret, url: "https://private.invalid/mcp", auth: "Bearer " + secret });
function fixture(t, simulator = false) {
  const cwd = mkdtempSync(join(tmpdir(), secret));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const env = { PATH: process.env.PATH, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null" };
  const git = (...args) => execFileSync("git", args, { cwd, env, encoding: "utf8" }).trim();
  git("init", "-q");
  const script = "scripts/beta-diagnose.mjs";
  mkdirSync(join(cwd, "scripts"));
  copyFileSync(new URL("./beta-diagnose.mjs", import.meta.url), join(cwd, script));
  const dist = join(cwd, "apps/lab/dist");
  mkdirSync(join(dist, "assets"), { recursive: true });
  writeFileSync(join(dist, "index.html"), '<script type="module" src="/assets/main.js"></script>');
  const bus = 'fetch("/api/state"); new EventSource("/api/events")';
  writeFileSync(join(dist, "assets/old.js"), bus);
  writeFileSync(join(dist, "assets/main.js"), simulator ? "console.log('local')" : bus);
  writeFileSync(join(cwd, ".gitignore"), "*.jsonl\n");
  git("add", ".");
  git("-c", "user.name=Fixture", "-c", "user.email=test@example.invalid", "commit", "-qm", "fixture");
  const file = join(cwd, secret + ".jsonl");
  function run(args = [], { json = true, fail = false, lab = 0 } = {}) {
    const child = spawnSync(process.execPath, [script, "--lab-port", String(lab), "--bus-port", "0",
      ...(json ? ["--json"] : []), ...args], {
      cwd, encoding: "utf8", timeout: 5000, env: { ...env, HOSTNAME: secret, T3_MCP_ENVIRONMENTS: payload },
    });
    assert(!/private-diagnostic-canary|private\.invalid|https?:|bearer|127\.0\.0\.1/i.test(child.stdout + child.stderr),
      "sensitive output");
    assert.equal(child.stderr, "");
    assert.equal(child.status, fail ? 1 : 0);
    return json ? JSON.parse(child.stdout) : child.stdout;
  }
  return { cwd, file, run, head: git("rev-parse", "HEAD") };
}

test("clean bus checkout with a multi-chunk journal and complete final JSON without newline", t => {
  const { file, run, head } = fixture(t);
  const contents = JSON.stringify({ message: "α".repeat(40000) }) + "\r\n" + payload;
  writeFileSync(file, contents);
  const report = run(["--journal", file]);
  assert.equal(report.status, "PASS");
  assert.equal(report.liveControl, "HOLD");
  assert.deepEqual(report.git, { head, dirty: false });
  assert.equal(report.lab, "bus");
  assert.equal(report.node, process.versions.node);
  assert.equal(report.os.platform, process.platform);
  assert(report.freeGiB >= 0);
  assert.equal(report.ports.bus.state, "available");
  assert.deepEqual(report.journal, { bytes: Buffer.byteLength(contents), lines: 2, health: "clean", tornTail: false });
});

test("torn tails and interior corruption are reported without repair or payload output", t => {
  const { file, run } = fixture(t);
  for (const [suffix, health] of [['{"title":"' + secret, "torn-tail"], ["{\n" + payload, "corrupt"]]) {
    const text = payload + "\n" + suffix;
    writeFileSync(file, text);
    const args = ["--journal", file];
    const report = run(args, { fail: true });
    assert.equal(report.journal.health, health);
    assert.equal(report.journal.tornTail, health === "torn-tail");
    assert.equal(report.journal.lines, text.split("\n").length);
    assert(run(args, { fail: true, json: false }).includes(health));
    assert(readFileSync(file, "utf8") === text);
  }
});

test("simulator-only entry warns even with a stale bus asset", t => {
  const { run } = fixture(t, true);
  const report = run();
  assert.equal(report.status, "WARN");
  assert.equal(report.lab, "simulator");
  assert.equal(report.journal, null);
});

test("private paths, bad options and dirty filenames never appear in either output format", t => {
  const { cwd, file, run } = fixture(t);
  writeFileSync(join(cwd, secret), payload);
  assert.equal(run().git.dirty, true);
  for (const json of [true, false]) {
    run(["--journal", file], { json, fail: true });
    run(["--" + secret], { json, fail: true });
    run(["--host", "0.0.0.0"], { json, fail: true });
  }
});

test("refuses dotenv files and aliases without exposing metadata", t => {
  const { cwd, file, run } = fixture(t);
  const dotenv = join(cwd, ".env.local");
  writeFileSync(dotenv, payload);
  symlinkSync(dotenv, file);
  const hard = join(cwd, "alias.jsonl");
  linkSync(dotenv, hard);
  for (const path of [dotenv, file, hard]) {
    assert.deepEqual(run(["--journal", path], { fail: true }).journal, { health: "unavailable" });
  }
});

test("busy loopback port warns without connecting and becomes available after close", async t => {
  const { run } = fixture(t);
  const listener = createServer(socket => socket.destroy()).listen(0, "127.0.0.1");
  await once(listener, "listening");
  const lab = listener.address().port;
  try {
    const report = run([], { lab });
    assert.equal(report.status, "WARN");
    assert.equal(report.ports.lab.state, "busy");
  } finally {
    await new Promise(resolve => listener.close(resolve));
  }
  assert.equal(run([], { lab }).ports.lab.state, "available");
});
