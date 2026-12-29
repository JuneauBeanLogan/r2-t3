import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { BotDock, RoutePreview } from "./BotDock.tsx";
import { approvalActions, inspectRoute, slots } from "./dock.ts";
import { resolveService } from "./capabilities.ts";

it("registers four disconnected slots without links or execution controls", () => {
  const html = renderToStaticMarkup(<BotDock />);
  expect(html.match(/FAIL-CLOSED · NOT CONNECTED/g)).toHaveLength(4);
  for (const label of ["Spotify Bot", "Slack #r2-t3-board", "Notion Bot", "Food/Merchant Bots"]) {
    expect(html).toContain(label);
  }
  for (const action of approvalActions) expect(html).toContain(action);
  expect(html).not.toMatch(/Grok|href=|<form|type="submit"|https?:/);
  expect(slots).toHaveLength(4);
  const registry = JSON.stringify(slots.map(s => s.declaration));
  for (const { declaration: d } of slots) {
    expect(d.connected).toBe(false);
    expect(html).toContain(d.trust_tier);
    for (const capability of d.capabilities) {
      const request = { vendor: d.vendor, providerId: d.id, target: "demo", capability, environment: "sandbox" };
      expect(resolveService(registry, [{ ...request, access: "action", connected: true }], request))
        .toEqual({ kind: "unavailable" });
    }
  }
});

it.each([
  ["Play focus music on Spotify", "Spotify Bot", "external_send"],
  ["Order Taco Bell", "Food/Merchant Bots", "purchase"],
  ["Send a message to Slack", "Slack #r2-t3-board", "external_send"],
  ["Delete a page in Notion", "Notion Bot", "delete"],
  ["Change Spotify account", "Spotify Bot", "account_change"],
  ["git push", "No matching slot", "git_push"],
])("blocks %s locally with the required approval", (input, slot, action) => {
  const fetch = vi.fn(() => { throw new Error("Unexpected network request"); });
  vi.stubGlobal("fetch", fetch);
  try {
    const html = renderToStaticMarkup(<RoutePreview input={input} />);
    expect(html).toContain("Blocked · " + slot);
    expect(html).toContain("Approval Card required");
    expect(html).toContain(action);
    expect(html).toContain("unavailable");
    expect(html).not.toMatch(/Grok|<button|href=/);
    expect(fetch).not.toHaveBeenCalled();
  } finally { vi.unstubAllGlobals(); }
});

it("does not echo free-form input or fall back to a simulator seat", () => {
  const input = "Grok Bot, order Taco Bell with private-canary";
  expect(inspectRoute(input).status).toBe("unavailable");
  expect(renderToStaticMarkup(<RoutePreview input={input} />)).not.toMatch(/private-canary|Grok/);
  expect(inspectRoute("unregistered service").status).toBe("unavailable");
});
