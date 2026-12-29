// node scripts/beta-diagnose.mjs [--json] [--live-probe] [--journal FILE] [--lab-port N] [--bus-port N]
// Only emit fixed labels, booleans, numbers and validated revision/version fields.
import { hold, parseFleet, probeFleet, printTable } from "./beta-live-probe.mjs";
import { isUtf8 } from "node:buffer";
import { spawnSync } from "node:child_process";
import { constants, closeSync, fstatSync, openSync, readFileSync, readSync, realpathSync, statfsSync } from "node:fs";
import { createServer } from "node:net";
import { platform, release } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const root = fileURLToPath(new URL("../", import.meta.url));
const valid = condition => { if (!condition) throw new Error(); };
const version = value => value.match(/^\d+(?:\.\d+){1,3}/)?.[0] ?? null;

function git(...args) {
  const result = spawnSync("git", ["--no-optional-locks", "-c", "core.fsmonitor=false", ...args], {
    cwd: root, encoding: "utf8", timeout: 5000, stdio: ["ignore", "pipe", "pipe"],
    env: { PATH: process.env.PATH, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null", GIT_NO_LAZY_FETCH: "1" },
  });
  return result.status === 0 ? result.stdout.trim() : null;
}

// Reject private configuration names before opening anything. Refuse links,
// devices and pipes, including a journal symlink pointing to a secret file.
function inspect(path, read) {
  const safe = name => !/(?:^|\/)\.env(?:[./]|$)/i.test(name);
  valid(safe(path) && safe(realpathSync(path)));
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    valid(stat.isFile() && stat.nlink === 1);
    return read(fd, stat.size);
  } finally {
    closeSync(fd);
  }
}

function labBuild() {
  const dist = join(root, "apps/lab/dist");
  const text = name => inspect(join(dist, name), fd => readFileSync(fd, "utf8"));
  const html = text("index.html").replace(/<!--[\s\S]*?-->/g, "");
  const entry = html.match(/<script\b[^>]*\ssrc=["']\/(assets\/[\w.-]+\.js)["']/)?.[1];
  valid(entry);
  const js = text(entry);
  valid(js.trim());
  const state = js.includes("/api/state");
  const events = js.includes("/api/events");
  return state && events ? "bus" : state || events ? "incomplete" : "simulator";
}

// Inspect JSONL framing only, never replay events or repair the file. Stop at
// the original EOF even when a live writer continues appending records.
function journal(fd, bytes) {
  const chunk = Buffer.allocUnsafe(64 * 1024);
  let lines = 0, bad = false, interior = false, oversized = false;
  let parts = [], length = 0;
  function append(part) {
    length += part.length;
    if (length > 32 * 1024 * 1024) oversized = true;
    if (!oversized) parts.push(Buffer.from(part));
  }
  function finish() {
    lines++;
    if (oversized) { length = 0; parts = []; return; }
    const row = Buffer.concat(parts);
    parts = [];
    length = 0;
    if (isUtf8(row) && !row.toString().trim()) return;
    if (bad) interior = true;
    try {
      valid(isUtf8(row));
      const record = JSON.parse(row.toString());
      valid(record && typeof record === "object" && !Array.isArray(record));
    } catch {
      bad = true;
    }
  }
  for (let offset = 0; offset < bytes;) {
    const count = readSync(fd, chunk, 0, Math.min(chunk.length, bytes - offset), offset);
    valid(count);
    offset += count;
    const data = chunk.subarray(0, count);
    let start = 0;
    for (let end = data.indexOf(10); end >= 0; end = data.indexOf(10, start)) {
      append(data.subarray(start, end));
      finish();
      start = end + 1;
    }
    if (start < count) append(data.subarray(start));
  }
  if (length) finish();
  const health = oversized ? "oversized" : interior ? "corrupt" : bad ? "torn-tail" : "clean";
  return { bytes, lines, health, tornTail: oversized ? null : bad && !interior };
}

function probe(port) {
  return new Promise(resolve => {
    const server = createServer(socket => socket.destroy());
    server.once("error", error => resolve(error.code === "EADDRINUSE" ? "busy" : "unavailable"));
    server.listen({ host: "127.0.0.1", port, exclusive: true }, () => {
      server.close(error => resolve(error ? "unavailable" : "available"));
    });
  });
}

function port(raw) {
  valid(/^(0|[1-9]\d{0,4})$/.test(raw) && Number(raw) <= 65535);
  return Number(raw);
}

async function diagnose() {
  const { values, tokens } = parseArgs({ args: process.argv.slice(process.argv[2] === "--" ? 3 : 2), tokens: true, options: {
    "live-probe": { type: "boolean" },
    json: { type: "boolean" }, journal: { type: "string" },
    "lab-port": { type: "string", default: "5173" }, "bus-port": { type: "string", default: "8787" },
  } });
  valid(new Set(tokens.map(token => token.name)).size === tokens.length);
  const lab = port(values["lab-port"]);
  const bus = port(values["bus-port"]);
  valid(!lab || lab !== bus);
  const head = git("rev-parse", "--verify", "HEAD^{commit}");
  const changes = git("status", "--porcelain", "--ignore-submodules=all", "--",
    ".", ":(exclude,glob,icase)**/.env", ":(exclude,glob,icase)**/.env.*");
  const report = {
    status: "PASS", liveControl: "HOLD", node: version(process.versions.node),
    os: { platform: platform(), kernel: version(release()) },
    git: { head: /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(head) ? head : null, dirty: changes === null ? null : !!changes },
    lab: "unavailable", freeGiB: null, journal: null,
    ports: { lab: { port: lab, state: await probe(lab) }, bus: { port: bus, state: await probe(bus) } },
  };
  try { report.lab = labBuild(); } catch { /* no paths or parser errors */ }
  try {
    const { bavail, bsize } = statfsSync(root);
    report.freeGiB = Math.floor(bavail * bsize / 2 ** 30 * 100) / 100;
  } catch { /* unknown */ }
  if (values.journal !== undefined) {
    try { report.journal = inspect(values.journal, journal); }
    catch { report.journal = { health: "unavailable" }; }
  }
  if (!report.git.head || report.git.dirty !== false || report.lab !== "bus" ||
      report.freeGiB === null || Object.values(report.ports).some(item => item.state !== "available")) {
    report.status = "WARN";
  }
  if (values["live-probe"]) {
    try {
      hold();
      const { hosts, status } = await probeFleet(parseFleet(process.env.T3_MCP_ENVIRONMENTS));
      report.liveProbe = hosts;
      if (status !== "PASS") report.status = status;
    } catch {
      report.status = "FAIL";
      report.liveProbe = [];
    }
  }
  if (report.journal && report.journal.health !== "clean") report.status = "FAIL";
  return report;
}

function summary(r) {
  console.log(`${r.status} — Beta diagnostics. Live control stays on HOLD.`);
  if (r.error) return console.log(r.error);
  console.log(`Node ${r.node} on ${r.os.platform}, kernel ${r.os.kernel}. Free space ${r.freeGiB ?? "unknown"} GiB.`);
  console.log(`Git ${r.git.head ?? "unknown"}, tree ${r.git.dirty === null ? "unknown" : r.git.dirty ? "dirty" : "clean"}.`);
  console.log(`Lab build is ${r.lab}. Loopback lab port ${r.ports.lab.port} is ${r.ports.lab.state}, bus port ${r.ports.bus.port} is ${r.ports.bus.state}.`);
  if (r.liveProbe?.length) printTable(r.liveProbe);
  else if (r.liveProbe) console.log("Check read-only T3_MCP_ENVIRONMENTS settings.");
  const j = r.journal;
  console.log(!j ? "Journal not checked." : j.bytes === undefined ? "Journal unavailable." :
    `Journal is ${j.health} with ${j.bytes} bytes and ${j.lines} lines.`);
}

const report = await diagnose().catch(() => ({
  status: "FAIL", liveControl: "HOLD", error: "Check options and choose distinct loopback ports.",
}));
if (process.argv.slice(2).includes("--json")) console.log(JSON.stringify(report));
else summary(report);
if (report.status === "FAIL") process.exitCode = 1;
