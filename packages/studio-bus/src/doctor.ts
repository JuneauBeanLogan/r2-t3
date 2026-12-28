import { spawnSync } from "node:child_process";

export type DoctorLevel = "green" | "amber" | "red";

export interface DoctorCheck {
  id: string;
  level: DoctorLevel;
  summary: string;
}

export interface DoctorReport {
  ok: boolean;
  checks: DoctorCheck[];
}

export interface DoctorEnv {
  T3_MCP_URL?: string;
  T3_MCP_TOKEN?: string;
  STUDIO_BUS_TOKEN?: string;
  STUDIO_BUS_READ_TOKEN?: string;
  STUDIO_BUS_WRITE_TOKEN?: string;
}

export interface DoctorDeps {
  nodeVersion?: string;
  pnpmVersion?: string | null;
  tailscalePath?: string | null;
  probeT3?: (url: string, token?: string) => Promise<boolean>;
}

const SECRET_KEYS = [
  "T3_MCP_TOKEN",
  "T3_WEBHOOK_SECRET",
  "STUDIO_BUS_TOKEN",
  "STUDIO_BUS_READ_TOKEN",
  "STUDIO_BUS_WRITE_TOKEN",
];

export function redactSecrets(text: string, env: NodeJS.ProcessEnv | DoctorEnv = process.env): string {
  let next = text;
  for (const key of SECRET_KEYS) {
    const value = env[key as keyof typeof env];
    if (typeof value === "string" && value.trim()) {
      next = next.split(value).join("[redacted]");
    }
  }
  return next.replace(/(Bearer\s+)[A-Za-z0-9._\-]+/gi, "$1[redacted]");
}

function major(version: string): number {
  const match = version.replace(/^v/, "").match(/^(\d+)/);
  return match ? Number(match[1]) : 0;
}

function commandVersion(command: string, args: string[]): string | null {
  const result = spawnSync(command, args, { encoding: "utf8" });
  if (result.status !== 0) return null;
  return (result.stdout || result.stderr).trim() || null;
}

function commandOnPath(command: string): string | null {
  const result = spawnSync("which", [command], { encoding: "utf8" });
  if (result.status !== 0) return null;
  return result.stdout.trim() || null;
}

export async function probeT3(url: string, token?: string, timeoutMs = 1500): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-method": "events/list",
      "mcp-protocol-version": "2026-07-28",
    };
    if (token) headers.authorization = `Bearer ${token}`;
    const response = await fetch(url, {
      method: "POST",
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "events/list",
        params: {},
      }),
    });
    return response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function runDoctor(
  env: DoctorEnv = process.env,
  deps: DoctorDeps = {},
): Promise<DoctorReport> {
  const checks: DoctorCheck[] = [];
  const nodeVersion = deps.nodeVersion ?? process.version;
  checks.push(
    major(nodeVersion) >= 20
      ? { id: "node", level: "green", summary: `Node ${nodeVersion}` }
      : { id: "node", level: "red", summary: `Node ${nodeVersion} is below 20` },
  );

  const pnpmVersion = deps.pnpmVersion === undefined ? commandVersion("pnpm", ["-v"]) : deps.pnpmVersion;
  checks.push(
    pnpmVersion
      ? { id: "pnpm", level: "green", summary: `pnpm ${pnpmVersion}` }
      : { id: "pnpm", level: "red", summary: "pnpm is not on PATH" },
  );

  const mcpUrl = env.T3_MCP_URL?.trim();
  if (!mcpUrl) {
    checks.push({
      id: "t3",
      level: "amber",
      summary: "T3_MCP_URL is unset; Living Lab stays on the labeled simulator",
    });
  } else {
    const probe = deps.probeT3 ?? ((url, token) => probeT3(url, token));
    const reachable = await probe(mcpUrl, env.T3_MCP_TOKEN);
    checks.push(
      reachable
        ? { id: "t3", level: "green", summary: "T3_MCP_URL is set and reachable" }
        : { id: "t3", level: "red", summary: "T3_MCP_URL is set but not reachable" },
    );
  }

  const combined = Boolean(env.STUDIO_BUS_TOKEN?.trim());
  const read = Boolean(env.STUDIO_BUS_READ_TOKEN?.trim());
  const write = Boolean(env.STUDIO_BUS_WRITE_TOKEN?.trim());
  if (combined || (read && write)) {
    checks.push({
      id: "tokens",
      level: "green",
      summary: combined ? "STUDIO_BUS_TOKEN is configured" : "Scoped Studio Bus tokens are configured",
    });
  } else if (read || write) {
    checks.push({
      id: "tokens",
      level: "amber",
      summary: "Only one scoped Studio Bus token is configured",
    });
  } else {
    checks.push({
      id: "tokens",
      level: "amber",
      summary: "Studio Bus tokens are unset; live reads and writes fail closed",
    });
  }

  const tailscalePath = deps.tailscalePath === undefined ? commandOnPath("tailscale") : deps.tailscalePath;
  checks.push(
    tailscalePath
      ? { id: "tailscale", level: "green", summary: "tailscale is on PATH" }
      : { id: "tailscale", level: "amber", summary: "tailscale is optional and not on PATH" },
  );

  return {
    ok: checks.every((check) => check.level !== "red"),
    checks,
  };
}

export function formatDoctor(report: DoctorReport, json = false, env: DoctorEnv = process.env): string {
  if (json) return redactSecrets(JSON.stringify(report, null, 2), env);
  const rows = report.checks.map((check) => `${check.level.toUpperCase().padEnd(5)}  ${check.id.padEnd(10)}  ${check.summary}`);
  const footer = report.ok ? "doctor: ready" : "doctor: blocked";
  return redactSecrets(["R2-T3 doctor", ...rows, footer].join("\n"), env);
}

async function main(): Promise<void> {
  const json = process.argv.includes("--json");
  const report = await runDoctor();
  process.stdout.write(`${formatDoctor(report, json)}\n`);
  process.exit(report.ok ? 0 : 1);
}

const entry = process.argv[1] ?? "";
if (entry.endsWith("doctor.ts") || entry.endsWith("doctor.js")) {
  void main();
}
