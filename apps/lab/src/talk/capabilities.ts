import type {
  Capability, CapabilityDeclaration, CapabilityManifest, ServiceCapability, ServiceGrant, ServiceRequest, StudioCapability,
} from "@r2-t3/shared";
import { BOT_IDS, PROFILES, type BotId } from "../bots.ts";

/** Connected here means the local rehearsal can play that role. No service adapters ship enabled. */
const SKILLS: Record<BotId, StudioCapability> = {
  dot: "studio.plan", claude: "studio.review", muse: "studio.design", grokbot: "studio.build",
};

const SIMULATOR_PROVIDERS: readonly CapabilityManifest[] = BOT_IDS.map<CapabilityManifest>((id) => ({
  id: PROFILES[id].agentId,
  vendor: "simulator",
  trustTier: "simulator",
  connected: true,
  capabilities: ["studio.assign", SKILLS[id]],
  requiresHumanApproval: [],
}));

export type Route =
  | { kind: "unavailable" | "ambiguous" }
  | { kind: "review" | "simulate"; providerId: string };

/** Candidate matching only. External records go through resolveService before a review is possible. */
export function routeCapability(
  providers: readonly CapabilityManifest[], vendor: string, capability: Capability, target?: string,
): Route {
  if (!vendor.trim() || (target !== undefined && !target.trim())) return { kind: "unavailable" };
  const local = capability.startsWith("studio.");
  if (local !== (vendor === "simulator")) return { kind: "unavailable" };
  const matches = providers.filter((provider) =>
    provider.connected === true && provider.id.trim() && provider.vendor === vendor &&
    (target === undefined || provider.id === target) &&
    provider.capabilities.includes(capability) &&
    (local ? provider.trustTier === "simulator" && SIMULATOR_PROVIDERS.some((seat) =>
      seat.id === provider.id && seat.capabilities.includes(capability))
      : provider.trustTier === "scoped-action" || (provider.trustTier === "read-only" && provider.readCapabilities?.includes(capability))),
  );
  if (!matches.length) return { kind: "unavailable" };
  const match = matches[0]!;
  if (matches.length !== 1 || providers.filter((p) => p.id === match.id).length !== 1) return { kind: "ambiguous" };
  const review = !local || match.requiresHumanApproval.includes(capability);
  // Only the closed, in-process seat objects can rehearse. A copied record has no identity.
  if (!review && !SIMULATOR_PROVIDERS.includes(match)) return { kind: "unavailable" };
  return { kind: review ? "review" : "simulate", providerId: match.id };
}

export function simulatorOwner(skill: StudioCapability, target?: BotId): BotId | undefined {
  const result = routeCapability(SIMULATOR_PROVIDERS, "simulator", skill, target && PROFILES[target].agentId);
  if (result.kind !== "simulate") return undefined;
  return BOT_IDS.find((bot) => PROFILES[bot].agentId === result.providerId);
}

const KEY = /^[a-z][a-z0-9-]{0,63}$/;
const SERVICE = /^[a-z][a-z0-9-]{0,63}\.[a-z][a-z0-9-]{0,63}$/;
const key = (x: unknown): x is string => typeof x === "string" && KEY.test(x);
const service = (x: unknown): x is ServiceCapability =>
  typeof x === "string" && SERVICE.test(x) && !x.startsWith("studio.");
const list = (x: unknown): x is ServiceCapability[] =>
  Array.isArray(x) && x.length <= 64 && x.every(service) && new Set(x).size === x.length;

function declaration(value: unknown): value is CapabilityDeclaration {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  const caps = row.capabilities;
  return Object.keys(row).length === 6 && key(row.id) && key(row.vendor) &&
    row.vendor !== "simulator" && !SIMULATOR_PROVIDERS.some((seat) => seat.id === row.id) &&
    (row.trust_tier === "read-only" || row.trust_tier === "scoped-action") &&
    typeof row.connected === "boolean" && list(caps) && caps.length > 0 &&
    list(row.requires_human_approval) && row.requires_human_approval.every((item) => caps.includes(item));
}

type ServiceDecision =
  | { kind: "unavailable" | "ambiguous" }
  | (ServiceRequest & { kind: "review"; providerId: string; requiresHumanApproval: true });

/** Pure, offline policy intersection. Never takes a callback, URL, token or executable from a declaration. */
export function resolveService(raw: string, grants: readonly ServiceGrant[], request: ServiceRequest): ServiceDecision {
  const deny = { kind: "unavailable" } as const;
  const { vendor, capability, target, environment, providerId } = request;
  if (!key(vendor) || vendor === "simulator" || !service(capability) || !key(target) || !key(environment) ||
      (providerId !== undefined && !key(providerId)) || raw.length > 65_536) return deny;
  let rows: unknown;
  try { rows = JSON.parse(raw); } catch { return deny; }
  if (!Array.isArray(rows) || rows.length > 128 || !rows.every(declaration)) return deny;
  if (new Set(rows.map((row) => row.id)).size !== rows.length) return { kind: "ambiguous" };

  const candidates: CapabilityManifest[] = [];
  for (const row of rows) {
    if (!row.connected || row.vendor !== vendor || (providerId !== undefined && row.id !== providerId) ||
        !row.capabilities.includes(capability)) continue;
    const policy = grants.filter((g) => g.providerId === row.id && g.vendor === vendor &&
      g.capability === capability && g.target === target && g.environment === environment);
    if (policy.length > 1) return { kind: "ambiguous" };
    const grant = policy[0];
    if (!grant || grant.connected !== true || (grant.access !== "read" && grant.access !== "action") ||
        (grant.access === "action" && row.trust_tier !== "scoped-action")) continue;
    candidates.push({
      id: row.id, vendor, trustTier: row.trust_tier, connected: true,
      capabilities: [capability], readCapabilities: grant.access === "read" ? [capability] : [],
      requiresHumanApproval: [capability],
    });
  }
  const match = routeCapability(candidates, vendor, capability, providerId);
  if (match.kind === "ambiguous") return { kind: "ambiguous" };
  if (match.kind !== "review") return deny;
  return { kind: "review", providerId: match.providerId, vendor, capability, target, environment, requiresHumanApproval: true };
}
