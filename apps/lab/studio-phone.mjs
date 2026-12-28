// A disposable static studio for a user's existing Tailscale Serve proxy.
// Never start a tunnel or a Vite development server here.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { build, preview } from "vite";

const { values } = parseArgs({ options: {
  host: { type: "string" },
  owner: { type: "string" },
  port: { type: "string", default: "5173" },
} });
const port = Number(values.port);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid port");
process.env.LAB_PORT = String(port);
process.env.R2_PHONE_HOST = values.host ?? "";
process.env.R2_PHONE_OWNER = values.owner ?? "";

const root = fileURLToPath(new URL(".", import.meta.url));
const runtime = mkdtempSync(join(tmpdir(), "r2-phone-"));
process.once("exit", () => rmSync(runtime, { recursive: true, force: true }));
let server;
function stop() {
  if (!server) process.exit(1);
  void server.close();
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
const config = { root, mode: "studio-phone", envFile: false, build: { outDir: join(runtime, "public"), emptyOutDir: true } };
await build(config);
server = await preview(config);
console.log(`Studio ready on 127.0.0.1:${port}. Use only your private Tailscale Serve proxy.`);
console.log(`On your phone, open https://${values.host}/#flow`);
