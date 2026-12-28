import { once } from "node:events";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { expect, it, onTestFinished, vi } from "vitest";
import { WORKSPACE_IDEA_LIMIT } from "../src/flow/brief.ts";
import { workspacePrompt } from "./workspace.ts";

const scene = { idea: "Um, a snail in a shop window", aspect: "9:16", style: "miniature" } as const;

it("checks room for shot direction before contacting the model", async () => {
  const idea = "e".repeat(WORKSPACE_IDEA_LIMIT + 1);
  await expect(workspacePrompt({ ...scene, idea }, "", new AbortController().signal, vi.fn()))
    .rejects.toMatchObject({ code: "invalid" });
});

it.skipIf(process.platform === "win32")("limits a private model to a structured shot over its own socket", async () => {
  mkdirSync(".vite", { recursive: true });
  const dir = mkdtempSync(".vite/writer-");
  const path = join(dir, "test.sock");
  let status = 200;
  let output: { camera: string; scene?: string; ending: string } =
    { camera: 'Look through the glass at the "snail".', ending: "A trail of silver catches the light." };
  let finish = "stop";
  const calls: string[] = [];
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    calls.push(body);
    res.writeHead(status, { "content-type": "text/event-stream" });
    const event = (choice: object) => "data: " + JSON.stringify({ choices: [choice] }) + "\n\n";
    res.write(event({ delta: { reasoning_content: "must not forward" } }));
    for (const token of JSON.stringify(output).match(/.{1,4}/g)!) {
      res.write(event({ delta: { content: token } }));
    }
    res.end(event({ finish_reason: finish }) + "data: [DONE]\n\n");
  });
  server.listen(path);
  await once(server, "listening");
  onTestFinished(async () => {
    const closed = once(server, "close");
    server.close();
    server.closeAllConnections();
    await closed;
    rmSync(dir, { recursive: true, force: true });
  });
  const camera = vi.fn();
  const write = () => workspacePrompt(scene, path, new AbortController().signal, camera);
  expect(await write()).toContain(output.camera + " " + output.ending);
  expect(camera).toHaveBeenCalledExactlyOnceWith(output.camera);
  const input = JSON.parse(calls[0]!);
  expect(input.messages.map((m: { role: string }) => m.role)).toEqual(["system", "user"]);
  expect(JSON.parse(input.messages[1].content)).toEqual({ idea: scene.idea, guide: expect.stringContaining("a snail in a shop window"),
    style: "miniature", aspect: "9:16" });
  expect(input.stream).toBe(true);
  expect(input.tools).toBeUndefined();
  await workspacePrompt({ ...scene, idea: "La lune sur la Seine" }, path, new AbortController().signal, camera);
  expect(JSON.parse(calls[1]!).messages[0].content).not.toEqual(input.messages[0].content);
  camera.mockClear();
  const still = await workspacePrompt({ ...scene, idea: "Static camera: snow" }, path, new AbortController().signal, camera);
  expect(camera).not.toHaveBeenCalled();
  expect(still).not.toContain(output.camera);
  expect(still).toContain(output.ending);
  const idea = "I want something like you know a little snail who is in a shop window at dusk. No faces.";
  output = { camera: output.camera, scene: "At dusk a snail crosses a shop window.", ending: output.ending };
  const draft = await workspacePrompt({ ...scene, idea }, path, new AbortController().signal, camera);
  const request = JSON.parse(calls[3]!);
  expect(request.response_format.json_schema.schema.required).toEqual(["camera", "scene", "ending"]);
  expect(draft.startsWith("At dusk a snail crosses a shop window. No faces.")).toBe(true);
  expect(draft).toContain("9:16");
  expect(draft).toContain(output.camera + " " + output.ending);
  expect(draft).not.toContain("you know");
  // Without a rewrite request an unexpected model-supplied scene is ignored.
  expect(await write()).not.toContain(output.scene);
  finish = "length";
  await expect(write()).rejects.toMatchObject({ code: "provider" });
  finish = "stop";
  output.ending = "";
  await expect(write()).rejects.toMatchObject({ code: "provider" });
  status = 503;
  await expect(write()).rejects.toMatchObject({ code: "busy" });
  status = 204;
  await expect(write()).rejects.toMatchObject({ code: "provider" });
});
