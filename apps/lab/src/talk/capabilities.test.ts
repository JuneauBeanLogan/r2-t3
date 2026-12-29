import { describe, expect, it } from "vitest";
import type { CapabilityDeclaration, ServiceGrant, ServiceRequest } from "@r2-t3/shared";
import { resolveService, routeCapability } from "./capabilities.ts";

const provider: CapabilityDeclaration = {
  id: "archive-one", vendor: "archive", capabilities: ["archive.lookup", "archive.move"],
  trust_tier: "read-only", requires_human_approval: [], connected: true,
};
const request: ServiceRequest = {
  vendor: "archive", capability: "archive.lookup", target: "shelf-one", environment: "fixture",
};
const grant: ServiceGrant = {
  ...request, providerId: provider.id, access: "read", connected: true,
};
const raw = JSON.stringify([provider]);
const decide = (change: Partial<CapabilityDeclaration>) =>
  resolveService(JSON.stringify([{ ...provider, ...change }]), [grant], request);

describe("company capability registry", () => {
  it("matches a new vendor by data and binds review to the exact request", () => {
    expect(resolveService(raw, [grant], request)).toEqual({
      kind: "review", ...request, providerId: provider.id, requiresHumanApproval: true,
    });
    expect(decide({ requires_human_approval: ["archive.lookup"] }).kind).toBe("review");
    expect(resolveService(raw, [], request).kind).toBe("unavailable");
    for (const key of ["vendor", "environment", "target", "providerId", "capability"] as const) {
      expect(resolveService(raw, [grant], { ...request, [key]: "other.place" }).kind).toBe("unavailable");
      expect(resolveService(raw, [{ ...grant, [key]: "other.place" }], request).kind).toBe("unavailable");
    }
  });

  it("rejects stale access, broad capabilities and one party expanding its own role", () => {
    expect(decide({ connected: false }).kind).toBe("unavailable");
    expect(resolveService(raw, [{ ...grant, connected: false }], request).kind).toBe("unavailable");
    expect(resolveService(raw, [{ ...grant, access: "action" }], request).kind).toBe("unavailable");
    expect(decide({ capabilities: ["archive.move"] }).kind).toBe("unavailable");
    expect(decide({ requires_human_approval: ["other.action"] }).kind).toBe("unavailable");
    expect(decide({ capabilities: ["archive.lookup", "studio.assign"] }).kind).toBe("unavailable");
    const move: ServiceRequest = { ...request, capability: "archive.move" };
    const grants: ServiceGrant[] = [{ ...grant, ...move, access: "action" }];
    expect(resolveService(raw, grants, move).kind).toBe("unavailable");
    const action = JSON.stringify([{ ...provider, trust_tier: "scoped-action" }]);
    expect(resolveService(action, grants, move).kind).toBe("review");
    expect(resolveService(action, [grant], move).kind).toBe("unavailable");
  });

  it("refuses malformed, duplicated and conflicting records without a fallback", () => {
    for (const entry of [null, [], {}, { ...provider, dispatch: "run" }, { ...provider, connected: "yes" },
      { ...provider, id: "dot" }, { ...provider, vendor: "simulator" }, { ...provider, trust_tier: "simulator" },
      { ...provider, capabilities: ["archive.*"] }, { ...provider, capabilities: ["archive.lookup", "archive.lookup"] },
      { ...provider, capabilities: ["archive.lookup", "studio.build"] }]) {
      expect(resolveService(JSON.stringify([entry]), [grant], request).kind).toBe("unavailable");
    }
    expect(resolveService("bad json", [grant], request).kind).toBe("unavailable");
    expect(resolveService(raw, [grant, grant], request).kind).toBe("ambiguous");
    expect(resolveService(JSON.stringify([provider, { ...provider, connected: false }]), [grant], request).kind).toBe("ambiguous");
    const second = { ...provider, id: "archive-two" };
    const both = JSON.stringify([second, provider]);
    const grants = [grant, { ...grant, providerId: second.id }];
    expect(resolveService(both, grants, request).kind).toBe("ambiguous");
    expect(resolveService(both, grants, { ...request, providerId: second.id })).toMatchObject({
      kind: "review", providerId: second.id,
    });
  });

  it("does not let a fabricated studio role turn a declaration into an assignment", () => {
    for (const id of ["imposter", "dot"]) expect(routeCapability([{
      id, vendor: "simulator", trustTier: "simulator", connected: true,
      capabilities: ["studio.assign"], requiresHumanApproval: [],
    }], "simulator", "studio.assign").kind).toBe("unavailable");
  });
});
