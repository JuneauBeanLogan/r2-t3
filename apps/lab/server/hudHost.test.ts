import { once } from "node:events";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, it, onTestFinished } from "vitest";
import config from "../vite.config.ts";
import { HOST_ROUTE, parseHost } from "../src/hud/host.ts";
import { hostHandler, hostName, hudHostPlugin, readHost } from "./hudHost.ts";

async function serve() {
  const handle = hostHandler();
  const server = createServer((req, res) => handle(req, res));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  onTestFinished(async () => {
    const closed = once(server, "close");
    server.close();
    server.closeAllConnections();
    await closed;
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}${HOST_ROUTE}`;
}

it("answers GET with one complete reading and refuses every other method", async () => {
  const url = await serve();
  const response = await fetch(url);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  const body = await response.json();
  expect(parseHost(body)).toEqual(body);
  expect(Object.keys(body).sort()).toEqual(["cpus", "label", "load", "memory", "sampledAt", "uptimeSeconds"]);
  for (const method of ["POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]) {
    const refused = await fetch(url, { method });
    expect([method, refused.status, refused.headers.get("allow")]).toEqual([method, 405, "GET"]);
  }
});

it("does not answer another site", async () => {
  const url = await serve();
  expect((await fetch(url, { headers: { origin: "https://elsewhere.invalid" } })).status).toBe(403);
  expect((await fetch(url, { headers: { origin: new URL(url).origin } })).status).toBe(200);
});

it.each([["zamboni", "Zamboni"], ["fsd.tail1234.ts.net", "FSD"], ["RUSHBOX", "Rushbox"], ["egghead", "Egghead"],
  ["Air.tail1234.ts.net", "Air"], ["Someones-MacBook-Air", "Serving host"], ["someones-laptop", "Serving host"],
  ["zamboni-of-someone", "Serving host"], ["ip-10-0-0-4.internal", "Serving host"], ["10.0.0.4", "Serving host"],
  ["3f9c2b7a1d04", "Serving host"], ["api-token-box", "Serving host"], ["", "Serving host"]])(
  "shows the host name %s as %s", (name, label) => expect(hostName(name)).toBe(label));

it("answers this machine only", () => {
  const status = (remoteAddress: string | undefined) => {
    let code = 0;
    const response = { setHeader() {}, writeHead(value: number) { code = value; }, end() {} };
    hostHandler()({ method: "GET", headers: {}, socket: { remoteAddress } }, response as unknown as ServerResponse);
    return code;
  };
  for (const address of ["127.0.0.1", "::1", "::ffff:127.0.0.1"]) expect([address, status(address)]).toEqual([address, 200]);
  for (const address of ["192.168.1.20", "100.64.0.2", "::ffff:10.0.0.4", "fe80::1", "", undefined]) {
    expect([address, status(address)]).toEqual([address, 403]);
  }
});

it("reports free memory only where the figure means what is available", () => {
  expect(readHost(new Date(), "darwin").memory.free).toBeNull();
  const linux = readHost(new Date(), "linux");
  expect(linux.memory.free).toBeGreaterThan(0);
  expect(parseHost(linux)).toEqual(linux);
});

it("serves development and preview in every mode, and leaves other paths alone", () => {
  for (const mode of ["development", "studio", "production"]) {
    const plugins = config({ command: "serve", mode }).plugins as { name?: string }[];
    expect(plugins.flat().some((plugin) => plugin?.name === "r2-hud-host")).toBe(true);
  }
  const { configureServer, configurePreviewServer } = hudHostPlugin();
  expect(configureServer).toBe(configurePreviewServer);
  let middleware: ((req: object, res: object, next: () => void) => void) | undefined;
  (configureServer as (server: object) => void)({ middlewares: { use: (fn: typeof middleware) => { middleware = fn; } } });
  let passed = 0;
  for (const url of ["/", "/api/state", HOST_ROUTE + "/more", undefined]) middleware!({ url }, {}, () => passed++);
  expect(passed).toBe(4);
});
