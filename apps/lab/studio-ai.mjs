// Optional, key-free studio for a user-supplied Qwen GGUF and llama.cpp.
// The runner has a private Unix socket, no TCP listener and no API keys.
import { spawn } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { request } from "node:http";
import { availableParallelism, tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { build, preview } from "vite";

const { values } = parseArgs({ options: {
  model: { type: "string" },
  runner: { type: "string", default: "llama-server" },
  port: { type: "string", default: process.env.LAB_PORT || "5173" },
} });
if (!values.model || !values.model.endsWith(".gguf")) {
  throw new Error("Supply a local Qwen model with --model /path/to/model.gguf");
}
const port = Number(values.port);
if (!Number.isInteger(port) || port <= 0 || port > 65535) throw new Error("Invalid port");
const root = fileURLToPath(new URL(".", import.meta.url));
const weights = realpathSync(values.model);
const hosted = process.env.CODEX_PREVIEW_HOST;
if (hosted && !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(hosted)) throw new Error("Invalid preview hostname");
// Each launch has its own build. A second launch on an occupied port must
// never replace the browser assets of a running studio.
const runtime = mkdtempSync(join(tmpdir(), "r2-ai-"));
const socketPath = join(runtime, "model.sock");
if (Buffer.byteLength(socketPath) > 103) {
  rmSync(runtime, { recursive: true, force: true });
  throw new Error("The Unix socket path is too long. Use a shorter TMPDIR.");
}
const threads = String(Math.min(4, availableParallelism()));
const model = spawn(values.runner, [
  "--model", weights, "--alias", "r2-writer", "--host", socketPath,
  "--parallel", "1", "--ctx-size", "4096", "--threads", threads, "--threads-batch", threads,
  "--reasoning", "off", "--cache-ram", "0", "--no-cache-prompt", "--no-webui", "--no-slots", "--log-disable",
], { stdio: "ignore", env: { PATH: process.env.PATH, HOME: runtime } });

let server;
let stopping;
const closed = new Promise(resolve => model.once("close", resolve));
const isRunning = () => model.pid && model.exitCode === null && model.signalCode === null;
function shutdown(code) {
  if (stopping) return stopping;
  process.exitCode = code;
  if (isRunning()) model.kill("SIGTERM");
  const deadline = setTimeout(() => {
    if (isRunning()) model.kill("SIGKILL");
  }, 3000);
  stopping = Promise.all([closed, server?.close()]).finally(() => clearTimeout(deadline));
  return stopping;
}
model.on("error", () => {
  console.error("Cannot start llama-server. Check the --runner path.");
  void shutdown(1);
});
model.on("close", () => {
  if (!stopping) console.error("The model exited. Check the GGUF file and llama.cpp version.");
  void shutdown(1);
});
process.once("exit", () => {
  if (isRunning()) model.kill("SIGKILL");
  rmSync(runtime, { recursive: true, force: true });
});
process.on("SIGINT", () => void shutdown(0));
process.on("SIGTERM", () => void shutdown(0));

function ready() {
  return new Promise((resolve) => {
    const req = request({ socketPath, path: "/health", timeout: 1500 }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on("timeout", () => req.destroy());
    req.on("error", () => resolve(false));
    req.end();
  });
}

process.env.R2_STUDIO_SOCKET = socketPath;
process.env.LAB_PORT = String(port);
const config = { root, mode: "studio-ai", build: { outDir: join(runtime, "public"), emptyOutDir: true } };
try {
  await build(config);
  const deadline = Date.now() + 90_000;
  while (!stopping && !await ready()) {
    if (Date.now() > deadline) throw new Error("Model startup timed out");
    await delay(250);
  }
  if (!stopping) {
    server = await preview({
      ...config,
      preview: {
        host: hosted ? "0.0.0.0" : "127.0.0.1",
        allowedHosts: hosted ? [hosted] : [],
        strictPort: true, port,
      },
    });
    if (stopping) await server.close();
    else server.printUrls();
  }
} catch (error) {
  await shutdown(1);
  throw error;
}
