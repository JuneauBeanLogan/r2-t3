import assert from "node:assert/strict";
import { lstatSync, readFileSync } from "node:fs";
import test from "node:test";

test("each Beta alias runs its intended workspace CLI", () => {
  const { scripts } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const targets = {
    init: "fleet-init", preflight: "beta-preflight", smoke: "beta-smoke", start: "beta-fleet-start",
    check: "beta-release-check", diagnose: "beta-diagnose", manifest: "beta-release-manifest", gate: "beta-gate",
  };
  const aliases = Object.keys(scripts).filter(key => key.startsWith("beta:"));
  assert.deepEqual(aliases.sort(), Object.keys(targets).map(key => "beta:" + key).sort());
  for (const [key, target] of Object.entries(targets)) {
    const path = "scripts/" + target + ".mjs";
    assert.equal(scripts["beta:" + key], "node " + path);
    assert(lstatSync(new URL("../" + path, import.meta.url)).isFile(), path);
  }
});
