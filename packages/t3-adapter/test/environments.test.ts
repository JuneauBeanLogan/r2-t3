import { describe, expect, it } from "vitest";
import { parseEnvironments } from "../src/environments.ts";

const url = "https://air.invalid/mcp";
const json = (entries: unknown) => ({ T3_MCP_ENVIRONMENTS: JSON.stringify(entries) });

describe("MCP environment configuration", () => {
  it("preserves simulator and legacy settings", () => {
    expect(parseEnvironments({})).toEqual([]);
    expect(parseEnvironments({ T3_MCP_URL: url, T3_MCP_TOKEN: " test ", T3_ENVIRONMENT_ID: "one" }))
      .toEqual([{ mcpUrl: url, label: "air.invalid", token: "test", environmentId: "one" }]);
  });
  it("derives stable identities and supports loopback and a shared list credential", () => {
    const list = parseEnvironments({ T3_MCP_URLS: url + "/, http://[::1]:3000/mcp", T3_MCP_TOKEN: "test" });
    expect(list[0]?.environmentId).toBe(parseEnvironments(json([{ url }]))[0]?.environmentId);
    expect(list[1]).toMatchObject({ label: "[::1]:3000", token: "test" });
  });
  it.each([
    { T3_MCP_ENVIRONMENTS: "broken" }, json(null), json([]), json([null]), json([{}]),
    json([{ url }, { url: url + "/" }]), json([{ url, environmentId: "air" }, { url: "https://fsd.invalid/mcp", environmentId: "air" }]),
    json([{ url, token: 1 }]), json([{ url, label: "a\nb" }]), json([{ url, environmentId: "" }]),
    json([{ url, unexpected: true }]), { T3_MCP_URLS: "" }, { T3_MCP_URLS: url + "," },
    { ...json([{ url }]), T3_MCP_TOKEN: "legacy" }, { T3_MCP_URL: url, T3_MCP_URLS: url },
    ...["https:air/mcp", "https:///air/mcp", "http://air/mcp", "https://user:private@air/mcp",
      url + "?private", url + "#private", url + "/../mcp", "https://air/other"].map(bad => json([{ url }, { url: bad }])),
  ])("rejects invalid configuration %#", config => {
    expect(() => parseEnvironments(config)).toThrow(/^((?!private).)*$/);
  });
});
