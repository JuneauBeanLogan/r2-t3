import type { IncomingMessage } from "node:http";
import type { Connect } from "vite";

export function phoneAccess(host?: string, owner?: string) {
  if (!host || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.){2}ts\.net$/.test(host)) {
    throw new Error("Supply --host machine.tailnet.ts.net using your exact Tailscale Serve hostname.");
  }
  if (!owner || /[^\x21-\x7e]|,/.test(owner)) throw new Error("Supply --owner with your exact Tailscale login.");
  return { host, owner };
}

export type Phone = ReturnType<typeof phoneAccess>;

// Serve strips incoming identity headers and adds the device owner's login.
// This assumes a trusted single-user host. Other local processes can forge it.
export function isOwner(req: IncomingMessage, phone: Phone) {
  const { host, origin } = req.headers;
  const site = req.headers["sec-fetch-site"];
  return req.socket.remoteAddress === "127.0.0.1" && host === phone.host &&
    req.headers["tailscale-user-login"] === phone.owner && req.headers["tailscale-funnel-request"] === undefined &&
    (origin === undefined || origin === "https://" + host) &&
    (site === undefined || site === "same-origin" || site === "none");
}

/** Runs before static assets as well as the provider routes. */
export function phoneGate(phone: Phone): Connect.NextHandleFunction {
  return (req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; " +
      "object-src 'none'; form-action 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:");
    if (!isOwner(req, phone)) {
      res.writeHead(403);
      return res.end("Private studio. Check your Tailscale Serve address and login.");
    }
    next();
  };
}
