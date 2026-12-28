import { describe, expect, it } from "vitest";
import { mapOccurrence } from "../src/map.ts";

describe("snapshot reconciliation mapping", () => {
  it("maps a boot occurrence into scoped events instead of dropping it", () => {
    const events = mapOccurrence(
      {
        eventId: "evt_boot",
        name: "thread.needs_input",
        timestamp: "2026-12-28T00:00:00.000Z",
        data: {
          id: "thread.needs_input:boot",
          type: "thread.needs_input",
          occurredAt: "2026-12-28T00:00:00.000Z",
          threadId: "thread:boot",
          requestId: "req-boot",
          runId: "run-boot",
          kind: "approval",
        },
      },
      { environmentId: "env-live" },
    );
    expect(events.some((event) => event.type === "approval.requested")).toBe(true);
    expect(events[0]?.id.startsWith("env-live:")).toBe(true);
  });
});
