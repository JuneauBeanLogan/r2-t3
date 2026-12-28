import { fileURLToPath, URL } from "node:url";
import { defineConfig, type ProxyOptions } from "vite";
import react from "@vitejs/plugin-react";

// Only a local dev/preview server with a configured bus gets a credentialed
// proxy. A standalone static build is a browser-only simulator.
const write = process.env.STUDIO_BUS_WRITE_TOKEN?.trim() || process.env.STUDIO_BUS_TOKEN?.trim();
const read = process.env.STUDIO_BUS_READ_TOKEN?.trim() || write;
const busPort = Number(process.env.STUDIO_BUS_PORT ?? 8787);
const busHost = process.env.STUDIO_BUS_HOST?.trim() === "::1" ? "[::1]" : "127.0.0.1";
const labPort = Number(process.env.LAB_PORT ?? 5173);

function localServer(port: number) {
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

export default defineConfig(({ command }) => ({
  plugins: [react()],
  define: {
    // A developer's shell credentials must not change a static deployment.
    __R2_USE_BUS__: JSON.stringify((command === "serve" && !!read) || process.env.VITE_STUDIO_BUS === "true"),
  },
  resolve: {
    alias: { "@r2-t3/shared": fileURLToPath(new URL("./src/shared.ts", import.meta.url)) },
  },
  server: localServer(labPort),
  preview: localServer(4173),
}));
