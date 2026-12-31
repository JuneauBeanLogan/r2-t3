import { fileURLToPath, URL } from "node:url";
import { defineConfig, type ProxyOptions } from "vite";
import react from "@vitejs/plugin-react";
import { directorPlugin } from "./server/director.ts";
import { hudHostPlugin } from "./server/hudHost.ts";
import { phoneAccess } from "./server/phone.ts";
import { workspacePlugin } from "./server/workspace.ts";

const busPort = Number(process.env.STUDIO_BUS_PORT ?? 8787);
const busHost = process.env.STUDIO_BUS_HOST?.trim() === "::1" ? "[::1]" : "127.0.0.1";
const labPort = Number(process.env.LAB_PORT ?? 5173);

function busCredentials() {
  const write = process.env.STUDIO_BUS_WRITE_TOKEN?.trim() || process.env.STUDIO_BUS_TOKEN?.trim();
  const read = process.env.STUDIO_BUS_READ_TOKEN?.trim() || write;
  return read ? { read, write } : undefined;
}

function localServer(port: number, credentials: ReturnType<typeof busCredentials>) {
  const { read, write } = credentials ?? {};
  const api: ProxyOptions = {
    target: `http://${busHost}:${busPort}`,
    bypass(req) {
      // Check before adding a bearer token. CORS alone cannot prevent a form POST.
      const { origin, host } = req.headers;
      if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return false;
      if (origin && origin !== `http://${host}`) return false;
      if (req.headers["sec-fetch-site"] === "cross-site") return false;
      if (req.method === "GET") return;
      if (req.method !== "POST" || !write || !origin ||
          req.headers["content-type"]?.split(";")[0] !== "application/json") return false;
    },
    configure(proxy) {
      proxy.on("proxyReq", (outgoing, req) => {
        const token = req.method === "GET" ? read : write;
        if (token) outgoing.setHeader("authorization", `Bearer ${token}`);
      });
      // A bus restart can abort an SSE response before it ends. Close both
      // halves so EventSource can reconnect and abandoned tabs release streams.
      proxy.on("proxyRes", (upstream, _req, client) => {
        if (!upstream.headers["content-type"]?.startsWith("text/event-stream")) return;
        upstream.once("close", () => {
          if (!upstream.complete && !client.writableEnded) client.end();
        });
        client.once("close", () => upstream.destroy());
      });
    },
  };
  return {
    host: "127.0.0.1",
    port,
    strictPort: true,
    cors: false as const,
    fs: { deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/.r2-t3/**", "**/*.jsonl", "**/*.jsonl.*"] },
    proxy: read ? { "/api/": api } : undefined,
  };
}

export default defineConfig(({ command, mode, isPreview }) => {
  // A workshop demo stays local even in a shell set up for a private T3 monitor.
  const socket = mode === "studio-ai" && process.env.R2_STUDIO_SOCKET;
  const phone = mode === "studio-phone" ? phoneAccess(process.env.R2_PHONE_HOST, process.env.R2_PHONE_OWNER) : undefined;
  if (phone && command === "serve" && !isPreview) throw new Error("Use pnpm studio:phone for the private static studio.");
  const studio = mode === "studio" || mode === "flow" || mode === "studio-ai" || !!phone;
  const localDirector = command === "serve" && !isPreview && (mode === "flow" || mode === "t3-flow");
  const director = directorPlugin(labPort, phone ?? localDirector);
  const credentials = studio ? undefined : busCredentials();
  const useBus = !studio && ((command === "serve" && !!credentials) || process.env.VITE_STUDIO_BUS === "true");
  return {
    appType: phone ? "mpa" : "spa",
    // The phone gate comes with the director, so it runs before the host reading.
    plugins: [react(), director.plugin, socket && isPreview
      ? workspacePlugin(labPort, socket, process.env.CODEX_PREVIEW_HOST) : undefined, hudHostPlugin()],
    // Prebundle the worker-only codec during development. Discovering it
    // midway through the first screening would force a page reload.
    optimizeDeps: { include: ["mediabunny"] },
    envPrefix: studio || mode === "t3-flow" ? [] : undefined,
    define: {
      __R2_USE_BUS__: JSON.stringify(useBus),
      __R2_FLOW__: JSON.stringify(socket ? { writer: "qwen", render: false } : director.capabilities),
    },
    resolve: {
      alias: { "@r2-t3/shared": fileURLToPath(new URL("./src/shared.ts", import.meta.url)) },
    },
    server: localServer(labPort, credentials),
    preview: phone ? {
      host: "127.0.0.1", port: labPort, strictPort: true, allowedHosts: [phone.host], cors: false,
      headers: { "Cache-Control": "no-store" },
    } : localServer(4173, credentials),
  };
});
