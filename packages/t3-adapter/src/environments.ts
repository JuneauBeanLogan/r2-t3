import { environmentIdFromUrl } from "./adapter.ts";
import { validateMcpUrl } from "./mcp.ts";

export interface McpEnvironment {
  environmentId: string;
  label: string;
  mcpUrl: string;
  token?: string;
}

export interface EnvironmentConfig {
  T3_MCP_URL?: string;
  T3_MCP_TOKEN?: string;
  T3_ENVIRONMENT_ID?: string;
  T3_MCP_ENVIRONMENTS?: string;
  T3_MCP_URLS?: string;
}

function invalid(): never {
  throw new Error("Invalid or ambiguous T3 environment configuration");
}

export function parseEnvironments(env: EnvironmentConfig): McpEnvironment[] {
  const json = env.T3_MCP_ENVIRONMENTS;
  const urls = env.T3_MCP_URLS;
  const single = env.T3_MCP_URL?.trim();
  const token = env.T3_MCP_TOKEN?.trim();
  if (json === undefined && urls === undefined) {
    if (!single) return [];
    const url = validateMcpUrl(single);
    return [{
      environmentId: env.T3_ENVIRONMENT_ID?.trim() || environmentIdFromUrl(url.href),
      label: url.host, mcpUrl: url.href, token,
    }];
  }
  // Never silently forward a legacy bearer credential to JSON endpoints.
  if (single || env.T3_ENVIRONMENT_ID?.trim() || (json !== undefined && (urls !== undefined || token))) invalid();
  let entries: unknown;
  if (json !== undefined) {
    try { entries = JSON.parse(json); } catch { invalid(); }
  } else {
    entries = urls!.split(",").map(url => ({ url, token }));
  }
  if (!Array.isArray(entries) || !entries.length) invalid();
  const ids = new Set<string>();
  return entries.map(entry => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry) ||
        Object.keys(entry).some(key => !["url", "mcpUrl", "token", "environmentId", "label"].includes(key)) ||
        ("url" in entry && "mcpUrl" in entry) ||
        (entry.token !== undefined && typeof entry.token !== "string")) invalid();
    const raw = "url" in entry ? entry.url : entry.mcpUrl;
    if (typeof raw !== "string") invalid();
    const url = validateMcpUrl(raw.trim());
    const id = entry.environmentId === undefined ? environmentIdFromUrl(url.href) : entry.environmentId;
    const label = entry.label === undefined ? url.host : entry.label;
    if (typeof id !== "string" || !/^[A-Za-z0-9._-]{1,128}$/.test(id) || ids.has(id) ||
        typeof label !== "string" || !label.trim() || label.length > 255 || /[\p{Cc}\p{Bidi_Control}]/u.test(label)) invalid();
    ids.add(id);
    return { environmentId: id, label: label.trim(), mcpUrl: url.href, token: entry.token?.trim() };
  });
}
