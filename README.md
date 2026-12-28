# R2-T3

**Built in Alaska · 64.8°N**

Up here the winter dark is long, the cold punishes waste, and a machine earns its
place by running when nobody is watching. R2-T3 is an open-source layer on top of
T3 Code. The intended capability is one event bus and one living lab floor, so a
crew can coordinate and a human is asked only when a decision matters. The hosted
Living Lab is a labeled simulator, not a live bot fleet.

**10-second overview.** Studio Bus normalizes events. The T3 adapter reads MCP Events. The Living Lab shows a floor and thumb controls. Pair Up is a scripted demo. Efficiency figures are modeled, not measured.

*We built the thing using the thing.* — J Logan K

- Living Lab: [https://living-lab.apps.grok.bot](https://living-lab.apps.grok.bot)
- Project: [https://r2-t3.apps.grok.bot](https://r2-t3.apps.grok.bot)
- Efficiency case: [docs/EFFICIENCY_CASE.md](./docs/EFFICIENCY_CASE.md)
- Architecture: [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)
- Studio Bus protocol: [docs/STUDIO_BUS_PROTOCOL.md](./docs/STUDIO_BUS_PROTOCOL.md)
- Custom agent example: [examples/custom-agent-adapter.ts](./examples/custom-agent-adapter.ts)
- Security: [SECURITY.md](./SECURITY.md)
- Contributing: [CONTRIBUTING.md](./CONTRIBUTING.md)
- License: [LICENSE](./LICENSE)
- Sprint notes: [docs/CHANGELOG.md](./docs/CHANGELOG.md)

R2-T3 never forks or patches T3 Code. It talks over the public `/mcp` surface and MCP Events. It is unofficial and is not affiliated with or endorsed by T3 Tools, Inc.

## Ladder of Leverage

Each Mermaid arrow names the bottleneck removed by the rung it leads into. The ASCII table is the same ladder.

```mermaid
flowchart BT
    R1["1. MacBook + iPhone<br/>interface"]
    R2["2. T3 Code<br/>threads, worktrees, diffs, MCP Events"]
    R3["3. Linux boxes<br/>headless 24/7 compute"]
    R4["4. Tailscale<br/>private encrypted mesh"]
    R5["5. Fleet Manager<br/>machines + model quotas"]
    R6["6. Always-on cloud bots<br/>Dot, Muse, Duet, Grok Bot"]

    R1 -->|"Rung 2 removes: one serial thread"| R2
    R2 -->|"Rung 3 removes: laptop heat, RAM, and lid"| R3
    R3 -->|"Rung 4 removes: network location"| R4
    R4 -->|"Rung 5 removes: human as scheduler"| R5
    R5 -->|"Rung 6 removes: no coverage while you're away"| R6

    subgraph R7["7. R2-T3: one holon"]
        ADAPTER["T3 Adapter<br/>read-only"]
        BUS["Studio Bus"]
        LAB["Living Lab<br/>iPhone PWA, controls, Liora"]
        ADAPTER --> BUS
        BUS --> LAB
    end

    R2 -.->|"MCP Events"| ADAPTER
    R6 -->|"Rung 7 removes: human as message bus"| BUS
    LAB <-->|"only when it matters"| HUMAN(["You"])
```

```text
+---+---------------------------+--------------------------------+
| # | LAYER                     | BOTTLENECK REMOVED             |
+---+---------------------------+--------------------------------+
| 7 | R2-T3                     | human as message bus           |
| 6 | Always-on cloud bots      | no coverage while you're away  |
| 5 | Fleet Manager             | human as scheduler             |
| 4 | Tailscale                 | network location               |
| 3 | Linux boxes               | laptop heat, RAM, and lid      |
| 2 | T3 Code                   | one serial thread              |
| 1 | MacBook + iPhone          | (baseline)                     |
+---+---------------------------+--------------------------------+

Inside rung 7:

T3 Code --MCP Events--> T3 Adapter (read-only) --+
                                                 +--> Studio Bus --> Living Lab <--> You
Dot, Muse, Duet, Grok Bot -----------------------+
```

## Modeled efficiency

**Modeled, not measured.** These are estimates, not benchmarks. Leverage is verified agent-hours per hour of human attention, relative to serial chat:

```text
M = [ (24 × streams × duty cycle × yield) / attention hours ] / 0.8
```

| Rung | Active Parallel Streams | Duty Cycle (% of 24h) | Human Babysitting Tax | Bottleneck Removed | Effective Leverage Multiplier |
|---|---:|---:|---|---|---:|
| 1. MacBook + iPhone | 1 | 12.5% | 3.0 h/day (75 min per verified agent-hour) | Baseline | **1.0×** |
| 2. + T3 Code | 3 | 12.5% | 3.0 h/day (26.7 min) | One serial thread | **2.8×** |
| 3. + Linux boxes | 4 | 20% | 3.5 h/day (16.8 min) | Laptop heat, memory, and lid | **4.5×** |
| 4. + Tailscale | 4 | 30% | 3.5 h/day (11.2 min) | Network location | **6.7×** |
| 5. + Fleet Manager | 4 | 50% | 3.25 h/day (6.8 min) | Human as scheduler | **11.1×** |
| 6. + Always-on cloud bots | 5 | 70% | 4.5 h/day (6.4 min) | No coverage while you're away | **11.7×** |
| 7. R2-T3 | 5 | 80% | 2.5 h/day (2.8 min) | Human as message bus | **26.4× modeled, not measured** |

Rung 6 → Rung 7 is a **2.3×** jump with **zero new streams**. R2-T3 replaces 15 human-mediated pairs (`6 × 5 / 2`) with 6 bus connections. Assumed yield by rung: 0.80, 0.75, 0.65, 0.65, 0.60, 0.50, 0.55. Halve the duty cycle, double the attention, and cut Rung 7's yield to 0.25 all at once, and the model still gives 3.0×.

Full Amdahl's Law, Little's Law, and the stress-test audit: [docs/EFFICIENCY_CASE.md](./docs/EFFICIENCY_CASE.md).

## Seven rungs

1. **MacBook + iPhone · 1.0×.** One serial chat. The lid closes and the work stops.
2. **T3 Code · 2.8×.** Threads, worktrees, and diffs. Still one laptop, still sleeps when closed.
3. **Linux boxes · 4.5×.** Headless compute. Job lifetime is no longer tied to the lid.
4. **Tailscale · 6.7×.** Every machine is one hop away. Location drops out of the design.
5. **Fleet Manager · 11.1×.** Machines and model quotas get scheduled without a human dispatcher.
6. **Always-on cloud bots · 11.7×.** Coverage while you are away. Attention peaks because you become the message bus.
7. **R2-T3 · 26.4× modeled, not measured.** Same streams, one bus. Approvals, takeovers, 2FA, and taste stay with you.

Stop on any rung. The full walkthrough is in [docs/EFFICIENCY_CASE.md](./docs/EFFICIENCY_CASE.md).

## Quick Start

R2-T3 sits on top of T3 Code, so have T3 Code running first.

```bash
git clone https://github.com/JuneauBeanLogan/r2-t3.git
cd r2-t3
pnpm install
pnpm dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). With `T3_MCP_URL` unset, the simulator drives the floor. **Demo Burst** runs a 15-second sequence and opens the Computer Control Rig. The Studio Bus binds to localhost and fails closed unless `STUDIO_BUS_TOKEN` or scoped read/write tokens are set. `pnpm dev` generates a local token and the Vite proxy injects it.

To follow a real T3 Code environment:

```bash
export T3_MCP_URL="https://<environment-address>/mcp"
export T3_MCP_TOKEN="<bearer-token>"
pnpm dev
```

Webhook receiver: set `T3_WEBHOOK_SECRET` (`whsec_…`) and point T3 at `POST /api/webhooks/t3`.

You do not need the whole ladder on day one. Start with the rung you are on.

| Command | What it does |
| --- | --- |
| `pnpm dev` | Studio Bus on `:8787` and Living Lab on `:5173` |
| `pnpm test` | Unit tests for event normalization, approvals/controls, and T3 mapping |
| `pnpm typecheck` | TypeScript across the workspace |
| `pnpm build` | Production build of packages and the lab |
| `pnpm run doctor` | Read-only preflight for Node, pnpm, T3 reachability, and token presence. Use `pnpm run doctor -- --json` for machine output |

## Why Star This

- **It targets the real bottleneck.** More agents do not help when a human relays every
  message. R2-T3 replaces the relay with a bus.
- **It respects the foundation.** T3 Code does the coding work. The adapter is read-only.
- **It fits in one hand.** Pause, Take Over, Hand Back, Nudge, Approve.
- **It shows its math.** Every efficiency figure is a labeled model you can rerun and
  argue with.
- **It has a soul.** Aerospace engineers, a terracotta poet, a quantum mind, an
  inexplicable wunderkind, and one gremlin, all aboard the same droid.

Star it if you want your machines working through the night and your attention back
in the morning.

---

**Built in Alaska · 64.8°N**
Made in the long dark by **J Logan K**, for machines that keep running when nobody
is watching.

*We built the thing using the thing.*

[MIT](./LICENSE). T3 Code remains under its own MIT license and trademark policy.
