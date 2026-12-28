import { describe, expect, it } from "vitest";
import { formatDoctor, redactSecrets, runDoctor } from "../src/doctor.ts";

describe("doctor", () => {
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
