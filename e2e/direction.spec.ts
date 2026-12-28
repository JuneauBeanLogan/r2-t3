import { once } from "node:events";
import { createServer, type ServerResponse } from "node:http";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { expect, test, type Page } from "@playwright/test";

const lab = new URL("../apps/lab/", import.meta.url);
const idea = "A red kite over a quiet beach";
const camera = "Tilt up with the kite on the left third.";
const record = (item: object) => JSON.stringify(item) + "\n";
const button = (page: Page, name: RegExp) => page.getByRole("button", { name });
const replies: ServerResponse[] = [];
let url: string;
let close: (() => Promise<void>) | undefined;

// The lab owns Vite. Serve its Qwen UI on a disposable loopback port, without a model.
// A real HTTP response lets the test release one NDJSON line at a time, unlike route.fulfill.
test.beforeAll(async () => {
  const vite = await import(pathToFileURL(createRequire(lab).resolve("vite")).href);
  const previous = process.env.R2_STUDIO_SOCKET;
  process.env.R2_STUDIO_SOCKET = "unused-test-socket";
  try {
    const app = await vite.createServer({
      root: fileURLToPath(lab), mode: "studio-ai", cacheDir: "node_modules/.vite/direction",
      server: { middlewareMode: true, hmr: false, watch: null }, logLevel: "error",
    });
    const server = createServer((req, res) => {
      if (req.url !== "/r2-flow/prompt") return app.middlewares(req, res);
      req.resume();
      res.writeHead(200, { "content-type": "application/x-ndjson" });
      res.flushHeaders();
      replies.push(res);
    });
    close = async () => {
      server.close();
      server.closeAllConnections();
      await app.close();
    };
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing studio port");
    url = `http://127.0.0.1:${address.port}/#flow`;
  } finally {
    if (previous === undefined) delete process.env.R2_STUDIO_SOCKET;
    else process.env.R2_STUDIO_SOCKET = previous;
  }
});

test.afterAll(async () => { await close?.(); });

async function start(page: Page) {
  replies.length = 0;
  await page.goto(url);
  await page.getByRole("textbox", { name: "What’s the scene?" }).fill(idea);
  await button(page, /Shape with Qwen/).tap();
  await expect.poll(() => replies.length).toBe(1);
  const reply = replies[0]!;
  expect(reply.req.method).toBe("POST");
  expect(reply.req.headers["x-r2-writer"]).toBe("qwen");
  expect(reply.req.headers.accept).toBe("application/x-ndjson");
  return reply;
}

test("the office shows Qwen’s progress and replacing the camera line clears the diagram", async ({ page }) => {
  const reply = await start(page);
  await button(page, /Minimize Flow/).tap();
  const projection = page.locator(".projected");
  await expect(projection).toHaveAttribute("data-state", "writing");
  reply.write(record({ camera }));
  await expect(projection).toHaveAttribute("data-state", "framing");
  await expect(page.locator(".room")).not.toContainText(idea);
  await expect(page.locator(".room")).not.toContainText(camera);
  await button(page, /Watch.*Return to Flow/).tap();
  await expect(page.getByText(camera, { exact: true })).toBeVisible();
  const diagram = page.locator(".shot-diagram[data-annotated=true]");
  await expect(diagram).toBeVisible();
  await expect(diagram).toContainText("Tilt up");
  const framing = button(page, /framing/i);
  await expect(framing).toHaveCount(0);

  await button(page, /Minimize Flow/).tap();
  const prompt = idea + ". " + camera + " A ribbon trails behind it.";
  reply.end(record({ prompt }));
  await button(page, /Open draft.*Return to Flow/).tap();
  const field = page.getByRole("textbox", { name: "Your Flow prompt" });
  await expect(field).toHaveValue(prompt);
  await framing.tap();
  await expect(diagram).toBeVisible();
  await field.fill(prompt.replace(camera, "Do not " + camera));
  await expect(diagram).toHaveCount(0);
  await expect(framing).toHaveCount(0);
  await expect(page.locator(".script-ink")).toHaveCount(0);
  const edited = prompt.replace(camera, "Keep the camera still.");
  await field.fill(edited);
  await expect(field).toHaveValue(edited);
  await expect(diagram).toHaveCount(0);
  await expect(framing).toHaveCount(0);
  expect(replies).toHaveLength(1);
});

test("the on-device guide keeps Qwen’s camera note after a partial failure without retrying", async ({ page }) => {
  const reply = await start(page);
  reply.write(record({ camera }));
  await expect(page.getByText(camera, { exact: true })).toBeVisible();
  await button(page, /Minimize Flow/).tap();
  reply.end(record({ error: "provider" }));
  await button(page, /Check draft.*Return to Flow/).tap();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "What’s the scene?" })).toHaveValue(idea);
  await button(page, /Finish on device with Qwen/).tap();
  const prompt = page.getByRole("textbox", { name: "Your Flow prompt" });
  await expect(prompt).toBeEditable();
  const recovered = await prompt.inputValue();
  expect(recovered).toContain(idea);
  expect(recovered).toContain(camera);
  expect(replies).toHaveLength(1);
});
