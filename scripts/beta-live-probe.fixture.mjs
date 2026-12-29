import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";

// Exercise both the CLI and the wire contract. Keep assertion failures free
// of raw request or response text, even when the canary check fails.
export async function probeFixture(t, cwd, name) {
  const token = "SUPER_SECRET_PROBE_TOKEN_999";
  const calls = [];
  const entries = [];
  for (const code of [200, 401, 403, 302, 503, 0]) {
    const server = createServer(async (req, res) => {
      let body = "";
      for await (const part of req) body += part;
      calls.push({ code, valid: req.method === "POST" && req.url === "/mcp" &&
        JSON.parse(body).method === "events/list" && req.headers.authorization === "Bearer " + token });
      res.writeHead(code, { "set-cookie": "private=" + token, location: "/redirect" });
      res.end("Bearer " + token);
    }).listen(0, "127.0.0.1");
    await once(server, "listening");
    entries.push({ environmentId: "private-" + code, label: "private-label", token,
      mcpUrl: "http://127.0.0.1:" + server.address().port + "/mcp" });
    if (!code) await new Promise(resolve => server.close(resolve));
    else t.after(() => { server.close(); server.closeAllConnections(); });
  }
  async function run({ targets = entries, live = true, json = true, exit = 0 } = {}) {
    calls.length = 0;
    const args = ["scripts/" + name + ".mjs", "--"];
    if (live) args.push("--live-probe");
    if (json) args.push("--json");
    if (name === "beta-diagnose") args.push("--lab-port", "0", "--bus-port", "0");
    else args.push("--min-free-gib", "0.001");
    const child = spawn(process.execPath, args, {
      cwd, env: { PATH: process.env.PATH, T3_MCP_ENVIRONMENTS: JSON.stringify(targets) }, timeout: 8000,
    });
    let stdout = "", stderr = "";
    child.stdout.on("data", part => { stdout += part; });
    child.stderr.on("data", part => { stderr += part; });
    const [result] = await once(child, "close");
    assert(!/SUPER_SECRET_PROBE_TOKEN_999|bearer|cookie|authorization|private-|127\.0\.0\.1:\d+/i.test(stdout + stderr));
    assert.equal(result, exit);
    assert(calls.every(call => call.valid));
    return json ? JSON.parse(stdout) : stdout;
  }
  return { entries, calls, run };
}
