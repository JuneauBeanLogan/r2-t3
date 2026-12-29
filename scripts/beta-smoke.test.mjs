import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";

const script = fileURLToPath(new URL("./beta-smoke.mjs", import.meta.url));

// Inject faults only in the test process, without a bypass in the gate.
function smoke(fault = "") {
  const preload = `
    const request = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      const path = new URL(url).pathname;
      ${fault}
      return request(url, init);
    };
  `;
  const child = spawnSync(process.execPath, [
    "--import", "data:text/javascript;base64," + Buffer.from(preload).toString("base64"), script,
  ], { encoding: "utf8", timeout: 15000, env: {} });
  assert(!child.error && !child.signal);
  assert(!/synthetic-smoke|bearer|private-upstream-thread|127\.0\.0\.1/i.test(child.stdout + child.stderr));
  const receipt = JSON.parse(child.stdout);
  assert.equal(child.status, fault ? 1 : 0);
  assert.equal(receipt.result, fault ? "FAIL" : "PASS");
  return receipt;
}

test("six isolated environments, a live SSE transition and four denied writes", () => {
  const result = smoke();
  assert.deepEqual(result.hosts, {
    air: "live", fsd: "live", egghead: "live", rushbox: "live", slapshot: "stale", zamboni: "degraded",
  });
  assert.equal(result.threads, 5);
  assert.equal(result.sseSnapshots, 2);
  assert.equal(result.upstreamWrites, 0);
  assert.deepEqual(result.rejected, { POST: 403, PUT: 403, PATCH: 403, DELETE: 403 });
});

test("rejects a canary in otherwise valid HTML", () => {
  const result = smoke(`
    if (path === "/") {
      const page = await request(url, init);
      return new Response(await page.text() + "<!-- synthetic-smoke-credential -->");
    }
  `);
  assert.equal(result.check, "lab");
});

test("rejects raw upstream URLs in otherwise valid state", () => {
  const result = smoke(`
    if (path === "/mcp") globalThis.upstream = String(url);
    if (path === "/api/state") {
      const state = await (await request(url, init)).json();
      return Response.json({ ...state, debug: globalThis.upstream });
    }
  `);
  assert.equal(result.check, "state");
});

test("rejects a bearer marker split over SSE chunks", () => {
  const result = smoke(`
    if (path === "/api/events") {
      const response = await request(url, init);
      const encoder = new TextEncoder();
      const stream = response.body.pipeThrough(new TransformStream({
        start(controller) {
          controller.enqueue(encoder.encode(": Bea"));
          controller.enqueue(encoder.encode("rer hidden\\n"));
        },
      }));
      return new Response(stream, { headers: response.headers });
    }
  `);
  assert.equal(result.check, "events");
});

test("rejects even one accepted control method", () => {
  const result = smoke(`
    if (init.method === "PATCH") return new Response(null, { status: 204 });
  `);
  assert.equal(result.check, "read-only");
});

test("counts an unrecognized MCP tool even when the client ignores its rejection", () => {
  const result = smoke(`
    if (path === "/mcp" && !globalThis.injected) {
      globalThis.injected = true;
      await request(url, { ...init, body: JSON.stringify({ method: "tools/call", params: { name: "fixture_write" } }) });
    }
  `);
  assert.equal(result.check, "upstream");
  assert.equal(result.upstreamWrites, 1);
});
