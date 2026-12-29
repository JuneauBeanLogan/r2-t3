import { afterEach, describe, expect, it, vi } from "vitest";
import { formatDoctor, probeT3, redactSecrets, runDoctor } from "../src/doctor.ts";

afterEach(() => vi.unstubAllGlobals());

describe("doctor", () => {
  it.each([
    ["20.18.3", false], ["v20.19.0", true], ["v21.7.3", false],
    ["v22.11.0", false], ["v22.12.0", true], ["v23.11.0", false], ["v24.0.0", true],
  ])("checks the supported runtime boundary on %s", async (nodeVersion, supported) => {
    const report = await runDoctor({}, { nodeVersion, pnpmVersion: "10.33.4", tailscalePath: null });
    expect(report.ok).toBe(supported);
  });

  it("requires readable polls and thread results even when discovery responds with HTTP 200", async () => {
    const url = "http://localhost/mcp";
    const results: unknown[] = [
      { events: [{ name: "thread.needs_input", delivery: ["poll"] }] },
      { cursor: "test.1", nextPollMs: 30000, truncated: false, hasMore: false, events: [] },
      { structuredContent: { nextCursor: null, threads: [], total: 0 } },
    ];
    const methods = ["events/list", "events/poll", "tools/call"];
    vi.stubGlobal("fetch", vi.fn(async (_url: URL, request: RequestInit) => {
      const { id, method } = JSON.parse(String(request.body));
      return Response.json({ jsonrpc: "2.0", id, result: results[methods.indexOf(method)] });
    }));
    expect(await probeT3(url)).toBe(true);
    results[2] = { isError: true, content: [{ type: "text", text: "private" }] };
    expect(await probeT3(url)).toBe(false);
    results[2] = { structuredContent: { nextCursor: null, threads: [], total: 0 } };
    results[1] = {};
    expect(await probeT3(url)).toBe(false);
  });

  it("redacts within JSON string values without breaking the report", () => {
    const report = { ok: true, checks: [{ id: "node", level: "green" as const, summary: "true Bearer abc/def==" }] };
    const output = formatDoctor(report, true, { STUDIO_BUS_TOKEN: " true " });
    expect(JSON.parse(output)).toMatchObject({ ok: true, checks: [{ summary: "[redacted] Bearer [redacted]" }] });
  });

  it("formats a green/amber/red preflight table", async () => {
    const report = await runDoctor(
      {},
      {
        nodeVersion: "v22.24.0",
        pnpmVersion: "10.33.4",
        tailscalePath: null,
      },
    );
    const text = formatDoctor(report);
    expect(text).toContain("GREEN  node");
    expect(text).toContain("AMBER  t3");
    expect(text).toContain("AMBER  tokens");
    expect(text).toContain("AMBER  tailscale");
    expect(text).toContain("doctor: ready");
  });

  it("warns when T3_MCP_URL and Studio Bus tokens are missing", async () => {
    const report = await runDoctor(
      {},
      { nodeVersion: "v22.24.0", pnpmVersion: "10.33.4", tailscalePath: "/usr/bin/tailscale" },
    );
    expect(report.checks.find((check) => check.id === "t3")?.summary).toMatch(/unset/);
    expect(report.checks.find((check) => check.id === "tokens")?.level).toBe("amber");
  });

  it("never prints secret values", async () => {
    const env = {
      T3_MCP_URL: "https://t3.example/mcp",
      T3_MCP_TOKEN: "super-secret-t3-token",
      STUDIO_BUS_TOKEN: "super-secret-bus-token",
    };
    const report = await runDoctor(env, {
      nodeVersion: "v22.24.0",
      pnpmVersion: "10.33.4",
      tailscalePath: null,
      probeT3: async () => true,
    });
    const text = formatDoctor(report, false, env);
    const json = formatDoctor(report, true, env);
    expect(text).not.toContain("super-secret-t3-token");
    expect(text).not.toContain("super-secret-bus-token");
    expect(json).not.toContain("super-secret-t3-token");
    expect(json).not.toContain("super-secret-bus-token");
    expect(redactSecrets("Bearer super-secret-bus-token", env)).toContain("[redacted]");
  });
});

it("checks the entire fleet without echoing configuration or probing invalid lists", async () => {
  const probeT3 = vi.fn(async (url: string) => url.includes("air"));
  const deps = { probeT3, pnpmVersion: "10", tailscalePath: null, nodeVersion: "24.0.0" };
  const env = { T3_MCP_URLS: "https://air.invalid/mcp,https://fsd.invalid/mcp" };
  const report = await runDoctor(env, deps);
  expect(report.ok).toBe(false);
  expect(formatDoctor(report)).toContain("1/2 T3 environments readable");
  expect(formatDoctor(report)).not.toContain(".invalid");
  expect((await runDoctor({ T3_MCP_ENVIRONMENTS: "[]" }, deps)).ok).toBe(false);
  expect(probeT3).toHaveBeenCalledTimes(2);
});
