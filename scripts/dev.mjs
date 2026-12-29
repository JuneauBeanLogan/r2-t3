import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const interactive = process.argv.includes("--t3");
const flow = process.argv.includes("--flow");
const generate = () => randomBytes(32).toString("hex");
const combined = process.env.STUDIO_BUS_TOKEN?.trim();
const requestedRead = process.env.STUDIO_BUS_READ_TOKEN?.trim() || combined;
const write = process.env.STUDIO_BUS_WRITE_TOKEN?.trim() || combined || generate();
const read = requestedRead && requestedRead !== write ? requestedRead : generate();
const labPort = process.env.LAB_PORT || "5173";
const host = process.env.STUDIO_BUS_HOST?.trim() || "127.0.0.1";
const busPort = process.env.STUDIO_BUS_PORT || "8787";
if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
  console.error("The dev proxy requires a loopback STUDIO_BUS_HOST. Use pnpm start for a separate bus.");
  process.exit(1);
}
for (const port of [labPort, busPort]) {
  if (!/^[1-9]\d{0,4}$/.test(port) || Number(port) > 65535) {
    console.error("LAB_PORT and STUDIO_BUS_PORT must be valid, nonzero TCP ports.");
    process.exit(1);
  }
}
const localOrigins = [`http://127.0.0.1:${labPort}`, `http://localhost:${labPort}`];
const children = [];
let stopping = false;

function shutdown(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null) child.kill("SIGTERM");
  }
}

// Launch the actual programs so the bus receives shutdown signals and can
// revoke its temporary OAuth session before the parent exits.
function run(directory, args, env, ipc = false) {
  const child = spawn(process.execPath, args, {
    cwd: new URL(directory, import.meta.url),
    stdio: ipc ? ["inherit", "inherit", "inherit", "ipc"] : "inherit",
    env,
  });
  children.push(child);
  child.on("error", () => {
    console.error(`Could not start ${directory}`);
    shutdown(1);
  });
  child.on("exit", (code, signal) => shutdown(code ?? (signal === "SIGINT" ? 0 : 1)));
  return child;
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

const busEnv = {
  ...process.env,
  STUDIO_BUS_HOST: host === "localhost" ? "127.0.0.1" : host,
  STUDIO_BUS_PORT: busPort,
  STUDIO_BUS_READ_TOKEN: read,
  STUDIO_BUS_WRITE_TOKEN: write,
  STUDIO_BUS_ORIGINS: process.env.STUDIO_BUS_ORIGINS || localOrigins.join(","),
};
const labEnv = { ...busEnv };
for (const key of ["ANTHROPIC_API_KEY", "GEMINI_API_KEY"]) {
  delete busEnv[key];
  if (!flow) delete labEnv[key];
}
// The lab needs a scoped proxy credential only. Never give Vite a T3 token,
// a webhook secret or (for live observation) a write credential.
for (const key of Object.keys(labEnv)) {
  if (key.startsWith("T3_") || key === "STUDIO_BUS_TOKEN") delete labEnv[key];
}
if (interactive || busEnv.T3_MCP_URL?.trim() || busEnv.T3_MCP_ENVIRONMENTS !== undefined || busEnv.T3_MCP_URLS !== undefined) delete labEnv.STUDIO_BUS_WRITE_TOKEN;

const labRequire = createRequire(new URL("../apps/lab/package.json", import.meta.url));
const vite = join(dirname(labRequire.resolve("vite/package.json")), "bin/vite.js");
// Wait for our own child to bind before starting a credentialed proxy. A
// health check could succeed against another process occupying the same port.
const args = ["--import", "tsx", "src/cli.ts"];
if (interactive) args.push("--t3");
const bus = run("../packages/studio-bus/", args, busEnv, true);
bus.once("message", (message) => {
  if (!stopping && message === "listening") run("../apps/lab/", flow ? [vite, "--mode", "t3-flow"] : [vite], labEnv);
});
