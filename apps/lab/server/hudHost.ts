import type { IncomingMessage, ServerResponse } from "node:http";
import os from "node:os";
import type { Plugin, ViteDevServer } from "vite";
import { HOST_ROUTE, type HostReading } from "../src/hud/host.ts";
// A relative path: the Vite config is loaded before its own aliases apply.
import { publicHostLabel } from "../src/shared.ts";

const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

/** Only a name the fleet already publishes. Any other hostname can carry its owner's name. */
export function hostName(name: string): string {
  // The first label only. A full name can carry a tailnet or company domain.
  const label = name.split(".")[0]!.trim();
  const known = publicHostLabel(label, 0);
  return known.toLowerCase() === label.toLowerCase() ? known : "Serving host";
}

export function readHost(now = new Date(), platform: NodeJS.Platform = process.platform): HostReading {
  const [one = 0, five = 0, fifteen = 0] = os.loadavg();
  return {
    label: hostName(os.hostname()),
    cpus: os.cpus().length || os.availableParallelism(),
    // Node reports zeros on Windows, which would read as an idle machine.
    load: platform === "win32" ? null : [one, five, fifteen],
    // Linux reports the available figure here. macOS leaves reclaimable cache out of it.
    memory: { total: os.totalmem(), free: platform === "darwin" ? null : os.freemem() },
    uptimeSeconds: Math.floor(os.uptime()),
    sampledAt: now.toISOString(),
  };
}

/** Read-only by construction: it takes no input and touches nothing but the operating system's counters. */
export function hostHandler(read = readHost) {
  return (req: Pick<IncomingMessage, "method" | "headers"> & { socket: { remoteAddress?: string } }, res: ServerResponse) => {
    const reply = (status: number, body: object) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    // A server started on the network must not hand these figures to it.
    if (!LOOPBACK.has(req.socket.remoteAddress ?? "")) return reply(403, { error: "denied" });
    if (req.method !== "GET") {
      res.setHeader("Allow", "GET");
      return reply(405, { error: "read only" });
    }
    // Vite has already checked the Host header. Another site must not probe this machine either.
    const { origin, host } = req.headers;
    const site = req.headers["sec-fetch-site"];
    if ((site && site !== "same-origin" && site !== "none") ||
        (origin && origin !== "http://" + host && origin !== "https://" + host)) return reply(403, { error: "denied" });
    reply(200, read());
  };
}

export function hudHostPlugin(): Plugin {
  const handle = hostHandler();
  // Mounted ahead of the Studio Bus proxy, which owns the rest of /api/.
  const mount = ({ middlewares }: Pick<ViteDevServer, "middlewares">) => {
    middlewares.use((req, res, next) => req.url?.split("?")[0] === HOST_ROUTE ? handle(req, res) : next());
  };
  return { name: "r2-hud-host", configureServer: mount, configurePreviewServer: mount };
}
