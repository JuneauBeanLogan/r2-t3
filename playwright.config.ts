import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:4193";

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  timeout: 35_000,
  use: {
    baseURL,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
    trace: "retain-on-failure",
  },
  webServer: [{
    command: "pnpm --filter @r2-t3/lab dev",
    url: baseURL,
    env: {
      LAB_PORT: "4193",
      STUDIO_BUS_PORT: "38973",
      STUDIO_BUS_HOST: "127.0.0.1",
      STUDIO_BUS_READ_TOKEN: "e2e-read",
      STUDIO_BUS_WRITE_TOKEN: "e2e-write",
    },
  }, {
    // Exercise the real connected UI and middleware with synthetic providers.
    // The Node preload below replaces fetch for this child process only.
    command: "pnpm --filter @r2-t3/lab exec node --import ../../e2e/fixture-providers.mjs node_modules/vite/bin/vite.js --mode flow",
    url: "http://127.0.0.1:4195",
    env: {
      LAB_PORT: "4195",
      R2_FLOW_MODEL: "sonnet",
      ANTHROPIC_API_KEY: "fixture-writer",
      GEMINI_API_KEY: "fixture-renderer",
      R2_FLOW_RENDER: "1",
    },
  }, {
    // Build into a private test directory. A running preview or developer's
    // chosen VITE_STUDIO_BUS setting must not affect these phone tests.
    command: "pnpm --filter @r2-t3/lab exec vite build --mode studio --outDir .vite/phone && pnpm --filter @r2-t3/lab exec vite preview --mode studio --outDir .vite/phone --port 4194",
    url: "http://127.0.0.1:4194",
    env: {
      STUDIO_BUS_READ_TOKEN: "",
      STUDIO_BUS_WRITE_TOKEN: "",
      STUDIO_BUS_TOKEN: "",
      VITE_STUDIO_BUS: "false",
    },
  }],
});
