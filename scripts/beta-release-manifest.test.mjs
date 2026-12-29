import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

const secret = "private-manifest-canary";
const script = "scripts/beta-release-manifest.mjs";
const verify = ["--verify", "manifest.json"];
const files = [
  "apps/lab/src/shared.ts", "docs/BETA-EXAMPLE.md", "package.json", "packages/shared/src/types.ts",
  "scripts/beta-a.test.mjs", script, "scripts/beta-z.mjs", "scripts/fleet-init.mjs", "scripts/fleet-init.test.mjs",
];

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), secret));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const env = { PATH: process.env.PATH, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null" };
  const git = (...args) => execFileSync("git", args, { cwd, env, encoding: "utf8" }).trim();
  const path = name => join(cwd, name);
  for (const file of [...files, "scripts/dev.mjs", "docs/BETA.md"]) {
    mkdirSync(dirname(path(file)), { recursive: true });
    writeFileSync(path(file), file === "package.json" ? "{}" : secret + file + "\r\n");
  }
  copyFileSync(new URL("./beta-release-manifest.mjs", import.meta.url), path(script));
  chmodSync(path("scripts/beta-z.mjs"), 0o755);
  git("init", "-q");
  git("add", ".");
  const commit = () => git("-c", "user.name=Fixture", "-c", "user.email=test@example.invalid",
    "commit", "-qm", "Fixture", "--allow-empty");
  commit();
  function run(args = [], status = 0) {
    const child = spawnSync(process.execPath, [script, ...args], {
      cwd, env: { ...env, T3_MCP_TOKEN: secret }, encoding: "utf8", timeout: 10000,
    });
    assert(!(child.stdout + child.stderr).includes(secret), "sensitive output");
    assert.equal(child.status, status);
    if (status) {
      assert.equal(child.stdout, "");
      assert.equal(JSON.parse(child.stderr).status, "FAIL");
    } else assert.equal(child.stderr, "");
    return child.stdout;
  }
  const json = run();
  assert.equal(git("status", "--porcelain"), "");
  run(["--out", "manifest.json"]);
  return { path, run, json, commit, head: git("rev-parse", "HEAD") };
}

test("sorted, byte-stable SHA-256 over exactly the selected files and clean verification", t => {
  const { path, run, json, head } = fixture(t);
  assert.equal(run(), json);
  assert.equal(readFileSync(path("manifest.json"), "utf8"), json);
  const expected = files.map(file => ({
    path: file, sha256: createHash("sha256").update(readFileSync(path(file))).digest("hex"),
    executable: file === "scripts/beta-z.mjs",
  }));
  assert.deepEqual(JSON.parse(json), { head, liveControl: "HOLD", files: expected });
  assert.equal(JSON.parse(run(verify)).status, "PASS");
  writeFileSync(path("scripts/dev.mjs"), "unrelated");
  assert.equal(run(), json);
});

test("modified bytes and a missing optional file both fail verification", t => {
  const { path, run } = fixture(t);
  const target = path("scripts/fleet-init.mjs");
  writeFileSync(target, "changed");
  run(verify, 1);
  rmSync(target);
  run(verify, 1);
  rmSync(path("apps/lab/src/shared.ts"));
  run([], 1);
});

test("new untracked scripts, new documents and executable bit changes fail", t => {
  const { path, run } = fixture(t);
  for (const file of ["scripts/beta-extra.mjs", "docs/BETA-NEW.md"]) {
    writeFileSync(path(file), "", { mode: 0o755 });
    run(verify, 1);
    rmSync(path(file));
  }
  chmodSync(path("scripts/beta-z.mjs"), 0o644);
  run(verify, 1);
});

test("tampered HOLD, malformed input and a new revision with identical files fail", t => {
  const { path, run, json, commit } = fixture(t);
  for (const text of [json.replace("HOLD", "GO"), secret, json + "{}"]) {
    writeFileSync(path("manifest.json"), text);
    run(verify, 1);
  }
  writeFileSync(path("manifest.json"), json);
  commit();
  run(verify, 1);
});

test("exclusive creation refuses existing files, symlinks and ambiguous destinations", t => {
  const { path, run, json } = fixture(t);
  symlinkSync("manifest.json", path(secret));
  for (const file of ["manifest.json", secret, "scripts/beta-new.mjs"]) run(["--out", file], 1);
  run([...verify, "--out", "other.json"], 1);
  run(["--out", "one.json", "--out", "two.json"], 1);
  assert.equal(readFileSync(path("manifest.json"), "utf8"), json);
  assert.throws(() => readFileSync(path("scripts/beta-new.mjs")), { code: "ENOENT" });
});

test("inventory refuses a symlink to private content", t => {
  const { path, run } = fixture(t);
  symlinkSync("../docs/BETA.md", path("scripts/beta-linked.mjs"));
  run([], 1);
  run(verify, 1);
});
