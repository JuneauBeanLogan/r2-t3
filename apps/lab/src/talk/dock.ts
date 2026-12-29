import type { CapabilityDeclaration, ServiceCapability } from "@r2-t3/shared";
import { resolveService } from "./capabilities.ts";
import { serviceHint } from "./routing.ts";

function slot(label: string, vendor: string, capabilities: ServiceCapability[]) {
  const declaration: CapabilityDeclaration = {
    id: vendor + "-bot", vendor, connected: false, trust_tier: "scoped-action",
    capabilities, requires_human_approval: capabilities,
  };
  return { label, declaration };
}

export const slots = [
  slot("Spotify Bot", "spotify", ["music.play", "music.playlist"]),
  slot("Slack #r2-t3-board", "slack", ["message.send"]),
  slot("Notion Bot", "notion", ["message.send", "item.delete"]),
  slot("Food/Merchant Bots", "tacobell", ["food.order", "payment.spend"]),
];

export const approvalActions = ["purchase", "external_send", "git_push", "delete", "account_change"] as const;
const registry = JSON.stringify(slots.map(s => s.declaration));

export function inspectRoute(input: string) {
  const text = input.normalize("NFKC").trim();
  const { vendor, capability } = serviceHint(text);
  const key = vendor?.toLowerCase().replace(/[^a-z]/g, "");
  const match = slots.find(s => s.declaration.vendor === key);
  const actions = approvalActions.filter(action => {
    switch (action) {
      case "purchase": return /\b(order|buy|purchase|pay|checkout|spend|charge|reserve|delivery)\b/i.test(text);
      case "external_send": return !!match || /\b(send|post|email|message)\b/i.test(text);
      case "git_push": return /\bgit\s+push\b/i.test(text);
      case "delete": return /\b(delete|erase)\b/i.test(text);
      case "account_change": return /\b(account|password|subscription|billing)\b/i.test(text);
    }
  });
  const route = resolveService(registry, [], {
    vendor: key ?? "unknown", capability: capability ?? "unknown.action",
    target: "unselected", environment: "sandbox",
  });
  return { label: match?.label, capability, actions, status: route.kind };
}
