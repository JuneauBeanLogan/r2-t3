import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const dev = fileURLToPath(new URL("../../../scripts/dev.mjs", import.meta.url));

function launch(env: NodeJS.ProcessEnv, ...args: string[]) {
  return promisify(execFile)(process.execPath, [dev, ...args], {
    env: { PATH: process.env.PATH, STUDIO_BUS_LOG: join(tmpdir(), randomUUID()), ...env },
    timeout: 5_000,
  });
}

describe("dev launcher", () => {
  it("does not start the credentialed proxy if a different server owns the bus port", async ({ onTestFinished }) => {
    const occupied = createServer().listen(0, "127.0.0.1");
    onTestFinished(() => { occupied.close(); });
    await once(occupied, "listening");
    const port = (occupied.address() as AddressInfo).port;
    await expect(launch({ STUDIO_BUS_PORT: String(port) })).rejects.toMatchObject({
      code: 1,
      stderr: expect.stringContaining("Could not start Studio Bus"),
      stdout: expect.not.stringContaining("VITE"),
    });
  }, 8_000);

  it("requires an explicit destination before using an existing T3 token", async () => {
    await expect(launch({ T3_MCP_TOKEN: "test-only" }, "--t3")).rejects.toMatchObject({
      code: 1,
      stderr: expect.stringContaining("Set T3_MCP_URL"),
    });
  }, 8_000);
});
