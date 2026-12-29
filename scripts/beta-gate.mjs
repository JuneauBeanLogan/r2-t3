import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { verifyHead, verifyTests } from "./beta-evidence.mjs";

const root = realpathSync(fileURLToPath(new URL("../", import.meta.url)));
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" });
const expected = process.argv[2];
function checkTree() {
  return verifyHead(expected, git("rev-parse", "HEAD").trim(), git("status", "--porcelain=v1", "--untracked-files=all"));
}
checkTree();
const files = git("ls-files", "-z", "--", "apps", "packages").split("\0").filter(Boolean);
const required = [
  "apps/lab/src/talk/routing.test.ts", "apps/lab/src/talk/capabilities.test.ts",
  "apps/lab/src/talk/rehearse.test.ts", "packages/studio-bus/test/board-contract.test.ts",
  "packages/t3-adapter/test/mcp.test.ts",
];
const tested = new Set();
const counts = {};
for (const manifest of files.filter((path) => /^(?:apps|packages)\/[^/]+\/package\.json$/.test(path))) {
  const pkg = JSON.parse(readFileSync(resolve(root, manifest), "utf8"));
  const dir = manifest.slice(0, -"/package.json".length);
  const tests = files.filter((path) => path.startsWith(dir + "/") && /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(path));
  if (!pkg.scripts?.test && tests.length === 0) continue;
  if (pkg.scripts?.test !== "vitest run" || !tests.length) throw new Error("Review test coverage for " + dir);
  checkTree();
  const child = spawnSync("pnpm", ["exec", "vitest", "run", "--reporter=json"], {
    cwd: resolve(root, dir), encoding: "utf8", maxBuffer: 32 * 1024 * 1024,
    stdio: ["ignore", "pipe", "inherit"],
  });
  if (child.error) throw child.error;
  counts[dir] = verifyTests(tests.map((file) => resolve(root, file)), child.status, child.stdout);
  for (const path of tests) tested.add(path);
  checkTree();
}
for (const file of required) if (!tested.has(file)) throw new Error("Required beta test is missing: " + file);
console.log(JSON.stringify({ source: "vitest", sha: checkTree(), files: tested.size, counts }));
