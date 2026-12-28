import { afterEach, expect, it, vi } from "vitest";
import config from "../vite.config.ts";

afterEach(() => vi.unstubAllEnvs());

it("keeps the studio browser-only even in a shell configured for private builds", () => {
  vi.stubEnv("STUDIO_BUS_READ_TOKEN", "test-reader");
  vi.stubEnv("STUDIO_BUS_WRITE_TOKEN", "test-writer");
  vi.stubEnv("VITE_STUDIO_BUS", "true");
  for (const command of ["serve", "build"] as const) {
    const studio = config({ command, mode: "studio" });
    expect(studio.define?.__R2_USE_BUS__).toBe("false");
    expect(studio.envPrefix).toEqual([]);
    expect(studio.server?.proxy).toBeUndefined();
    expect(studio.preview?.proxy).toBeUndefined();
  }
});

it("allows credentialed dev and preview proxies while requiring explicit opt-in for a bus build", () => {
  vi.stubEnv("STUDIO_BUS_READ_TOKEN", "test-reader");
  vi.stubEnv("VITE_STUDIO_BUS", undefined);
  const dev = config({ command: "serve", mode: "development" });
  expect(dev.define?.__R2_USE_BUS__).toBe("true");
  expect(dev.server?.proxy?.["/api/"]).toBeDefined();
  expect(dev.preview?.proxy?.["/api/"]).toBeDefined();

  const build = () => config({ command: "build", mode: "production" });
  expect(build().define?.__R2_USE_BUS__).toBe("false");
  vi.stubEnv("VITE_STUDIO_BUS", "true");
  expect(build().define?.__R2_USE_BUS__).toBe("true");
});

it("only enables Claude in the explicit local Flow modes and never serializes keys", () => {
  vi.stubEnv("STUDIO_BUS_READ_TOKEN", "private-monitor");
  vi.stubEnv("ANTHROPIC_API_KEY", "private-prompt-key");
  vi.stubEnv("GEMINI_API_KEY", "private-render-key");
  vi.stubEnv("R2_FLOW_MODEL", undefined);
  vi.stubEnv("R2_FLOW_RENDER", undefined);
  const capabilities = (mode: string, command: "build" | "serve" = "serve", isPreview = false) => {
    const result = config({ mode, command, isPreview });
    expect(JSON.stringify(result)).not.toContain("private-");
    return JSON.parse(result.define?.__R2_FLOW__ as string);
  };
  const disabled = { writer: null, render: false };
  for (const mode of ["development", "studio", "production", "test"]) {
    expect(capabilities(mode)).toEqual(disabled);
  }
  expect(config({ command: "serve", mode: "flow" }).server?.proxy).toBeUndefined();
  expect(config({ command: "serve", mode: "t3-flow" }).server?.proxy?.["/api/"]).toBeDefined();
  for (const mode of ["flow", "t3-flow"]) {
    expect(capabilities(mode)).toEqual({ writer: "haiku", render: false });
    expect(capabilities(mode, "build")).toEqual(disabled);
    expect(capabilities(mode, "serve", true)).toEqual(disabled);
  }
  vi.stubEnv("R2_FLOW_MODEL", "sonnet");
  vi.stubEnv("R2_FLOW_RENDER", "1");
  expect(capabilities("flow")).toEqual({ writer: "sonnet", render: true });
  expect(capabilities("studio")).toEqual(disabled);
  vi.stubEnv("GEMINI_API_KEY", undefined);
  expect(() => capabilities("flow")).toThrow("GEMINI_API_KEY");
  vi.stubEnv("R2_FLOW_MODEL", "unknown");
  expect(() => capabilities("flow")).toThrow("R2_FLOW_MODEL");
});

it("gives an explicit self-hosted studio no path to a bus or paid APIs", () => {
  vi.stubEnv("R2_STUDIO_SOCKET", "/private/writer.sock");
  vi.stubEnv("STUDIO_BUS_READ_TOKEN", "private-monitor");
  vi.stubEnv("VITE_STUDIO_BUS", "true");
  vi.stubEnv("ANTHROPIC_API_KEY", "private-writer");
  vi.stubEnv("R2_FLOW_RENDER", "1");
  vi.stubEnv("GEMINI_API_KEY", "private-video");
  const studio = config({ mode: "studio-ai", command: "serve", isPreview: true });
  expect(studio.define?.__R2_USE_BUS__).toBe("false");
  expect(studio.preview?.proxy).toBeUndefined();
  expect(studio.define?.__R2_FLOW__).toBe(JSON.stringify({ writer: "qwen", render: false }));
  expect(JSON.stringify(studio)).not.toContain("private");
  const ordinary = config({ mode: "studio", command: "build" });
  expect(ordinary.define?.__R2_FLOW__).toBe(JSON.stringify({ writer: null, render: false }));
});
