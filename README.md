# R2-T3

Standalone open-source studio layer on top of [T3 Code](https://github.com/pingdotgg/t3code) (MIT). R2-T3 never forks or patches T3 Code core. It talks to T3 Code over the public `/mcp` surface (`t3_thread_launch`, `t3_thread_read`, …) and **MCP Events** (poll, stream, HTTPS webhooks) for thread and workflow milestones.

R2-T3 is unofficial and is not affiliated with or endorsed by T3 Tools, Inc.

## What you get in Phase 1

- **Studio Bus** — typed event bus and in-memory living-lab state. Normalizes T3 threads and external bots (`grok-bot`, `dot`, `muse`, `duet`, `astra`, `skydive`, `t3-thread`, `slack-bridge`).
- **T3 MCP Events adapter** — read-only poller and webhook receiver. Maps T3 milestones onto studio events. Falls back to the simulator when `T3_MCP_URL` is unset or unreachable.
- **Living Lab** — mobile-first web UI with a 2D studio floor, agent avatars, and thumb-first **R2-T3 Computer Controls**.

## Architecture

```mermaid
flowchart LR
  subgraph External
    T3["T3 Code /mcp + MCP Events"]
    Bots["Grok Bot / Duet / Astra / Neon / Muse / Dot"]
  end
  Adapter["t3-adapter\nread-only poll + webhook"]
  Bus["studio-bus\nstate + REST + SSE"]
  Lab["apps/lab\nLiving Lab UI"]
  T3 --> Adapter --> Bus
  Bots --> Bus
  Bus --> Lab
```

```
 T3 Code ──MCP Events──► t3-adapter ──studio events──► studio-bus ──SSE──► Living Lab
   ▲                                                      │
   │                                                      ├── /api/state
   └── public /mcp only (no T3 core patches)              ├── /api/agents/:id/nudge
                                                          ├── /api/approvals/:id
                                                          └── /api/computer/:stationId/control
```

## 60-second quickstart

```bash
pnpm install
pnpm dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). With `T3_MCP_URL` unset, the simulator brings the floor alive: agents walk stations, chat, hit a milestone, and request a computer-control approval.

On an iPhone, open the same URL, optionally Add to Home Screen, then tap **Demo Burst** for a 15-second showcase that ends on the Computer Control Rig so you can Pause, Take Over, Voice Nudge, and Approve.

To follow a real T3 Code environment:

```bash
export T3_MCP_URL="https://<environment-address>/mcp"
export T3_MCP_TOKEN="<bearer-token>"
pnpm dev
```

Optional webhook receiver: set `T3_WEBHOOK_SECRET` (`whsec_…`) and point T3 at `POST /api/webhooks/t3`.

## Scripts

| Command | What it does |
| --- | --- |
| `pnpm dev` | Studio Bus on `:8787` and Living Lab on `:5173` |
| `pnpm test` | Unit tests for event normalization, approvals/controls, and T3 mapping |
| `pnpm typecheck` | TypeScript across the workspace |
| `pnpm build` | Production build of packages and the lab |

## Roadmap

1. **Phase 1 (this repo)** — Studio Bus, read-only T3 MCP Events adapter, Living Lab web UI, thumb-first computer controls.
2. **Phase 2** — Expo / React Native iOS Living Lab sharing `@r2-t3/shared` state and types.
3. **Phase 3** — Slack squad bridge, multi-machine fleet, and live computer-frame ingest.

See [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) and [docs/ROADMAP.md](./docs/ROADMAP.md).

## License

[MIT](./LICENSE). T3 Code remains under its own MIT license and trademark policy.
