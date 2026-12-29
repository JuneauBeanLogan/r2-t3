import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { validateMcpUrl } from "@r2-t3/t3-adapter";
import { authorize, warnRevocationFailed, type ReadSession } from "./oauth.ts";
import { startStudio } from "./runtime.ts";

function localEndpoint(): string {
  const result = execFileSync("t3", ["mcp", "url", "--json"], {
    encoding: "utf8", timeout: 10_000, stdio: ["ignore", "pipe", "pipe"],
  });
  return validateMcpUrl(JSON.parse(result).url).href;
}

async function main() {
  const env = { ...process.env };
  const stop = new AbortController();
  const shutdown = () => stop.abort();
  // A terminal signal and a parent's forwarded signal can both arrive.
  // Leave the handlers in place until any temporary session is revoked.
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
  process.on("disconnect", shutdown);
  let session: ReadSession | undefined;
  let signingIn = process.argv.includes("--t3") && env.T3_MCP_ENVIRONMENTS === undefined && env.T3_MCP_URLS === undefined;
  try {
    if (signingIn) {
      if (!env.T3_MCP_URL?.trim() && env.T3_MCP_TOKEN?.trim()) {
        console.error("Set T3_MCP_URL for the supplied token or unset T3_MCP_TOKEN to sign in.");
        process.exitCode = 1;
        return;
      }
      const endpoint = validateMcpUrl(env.T3_MCP_URL?.trim() || localEndpoint());
      env.T3_MCP_URL = endpoint.href;
      if (!env.T3_MCP_TOKEN?.trim()) {
        const signal = AbortSignal.any([stop.signal, AbortSignal.timeout(5 * 60_000)]);
        session = await authorize(endpoint.href, (url) => {
          console.log(`Open ${url} on this machine and choose Read only in T3 Code (${endpoint.host}).`);
        }, signal);
        env.T3_MCP_TOKEN = session.token;
      }
      signingIn = false;
    }
    if (stop.signal.aborted) return;
    const { server, bus, close } = await startStudio(env);
    const closed = once(server, "close");
    if (stop.signal.aborted) {
      close();
    } else {
      stop.signal.addEventListener("abort", close, { once: true });
      const address = server.address();
      if (address && typeof address !== "string") {
        console.log(`Studio Bus listening on ${address.address}:${address.port} (${bus.store.mode})`);
      }
      process.send?.("listening");
    }
    await closed;
  } catch {
    if (stop.signal.aborted) return;
    // Do not print MCP URLs, journal contents or upstream error bodies.
    console.error(signingIn
      ? "Could not connect. Start T3 Code, verify the MCP URL and choose Read only when signing in."
      : "Could not start Studio Bus. Check the port, configuration and journal integrity.");
    process.exitCode = 1;
  } finally {
    if (session) await session.revoke().catch(warnRevocationFailed);
    process.off("disconnect", shutdown);
    if (process.connected) process.disconnect();
  }
}

void main();
