import { StudioBus } from "./bus.ts";
import { journalLayout } from "./runtime.ts";
import type { RetentionEnv } from "./journal.ts";
import { spawnSync } from "node:child_process";
import { parseEnvironments, T3McpClient, type EnvironmentConfig } from "@r2-t3/t3-adapter";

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

export interface DoctorEnv extends EnvironmentConfig, RetentionEnv {
  STUDIO_BUS_LOG?: string;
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
      next = next.split(value.trim()).join("[redacted]");
    }
  }
  return next.replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, "$1[redacted]");
}

function supportsNode(version: string): boolean {
  const [major = 0, minor = 0] = version.replace(/^v/, "").split(".").map(Number);
  return (major === 20 && minor >= 19) || (major === 22 && minor >= 12) || major >= 24;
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

export async function probeT3(url: string, token?: string, timeoutMs = 5000): Promise<boolean> {
  try {
    const client = new T3McpClient({ mcpUrl: url, token: token?.trim(), signal: AbortSignal.timeout(timeoutMs) });
    const names = await client.listEvents();
    await client.poll(names[0]!, null);
    return (await client.threadSnapshot()).complete;
  } catch {
    return false;
  }
}

export async function runDoctor(
  env: DoctorEnv = process.env,
  deps: DoctorDeps = {},
): Promise<DoctorReport> {
  const checks: DoctorCheck[] = [];
  const nodeVersion = deps.nodeVersion ?? process.version;
  checks.push(
    supportsNode(nodeVersion)
      ? { id: "node", level: "green", summary: `Node ${nodeVersion}` }
      : { id: "node", level: "red", summary: `Node ${nodeVersion} is unsupported. Use Node 24 or newer.` },
  );

  const pnpmVersion = deps.pnpmVersion === undefined ? commandVersion("pnpm", ["-v"]) : deps.pnpmVersion;
  checks.push(
    pnpmVersion
      ? { id: "pnpm", level: "green", summary: `pnpm ${pnpmVersion}` }
      : { id: "pnpm", level: "red", summary: "pnpm is not on PATH" },
  );

  try {
    const { logPath, sources } = journalLayout(env);
    const bus = new StudioBus({
      logPath, mode: sources.length ? "t3-degraded" : "simulator", retention: env, inspectOnly: true,
    });
    const health = bus.journalHealth!;
    checks.push({
      id: "journal", level: health.recoveredTails || health.overBudget ? "amber" : "green",
      summary: `${health.bytes} bytes, ${health.events} records since snapshot, ${health.compactions} compactions, ${health.recoveredTails} corrupt tails` +
        (health.overBudget ? ", above byte budget" : ""),
    });
  } catch {
    checks.push({ id: "journal", level: "red", summary: "Cannot validate journal or retention configuration" });
  }

  const mcpUrl = env.T3_MCP_URL?.trim();
  if (env.T3_MCP_ENVIRONMENTS !== undefined || env.T3_MCP_URLS !== undefined) {
    try {
      const sources = parseEnvironments(env);
      const probe = deps.probeT3 ?? probeT3;
      const results = await Promise.all(sources.map(source => probe(source.mcpUrl, source.token)));
      checks.push({
        id: "t3", level: results.every(Boolean) ? "green" : "red",
        summary: results.filter(Boolean).length + "/" + sources.length + " T3 environments readable",
      });
    } catch {
      checks.push({ id: "t3", level: "red", summary: "Could not check T3 environment configuration" });
    }
  } else if (!mcpUrl) {
    checks.push({
      id: "t3",
      level: "amber",
      summary: env.T3_MCP_TOKEN?.trim()
        ? "Set T3_MCP_URL before using the supplied token. The simulator ignores it."
        : "T3_MCP_URL is unset. Use pnpm dev for the simulator or pnpm dev:t3 to sign in.",
    });
  } else {
    const probe = deps.probeT3 ?? ((url, token) => probeT3(url, token));
    const reachable = await probe(mcpUrl, env.T3_MCP_TOKEN);
    checks.push(
      reachable
        ? { id: "t3", level: "green", summary: "MCP events and thread list are readable" }
        : { id: "t3", level: "red", summary: "Cannot read MCP events or threads. Check T3_MCP_URL and the read-only MCP token." },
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
      summary: "Studio Bus tokens are unset. The dev launcher generates them. Standalone protected routes are closed.",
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
  if (json) {
    const checks = report.checks.map((check) => ({ ...check, summary: redactSecrets(check.summary, env) }));
    return JSON.stringify({ ...report, checks }, null, 2);
  }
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
