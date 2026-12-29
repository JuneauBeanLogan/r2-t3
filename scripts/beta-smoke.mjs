import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

// The bus build uses tsc --noEmit. Transform the workspace entry points in
// memory, including constructor parameter properties, without tsx or pnpm.
async function runtime() {
  const hooks = registerHooks({
    resolve(name, context, next) {
      if (["@r2-t3/shared", "@r2-t3/t3-adapter"].includes(name)) {
        name = new URL(`../packages/${name.split("/")[1]}/src/index.ts`, import.meta.url).href;
      }
      return next(name, context);
    },
    load(url, context, next) {
      if (!url.endsWith(".ts")) return next(url, context);
      const source = stripTypeScriptTypes(readFileSync(new URL(url), "utf8"), { mode: "transform" });
      return { format: "module", source, shortCircuit: true };
    },
  });
  try {
    return await import("../packages/studio-bus/src/runtime.ts");
  } finally {
    hooks.deregister();
  }
}

const hosts = ["air", "fsd", "egghead", "rushbox", "slapshot", "zamboni"];
const canary = "synthetic-smoke-credential";
const viewer = "synthetic-smoke-viewer";
const rawId = "private-upstream-thread";
const event = "thread.needs_input";
const receipt = { result: "FAIL", check: "startup", upstreamWrites: 0, rejected: {} };
const offline = new Set(["zamboni"]);
const contacted = new Set();

function fixture(host) {
  return async (req, res) => {
    try {
      let body = "";
      for await (const chunk of req) body += chunk;
      const { id, method, params } = JSON.parse(body);
      let result;
      if (method === "events/list") {
        result = { events: [{ name: event, delivery: ["poll"] }] };
      } else if (method === "events/poll" && params.name === event) {
        result = { events: [], cursor: host, hasMore: false, truncated: false, nextPollMs: 60000 };
      } else if (method === "tools/call" && params.name === "t3_thread_list") {
        const thread = {
          threadId: rawId, title: canary, status: "running", updatedAt: "2026-12-28T10:00:00Z",
        };
        result = { structuredContent: { threads: [thread], total: 1, nextCursor: null } };
      } else throw new Error();
      assert.equal(req.url, "/mcp");
      assert.equal(req.method, "POST");
      assert.equal(req.headers.authorization, "Bearer " + canary + host);
      contacted.add(host);
      if (offline.has(host)) return res.writeHead(503).end(canary);
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", id, result }));
    } catch {
      // Treat every unrecognized request as a potential mutation.
      receipt.upstreamWrites++;
      res.writeHead(403).end();
    }
  };
}

function lab(req, res) {
  const path = req.url === "/" ? "/index.html" : req.url;
  if (/^\/(index\.html|assets\/[\w.-]+\.(js|css))$/.test(path)) {
    try {
      const bytes = readFileSync(new URL("../apps/lab/dist" + path, import.meta.url));
      const type = { html: "text/html", js: "text/javascript", css: "text/css" }[path.split(".").at(-1)];
      return res.writeHead(200, { "content-type": type }).end(bytes);
    } catch { /* missing build */ }
  }
  res.writeHead(404).end();
}

function verify(state, stale) {
  assert.equal(state.mode, "t3-live");
  const statuses = hosts.map(host => host === "zamboni" ? "degraded" : stale && host === "slapshot" ? "stale" : "live");
  assert.deepEqual(state.environments.map(h => [h.environmentId, h.status]), hosts.map((h, i) => [h, statuses[i]]));
  assert.deepEqual(state.agents.map(a => a.environmentId).sort(), hosts.slice(0, 5).sort());
  assert.equal(new Set(state.agents.map(a => a.threadId)).size, 5);
  for (const agent of state.agents) {
    assert.equal(agent.kind, "t3-thread");
    assert.equal(agent.status, "working");
    assert.match(agent.threadId, /^t3-thread_[a-f0-9]{32}$/);
  }
  return Object.fromEntries(hosts.map((host, i) => [host, statuses[i]]));
}

const origin = server => "http://127.0.0.1:" + server.address().port;
const servers = [];
async function listen(handler) {
  const server = createServer(handler);
  servers.push(server);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return origin(server);
}

async function run() {
  const { startStudio } = await runtime();
  const dir = mkdtempSync(join(tmpdir(), "beta-smoke-"));
  let studio, reader;
  try {
    const sources = [];
    for (const environmentId of hosts) {
      const url = await listen(fixture(environmentId)) + "/mcp";
      sources.push({ environmentId, label: environmentId.toUpperCase(), url, token: canary + environmentId });
    }
    const forbidden = [canary, viewer, rawId, ...sources.map(s => new URL(s.url).origin)];
    function scan(text) {
      assert(!/bearer/i.test(text) && !forbidden.some(value => text.includes(value)));
      return text;
    }
    const signal = AbortSignal.timeout(10000);
    const get = (url, init) => fetch(url, { signal, redirect: "error", ...init });
    receipt.check = "lab";
    const site = await listen(lab);
    const page = await get(site);
    assert.equal(page.status, 200);
    const html = scan(await page.text());
    assert.match(html, /id="root"/);
    const entry = html.match(/src="(\/assets\/[\w.-]+\.js)"/)[1];
    const script = await get(site + entry);
    assert.equal(script.status, 200);
    assert((await script.arrayBuffer()).byteLength > 0);

    receipt.check = "fixture";
    studio = await startStudio({
      STUDIO_BUS_PORT: "0", STUDIO_BUS_HOST: "127.0.0.1", STUDIO_BUS_READ_TOKEN: viewer,
      STUDIO_BUS_LOG: join(dir, "bus"), T3_MCP_ENVIRONMENTS: JSON.stringify(sources),
    });
    await Promise.all([...studio.adapters.values()].map(handle => handle.probe()));
    assert.equal(contacted.size, 6);
    const api = (path, init) => get(origin(studio.server) + "/api/" + path, {
      headers: { authorization: "Bearer " + viewer, "content-type": "application/json" }, ...init,
    });
    async function json(path) {
      const response = await api(path);
      assert.equal(response.status, 200);
      return JSON.parse(scan(await response.text()));
    }
    receipt.check = "health";
    const health = await json("health");
    assert.equal(health.ok, true);
    assert.equal(health.mode, "t3-live");
    receipt.mode = health.mode;

    receipt.check = "events";
    const stream = await api("events");
    assert.equal(stream.status, 200);
    assert.match(stream.headers.get("content-type"), /^text\/event-stream/);
    reader = stream.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    async function snapshot() {
      while (!buffer.includes("\n\n")) {
        const { done, value } = await reader.read();
        assert(!done);
        buffer = scan(buffer + value);
      }
      const end = buffer.indexOf("\n\n");
      const frame = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      assert.match(frame, /^event: snapshot$/m);
      return JSON.parse(frame.match(/^data: (.+)$/m)[1]);
    }
    verify(await snapshot(), false);
    offline.add("slapshot");
    assert.equal(await studio.adapters.get("slapshot").probe(), false);
    const updated = await snapshot();
    receipt.hosts = verify(updated, true);
    receipt.sseSnapshots = 2;

    receipt.check = "state";
    const state = await json("state");
    verify(state, true);
    assert.deepEqual(state.agents, updated.agents);
    receipt.threads = state.agents.length;

    receipt.check = "read-only";
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      const response = await api("computer/computer-rig/control", { method, body: '{"action":"pause"}' });
      scan(await response.text());
      assert([403, 404, 405].includes(response.status));
      receipt.rejected[method] = response.status;
    }
    assert.deepEqual(await json("state"), state);
    receipt.check = "teardown";
  } finally {
    const closed = servers.map(server => {
      const done = once(server, "close");
      server.close();
      server.closeAllConnections();
      return done;
    });
    if (studio) {
      closed.push(once(studio.server, "close"));
      studio.close();
    }
    await Promise.all(closed);
    rmSync(dir, { recursive: true, force: true });
    await reader?.cancel().catch(() => {});
  }
  receipt.check = "upstream";
  assert.equal(receipt.upstreamWrites, 0);
}

try {
  await run();
  receipt.result = "PASS";
  receipt.check = "complete";
} catch {
  // Never echo a response body, URL, assertion diff or credential.
  process.exitCode = 1;
}
console.log(JSON.stringify(receipt));
