import { describe, expect, it } from "vitest";
import { rehearse } from "./rehearse.ts";
import { NO_EDITS, ordersFor, passedOn, sketch } from "./whiteboard.ts";

const original = "Muse review the homepage. Dot review the report.";
const correction = "Dot review the report.";

async function replay(seed: number) {
  // Vary whether dictation changes before review and what happens between recipients.
  let state = seed;
  const next = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0);
  const faults = ["none", "reject", "reconnect", "reject-reconnect"] as const;
  const fault = faults[next() % faults.length]!;
  const changed = (next() & 256) !== 0;
  const first = sketch(original)!.jobs[0]!;
  const once = passedOn(NO_EDITS, first);
  const edits = passedOn(once, sketch(original, null, once)!.jobs[0]!);
  const draft = sketch(changed ? correction : original, null, edits)!;
  const orders = ordersFor(draft);
  let generation = 1;
  const attempts: string[] = [];
  const result = await rehearse(orders, () => generation === 1, async (order) => {
    attempts.push(order.bot);
    await Promise.resolve();
    if (attempts.length === 1) {
      if (fault.includes("reconnect")) generation++;
      if (fault.includes("reject")) throw new Error("offline fixture");
    }
  });
  return { fault, changed, attempts, sent: result.sent.map((order) => order.bot),
    missed: result.missed.map(({ item }) => item.bot) };
}

describe("board and simulator interleavings", () => {
  it("replays corrections, failed recipients and reconnects from deterministic seeds", async () => {
    const coverage = new Set<string>();
    for (let seed = 1; seed <= 64; seed++) {
      const result = await replay(seed);
      expect(await replay(seed)).toEqual(result);
      coverage.add(result.fault + "-" + result.changed);
      if (result.changed) {
        expect([result.attempts, result.sent, result.missed]).toEqual([[], [], []]);
        continue;
      }
      const first = result.fault.includes("reject") ? [] : ["claude"];
      const rest = result.fault.includes("reconnect") ? [] : ["dot"];
      expect(result.attempts).toEqual(["claude", ...rest]);
      expect(result.sent).toEqual([...first, ...rest]);
      expect([...result.sent, ...result.missed].sort()).toEqual(["claude", "dot"]);
    }
    expect(coverage.size).toBe(8);
  });

  it("refuses a stale submission before the first recipient", async () => {
    const calls: string[] = [];
    const result = await rehearse(ordersFor(sketch(original)!), () => false, async (order) => { calls.push(order.bot); });
    expect(calls).toEqual([]);
    expect(result.sent).toEqual([]);
    expect(result.missed).toHaveLength(2);
  });
});
