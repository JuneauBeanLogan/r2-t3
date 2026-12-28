import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";

const children = [];
const token = process.env.STUDIO_BUS_TOKEN?.trim() || randomBytes(18).toString("hex");
const readToken = process.env.STUDIO_BUS_READ_TOKEN?.trim() || token;
const writeToken = process.env.STUDIO_BUS_WRITE_TOKEN?.trim() || token;

function run(name, command, args, extraEnv = {}) {
  const child = spawn(command, args, {
    stdio: "inherit",
    env: {
      ...process.env,
      STUDIO_BUS_TOKEN: token,
      STUDIO_BUS_READ_TOKEN: readToken,
      STUDIO_BUS_WRITE_TOKEN: writeToken,
      ...extraEnv,
    },
    shell: process.platform === "win32",
  });
  child.on("exit", (code, signal) => {
    if (signal) return;
    if (code && code !== 0) {
      console.error(`[${name}] exited with code ${code}`);
      shutdown(code);
    }
  });
  children.push(child);
}

function shutdown(code = 0) {
  for (const child of children) {
    if (!child.killed) child.kill("SIGTERM");
  }
  process.exit(code);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

run("studio-bus", "pnpm", ["--filter", "@r2-t3/studio-bus", "dev"]);
run("lab", "pnpm", ["--filter", "@r2-t3/lab", "dev"]);
