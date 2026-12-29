import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const launcher = fileURLToPath(new URL("./beta-fleet-start.mjs", import.meta.url));
const token = "private-canary-fleet";
const entry = { environmentId: "air", label: "Mac", mcpUrl: "https://hidden.invalid/mcp", token };
const config = entries => ({ T3_MCP_ENVIRONMENTS: JSON.stringify(entries) });

function privateOutput(text) {
  assert(!text.includes(token) && !/hidden\.invalid|bearer|\/mcp/i.test(text), "sensitive output");
}

function dry(env, args = [], status = 0) {
  const child = spawnSync(process.execPath, [launcher, "--dry-run", ...args], {
    env, encoding: "utf8", timeout: 5000,
  });
  privateOutput(child.stdout + child.stderr);
  assert.equal(child.status, status);
  if (status) return assert.equal(child.stdout, "");
  return JSON.parse(child.stdout);
}

test("dry-run redacts even identifying labels, accepts tokenless hosts and never binds", async t => {
  const occupied = createServer().listen(0, "127.0.0.1");
  await once(occupied, "listening");
  t.after(() => occupied.close());
  const plan = dry(config([{ ...entry, label: "hidden.invalid" }, { ...entry, environmentId: "two", token: undefined }]),
    ["--bus-port", String(occupied.address().port), "--lab-port", "0"]);
  assert.equal(plan.dryRun, true);
  assert.equal(plan.liveControl, "HOLD");
  assert.equal(plan.readOnly, true);
  assert.deepEqual(plan.hosts, ["host-1", "host-2"]);
  assert.match(plan.phone, /SSH/);
});

test("private JSON or single dotenv assignment, rejecting mixed settings", t => {
  const dir = mkdtempSync(join(tmpdir(), "fleet-env-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, token);
  const args = ["--env-file", path];
  const json = JSON.stringify([entry]);
  for (const value of [json, "T3_MCP_ENVIRONMENTS='" + json + "'"]) {
    writeFileSync(path, value);
    assert.deepEqual(dry({}, args).hosts, ["host-1"]);
  }
  dry(config([entry]), args, 1);
  writeFileSync(path, "T3_MCP_ENVIRONMENTS=" + json + "\nSTUDIO_BUS_WRITE_TOKEN=" + token);
  dry({}, args, 1);
});

test("missing, malformed, ambiguous and duplicate fleet entries fail closed", () => {
  dry({}, [], 1);
  dry({ T3_MCP_ENVIRONMENTS: "[" + token }, [], 1);
  for (const entries of [[], [null], [entry, entry], ...[
    { label: token }, { label: undefined }, { environmentId: undefined }, { mcpUrl: undefined },
    { token: " " }, { token: 7 }, { url: entry.mcpUrl }, { write: true },
    { mcpUrl: "http://hidden.invalid/mcp" }, { mcpUrl: "https://hidden.invalid/other" },
    { mcpUrl: "https://" + token + "@hidden.invalid/mcp" }, { mcpUrl: entry.mcpUrl + "?key=" + token },
  ].map(change => [{ ...entry, ...change }])]) dry(config(entries), [], 1);
});

test("no control, write credential, public binding or invalid port escapes", () => {
  for (const key of ["STUDIO_BUS_TOKEN", "STUDIO_BUS_WRITE_TOKEN", "T3_LIVE_CONTROL", "LIVE_CONTROL", "STUDIO_BUS_HOST"]) {
    dry({ ...config([entry]), [key]: token }, [], 1);
  }
  for (const args of [["--write"], ["--live-control"], ["--bus-port", "65536"], ["--lab-port", "8787"]]) {
    dry(config([entry]), args, 1);
  }
});

for (const signal of ["SIGTERM", "SIGINT"]) {
  test("real monitor reaches t3-live and closes active SSE on " + signal, { timeout: 12000 }, async t => {
    const calls = [];
    const mock = createServer(async (req, res) => {
      let body = "";
      for await (const chunk of req) body += chunk;
      const { id, method, params } = JSON.parse(body);
      const op = method === "tools/call" ? params.name : method;
      calls.push(op);
      if (req.headers.authorization !== "Bearer " + token || req.url !== "/mcp") return res.writeHead(403).end();
      const result = {
        "events/list": { events: [{ name: "thread.needs_input", delivery: ["poll"] }] },
        "events/poll": { events: [], cursor: "1", hasMore: false, truncated: false, nextPollMs: 60000 },
        t3_thread_list: { structuredContent: { threads: [{
          threadId: "private-thread", title: token, updatedAt: "2026-12-28T10:00:00Z", status: "running",
        }], total: 1, nextCursor: null } },
      }[op];
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id, result }));
    }).listen(0, "127.0.0.1");
    await once(mock, "listening");
    const cwd = mkdtempSync(join(tmpdir(), "beta-fleet-"));
    const mcpUrl = "http://127.0.0.1:" + mock.address().port + "/mcp";
    const child = spawn(process.execPath, [launcher, "--bus-port", "0", "--lab-port", "0"], {
      cwd, env: config([{ ...entry, mcpUrl }]),
    });
    const closed = once(child, "close");
    t.after(async () => {
      child.kill("SIGKILL");
      await closed;
      mock.close();
      mock.closeAllConnections();
      rmSync(cwd, { recursive: true, force: true });
    });
    let output = "";
    child.stderr.on("data", chunk => { output += chunk; });
    const ready = new Promise((resolve, reject) => {
      let line = "";
      child.stdout.on("data", chunk => {
        output += chunk;
        line += chunk;
        if (line.includes("\n")) resolve(line);
      });
      child.once("exit", () => reject(new Error("early exit")));
    });
    const plan = JSON.parse(await ready);
    const lab = "http://127.0.0.1:" + plan.labPort;
    const bus = "http://127.0.0.1:" + plan.busPort;
    const health = "/api/health";
    const request = (url, init) => fetch(url, { signal: AbortSignal.timeout(3000), ...init });
    assert.match(await (await request(lab)).text(), /id="root"/);
    for (let i = 0; i < 100; i++) {
      if ((await (await request(bus + health)).json()).mode === "t3-live") break;
      await delay(20);
    }
    assert.equal((await (await request(lab + health)).json()).mode, "t3-live");
    const state = await (await request(lab + "/api/state")).text();
    privateOutput(state);
    assert.equal(JSON.parse(state).environments[0].status, "live");
    assert.equal((await request(bus + "/api/state")).status, 401);
    assert.equal((await request(lab + "/api/state", { headers: { origin: "https://hidden.invalid" } })).status, 403);
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      assert.equal((await request(lab + "/api/computer/computer-rig/control", { method })).status, 405);
    }
    const stream = await request(lab + "/api/events?view=snapshot");
    const frame = new TextDecoder().decode((await stream.body.getReader().read()).value);
    privateOutput(frame);
    assert.match(frame, /event: snapshot/);
    child.kill(signal);
    assert.deepEqual(await closed, [0, null]);
    privateOutput(output);
    assert.deepEqual(calls, ["events/list", "events/poll", "t3_thread_list"]);
    for (const url of [lab, bus]) await assert.rejects(request(url + health), TypeError);
  });
}
