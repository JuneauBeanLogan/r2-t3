// Node 24. Build the monitor once with VITE_STUDIO_BUS=true pnpm --filter @r2-t3/lab run bundle.
// node scripts/beta-fleet-start.mjs [--env-file fleet.json] [--dry-run] [--bus-port 8787] [--lab-port 5173]
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { readFileSync, readdirSync } from "node:fs";
import { createServer, get } from "node:http";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import { parseArgs } from "node:util";

const host = "127.0.0.1";
const dist = new URL("../apps/lab/dist/", import.meta.url);
const check = condition => { if (!condition) throw new Error(); };

// M4's build is noEmit. Resolve only the two workspace packages in the
// runtime graph and let Node transform TypeScript parameter properties.
async function loadWorkspace() {
  const hooks = registerHooks({
    resolve(name, context, next) {
      if (["@r2-t3/shared", "@r2-t3/t3-adapter"].includes(name)) {
        name = new URL(`../packages/${name.split("/")[1]}/src/index.ts`, import.meta.url).href;
      }
      return next(name, context);
    },
    load(url, context, next) {
      if (!url.endsWith(".ts")) return next(url, context);
      const source = stripTypeScriptTypes(readFileSync(new URL(url), "utf8"), { mode: "transform" });
      return { format: "module", source, shortCircuit: true };
    },
  });
  try {
    const { parseEnvironments } = await import("@r2-t3/t3-adapter");
    const { startStudio } = await import("../packages/studio-bus/src/runtime.ts");
    return { parseEnvironments, startStudio };
  } finally {
    hooks.deregister();
  }
}

function port(value) {
  check(/^(0|[1-9]\d{0,4})$/.test(value) && Number(value) <= 65535);
  return Number(value);
}

function configuration(parseEnvironments) {
  const { values, tokens } = parseArgs({ tokens: true, options: {
    "dry-run": { type: "boolean" }, "env-file": { type: "string" },
    "bus-port": { type: "string" }, "lab-port": { type: "string" },
  } });
  check(new Set(tokens.map(t => t.name)).size === tokens.length);
  const env = process.env;
  const unsafe = /^(?:T3_|STUDIO_BUS_|R2_|BETA_|LIVE_|ALLOW_|ENABLE_).*(?:WRIT|CONTROL|MUTAT|DISPATCH)/i;
  const conflicting = ["STUDIO_BUS_TOKEN", "T3_MCP_URLS", "T3_MCP_URL", "T3_MCP_TOKEN",
    "T3_ENVIRONMENT_ID", "T3_WEBHOOK_SECRET", "T3_SHOW_TITLES"];
  check(!Object.keys(env).some(key => env[key] && (unsafe.test(key) || conflicting.includes(key))));
  check(!env.STUDIO_BUS_HOST || env.STUDIO_BUS_HOST === host);
  let raw = env.T3_MCP_ENVIRONMENTS;
  if (values["env-file"] !== undefined) {
    check(raw === undefined);
    // Accept raw JSON or a single dotenv assignment. Never evaluate a shell
    // fragment or load arbitrary environment settings into the launcher.
    raw = readFileSync(values["env-file"], "utf8").trim();
    if (!raw.startsWith("[")) {
      raw = raw.match(/^T3_MCP_ENVIRONMENTS\s*=\s*(.+)$/s)?.[1].trim();
      if (raw?.startsWith("'") && raw.endsWith("'")) raw = raw.slice(1, -1);
    }
  }
  const entries = JSON.parse(raw);
  check(Array.isArray(entries) && entries.length);
  for (const entry of entries) {
    check(entry && typeof entry.environmentId === "string" && typeof entry.label === "string");
    check(typeof entry.mcpUrl === "string" && !("url" in entry));
    check(entry.token === undefined || (typeof entry.token === "string" && /^[!-~]+$/.test(entry.token)));
  }
  const fleet = parseEnvironments({ T3_MCP_ENVIRONMENTS: raw });
  // Both labels and IDs reach browsers. Reject a credential copied into either.
  const tokensInFleet = fleet.map(source => source.token).filter(Boolean);
  for (const source of fleet) {
    check(!tokensInFleet.some(secret => source.environmentId === secret || source.label === secret));
  }
  const busPort = port(values["bus-port"] ?? env.STUDIO_BUS_PORT ?? "8787");
  const labPort = port(values["lab-port"] ?? env.LAB_PORT ?? "5173");
  check(!busPort || busPort !== labPort);
  return { fleet, busPort, labPort, dryRun: !!values["dry-run"] };
}

function report({ fleet, dryRun, busPort, labPort }) {
  const target = host + ":" + (labPort || "<assigned-lab-port>");
  console.log(JSON.stringify({
    dryRun, readOnly: true, liveControl: "HOLD", host, busPort, labPort,
    hosts: fleet.map((_, i) => "host-" + (i + 1)),
    phone: `On the same tailnet, use an approved SSH tunnel to the Mac. Forward iPhone ${target} to Mac ${target} and open http://${target}/ in Safari. Keep both listeners private. Never use Funnel.`,
  }));
}

// Cache only public build outputs. Never translate a request path into a file path.
function staticLab() {
  const types = { html: "text/html", js: "text/javascript", css: "text/css", png: "image/png",
    svg: "image/svg+xml", webmanifest: "application/manifest+json", txt: "text/plain" };
  const files = new Map();
  for (const file of readdirSync(dist, { recursive: true })) {
    if (!/^(?:index\.html|manifest\.webmanifest|favicon\.svg|apple-touch-icon\.png|third-party-notices\.txt|assets\/[\w.-]+\.(?:js|css))$/.test(file)) continue;
    files.set("/" + file, { type: types[file.split(".").at(-1)], data: readFileSync(new URL(file, dist)) });
  }
  const index = files.get("/index.html");
  const entry = index.data.toString().match(/src="(\/assets\/[\w.-]+\.js)"/)[1];
  const script = files.get(entry).data;
  check(script.includes("/api/state") && script.includes("/api/events"));
  files.set("/", index);
  return files;
}

function frontend(files, busPort, token) {
  const routes = new Set(["/api/health", "/api/state", "/api/events", "/api/events?view=snapshot"]);
  return createServer((req, res) => {
    const authority = host + ":" + req.socket.localPort;
    res.setHeader("cache-control", "no-store");
    res.setHeader("cross-origin-resource-policy", "same-origin");
    res.setHeader("x-content-type-options", "nosniff");
    if (req.headers.host !== authority || (req.headers.origin && req.headers.origin !== "http://" + authority)
      || req.headers["sec-fetch-site"] === "cross-site") return res.writeHead(403).end();
    if (req.method !== "GET") return res.writeHead(405).end();
    const file = files.get(req.url);
    if (file) return res.writeHead(200, { "content-type": file.type }).end(file.data);
    if (!routes.has(req.url)) return res.writeHead(404).end();

    const upstream = get({ host, port: busPort, path: req.url, headers: { authorization: "Bearer " + token } }, response => {
      res.writeHead(response.statusCode, { "content-type": response.headers["content-type"] ?? "application/json" });
      response.on("error", () => res.destroy());
      response.pipe(res);
    });
    upstream.on("error", () => {
      if (!res.headersSent) res.writeHead(502).end();
      else res.destroy();
    });
    res.on("close", () => upstream.destroy());
  });
}

let failure = "Invalid fleet, ports or options. Supply read-only T3_MCP_ENVIRONMENTS or --env-file.";
async function main() {
  const { parseEnvironments, startStudio } = await loadWorkspace();
  const config = configuration(parseEnvironments);
  if (config.dryRun) return report(config);
  failure = "Build the monitor first with VITE_STUDIO_BUS=true pnpm --filter @r2-t3/lab run bundle";
  const files = staticLab();
  failure = "Fleet startup failed. Check local ports and journal access.";
  const token = randomBytes(32).toString("hex");
  const stop = new AbortController();
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => stop.abort());
  process.umask(0o077);
  const studio = await startStudio({
    T3_MCP_ENVIRONMENTS: JSON.stringify(config.fleet),
    STUDIO_BUS_HOST: host, STUDIO_BUS_PORT: String(config.busPort),
    STUDIO_BUS_READ_TOKEN: token, STUDIO_BUS_LOG: ".r2-t3/beta-fleet",
  });
  const busPort = studio.server.address().port;
  const lab = frontend(files, busPort, token);
  try {
    lab.listen(config.labPort, host);
    await once(lab, "listening");
    report({ ...config, busPort, labPort: lab.address().port });
    if (!stop.signal.aborted) await once(stop.signal, "abort");
  } finally {
    const closed = [once(studio.server, "close")];
    if (lab.listening) {
      closed.push(once(lab, "close"));
      lab.close();
      lab.closeAllConnections();
    }
    studio.close();
    await Promise.all(closed);
  }
}

main().catch(() => {
  console.error(JSON.stringify({ error: failure, liveControl: "HOLD" }));
  process.exitCode = 1;
});
