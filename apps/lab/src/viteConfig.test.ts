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
