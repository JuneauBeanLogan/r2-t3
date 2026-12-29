// From a reviewed checkout, save a trusted copy with --out FILE. Verify that
// copy with --verify FILE. No manifest-supplied path is ever opened.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const root = realpathSync(fileURLToPath(new URL("../", import.meta.url)));
const contracts = ["package.json", "packages/shared/src/types.ts", "apps/lab/src/shared.ts"];
const patterns = {
  scripts: /^(?:beta-.*|fleet-init(?:\.test)?)\.mjs$/s,
  docs: /^BETA-.*\.md$/s,
};

function check(value) {
  if (!value) throw new Error();
}

function head() {
  const git = spawnSync("git", ["--no-optional-locks", "rev-parse", "--verify", "HEAD^{commit}"], {
    cwd: root, encoding: "utf8", timeout: 5000, stdio: ["ignore", "pipe", "pipe"],
    env: { PATH: process.env.PATH, GIT_NO_LAZY_FETCH: "1", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null" },
  });
  check(git.status === 0 && /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(git.stdout.trim()));
  return git.stdout.trim();
}

function inventory() {
  const paths = [...contracts];
  for (const [directory, pattern] of Object.entries(patterns)) {
    const folder = join(root, directory);
    check(lstatSync(folder).isDirectory());
    for (const name of readdirSync(folder)) {
      if (!pattern.test(name)) continue;
      check(/^[a-zA-Z0-9._-]+$/.test(name));
      paths.push(directory + "/" + name);
    }
  }
  return paths.sort();
}

function regularFile(file, inspect) {
  check(lstatSync(file).isFile());
  const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    check(stat.isFile());
    return inspect(readFileSync(fd), stat);
  } finally {
    closeSync(fd);
  }
}

function manifest() {
  const revision = head();
  const files = inventory().map(path => {
    const file = join(root, path);
    check(realpathSync(file) === file);
    return regularFile(file, (bytes, stat) => ({
      path, sha256: createHash("sha256").update(bytes).digest("hex"), executable: Boolean(stat.mode & 0o111),
    }));
  });
  check(head() === revision);
  return { head: revision, liveControl: "HOLD", files };
}

function run() {
  const { values, tokens } = parseArgs({ tokens: true, options: {
    out: { type: "string" }, verify: { type: "string" },
  } });
  check(tokens.length <= 1);
  const data = manifest();
  const json = JSON.stringify(data, null, 2) + "\n";
  if (values.verify !== undefined) {
    // Compare canonical bytes, including ordering and all metadata. This also
    // rejects duplicate JSON keys and appended data without parsing input.
    check(regularFile(values.verify, bytes => bytes.equals(Buffer.from(json))));
    console.log(JSON.stringify({ status: "PASS", head: data.head, liveControl: data.liveControl, count: data.files.length }));
  } else if (values.out !== undefined) {
    // Don't let creating the output change the inventory it describes.
    const folder = relative(root, realpathSync(dirname(values.out)));
    const pattern = Object.hasOwn(patterns, folder) && patterns[folder];
    check(!pattern || !pattern.test(basename(values.out)));
    writeFileSync(values.out, json, { flag: "wx", mode: 0o600 });
  } else {
    process.stdout.write(json);
  }
}

try {
  run();
} catch {
  // Suppress paths, supplied arguments, input bytes and subprocess diagnostics.
  console.error(JSON.stringify({ status: "FAIL", liveControl: "HOLD", error: "Check revision, file inventory, hashes and options." }));
  process.exitCode = 1;
}
