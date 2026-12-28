# R2-T3 architecture

R2-T3 is a standalone studio layer. T3 Code remains the control plane for coding agents. R2-T3 observes T3 through the public MCP surface and MCP Events, mixes in other bots, and presents a living lab with thumb-first computer controls. Coordination across bots is the intended capability. The hosted lab is a labeled simulator. Pair Up is a scripted demo.

R2-T3 does not fork or patch T3 Code.

The modeled efficiency case and 7-rung ladder live in [EFFICIENCY_CASE.md](./EFFICIENCY_CASE.md). The wire contract lives in [STUDIO_BUS_PROTOCOL.md](./STUDIO_BUS_PROTOCOL.md).

## System map

```
┌──────────────┐   MCP Events (poll / stream / webhook)   ┌─────────────┐
│   T3 Code    │ ───────────────────────────────────────► │ t3-adapter  │
│  /mcp tools  │   t3_thread_read (optional enrichment)   │  read-only  │
└──────────────┘                                          └──────┬──────┘
                                                                 │ studio events
┌──────────────┐   agent.state / agent.message / …               ▼
│ Grok Bot     │ ──────────────────────────────────────► ┌─────────────┐
│ Dot, Muse    │                                         │ studio-bus  │
│ Duet         │                                         │ state + SSE │
│ Skydive      │                                         │             │
│ Slack Radio  │                                         └──────┬──────┘
└──────────────┘                                                │
                                                                ▼
                                                         ┌─────────────┐
                                                         │ Living Lab  │
                                                         │ web (P1)    │
                                                         │ iOS (P2)    │
                                                         └─────────────┘
```

## Studio Bus

`packages/studio-bus` is the in-process event bus and living-lab store.

### Responsibilities

- Accept typed studio events from the simulator, the T3 adapter, and HTTP ingest.
- Normalize loosely shaped inbound payloads into the studio schema.
- Keep the current lab snapshot in memory.
- Fan events out over SSE (`GET /api/events`).
- Apply human actions: nudge, approval, computer control.

### HTTP surface

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Liveness, mode (`simulator` / `t3-live` / `t3-degraded`) |
| `GET` | `/api/state` | Full living-lab snapshot |
| `GET` | `/api/events` | SSE stream of studio events; first message is a `snapshot` |
| `POST` | `/api/ingest` | External bots publish a studio event |
| `POST` | `/api/agents/:id/nudge` | Mid-task voice/text redirect |
| `POST` | `/api/approvals/:id` | `{ "decision": "approve" \| "deny" }` |
| `POST` | `/api/computer/:stationId/control` | `{ "action": "pause" \| "takeover" \| "handback" \| "resume" }` |
| `POST` | `/api/webhooks/t3` | MCP Events webhook receiver |

### Simulator mode

When `T3_MCP_URL` is unset, the bus starts the built-in simulator. Agents walk the floor, speak, a T3 thread hits a milestone, and the Computer Control Rig requests an approval. The lab is demo-ready with no T3 install.

If `T3_MCP_URL` is set but the adapter cannot reach T3, the bus marks `t3-degraded` and leaves the last live snapshot stale. The simulator does not mix into live state.

## T3 MCP Events adapter

`packages/t3-adapter` is a read-only client of T3 Code.

### Transport

T3 Code serves MCP at `https://<environment-address>/mcp`. Outside clients authenticate with OAuth or a bearer token (`T3_MCP_TOKEN`).

MCP Events (`io.modelcontextprotocol/events`, SEP-3415) expose these milestone types:

| T3 event | Meaning |
| --- | --- |
| `thread.run_settled` | A turn ended |
| `thread.needs_input` | Question or approval waiting |
| `thread.input_resolved` | That wait ended |
| `thread.guest_request` / `thread.guest_request_resolved` | Guest share traffic |
| `pr.watch_wake` | Watched pull request changed |
| `workflow.run_started` / `workflow.needs_input` / `workflow.input_resolved` | Workflow run Q&A |
| `workflow.run_paused` / `workflow.run_resumed` / `workflow.run_ended` | Workflow lifecycle |

Delivery modes:

1. **Poll** — `events/poll` with a cursor. A `null` cursor means “start from now”.
2. **Stream** — `events/stream` SSE notifications.
3. **Webhook** — `events/subscribe` with an HTTPS callback, Standard Webhooks HMAC (`webhook-id`, `webhook-timestamp`, `webhook-signature`), and a verification challenge.

Phase 1 polls every milestone type on an interval. On boot, cursor gap, and reconnect it also lists threads with the read-only `t3_thread_list` tool. The webhook receiver fails closed without `T3_WEBHOOK_SECRET`, verifies HMAC, answers `verification` challenges, and maps deliveries onto the bus.

The adapter never calls `t3_thread_launch` or other mutating tools.

## Inter-bot message schema

Every participant publishes the same studio events.

### Agent kinds

| Kind | Role on the floor | Default model family |
| --- | --- | --- |
| `grok-bot` | Computer-use operator | `xai` |
| `dot` | Review and critique | `studio` |
| `muse` | Social-media gremlin on a pile of compute | `studio` |
| `duet` | Anthropic / Claude poet and quiet refactor | `anthropic` |
| `astra` | Floating chalkboard / quantum notes | `studio` |
| `skydive` | Computer-control specialist | `studio` |
| `t3-thread` | A live T3 Code thread | `openai` or `google` (and others as T3 adds providers) |
| `slack-bridge` | Squad radio | `squad` |

Every agent also carries `modelFamily`. The Living Lab uses that token for silhouette accent, family badge, and glyph. Phase 2 iOS must read the same field from `@r2-t3/shared`.

### Studio event types

```ts
type StudioEventType =
  | "agent.state"
  | "agent.message"
  | "thread.milestone"
  | "approval.requested"
  | "approval.resolved"
  | "computer.frame"
  | "computer.control";
```

Envelope:

```json
{
  "id": "evt_…",
  "type": "agent.state",
  "at": "2026-12-28T01:00:00.000Z",
  "source": "simulator",
  "payload": { }
}
```

Inbound ingest may omit `id` / `at`; the bus fills them. Unknown types are rejected.

### Mapping T3 → studio

| T3 milestone | Studio events |
| --- | --- |
| any milestone | `thread.milestone` |
| `thread.run_settled` | `agent.state` for the matching `t3-thread` (working → idle or blocked) |
| `thread.needs_input` (`kind: approval`) | `approval.requested` + agent `waiting` |
| `thread.needs_input` (`kind: user_input`) | agent `waiting` at Review Desk |
| `thread.input_resolved` | `approval.resolved` when an approval was pending |
| `workflow.needs_input` | `approval.requested` |
| `workflow.run_ended` | `thread.milestone` + agent idle |

## Living Lab state model

`LabState` is the snapshot the UI renders:

- `mode` — `simulator` | `t3-live` | `t3-degraded`
- `stations` — Code Bench, Review Desk, Build Bay, Computer Control Rig, Slack Radio
- `agents` — position, status badge, speech bubble, optional computer occupancy
- `messages` — recent feed
- `milestones` — T3 / workflow ticker
- `approvals` — gated cards
- `computers` — rig mode, last frame, last nudge

The web lab subscribes to SSE and applies events onto this snapshot. The Phase 2 Expo app will consume the same `LabState` and event union from `@r2-t3/shared`.

## Holon + Model-Family Art Direction

R2-T3 is the lab’s R2-D2: one integrated holon. Floor, stations, typography, sheets, and computer controls share a single machined-instrument language — graphite plates, hairline borders, tabular IBM Plex telemetry, brass/amber line work, and a quiet aurora edge. Origin stamp: Built in Alaska · 64.8°N. New screens must look like they belong to this instrument, not a collage of borrowed bot UIs.

Inside that holon, every bot and model family is recognizable at a glance. Differentiation lives on the agent, never on the chrome:

| Family / bot | Silhouette | Accent | Badge / glyph | Motion |
| --- | --- | --- | --- | --- |
| **Duet** (`duet`, Anthropic / Claude) | Chunky little clomper: block torso, thick feet, ochre face plate | Terracotta / ochre `#d4784a` | `Claude` / `A` | Jaunty idle rock; alternating clomp while walking |
| **Muse** | Gremlin with a phone | Studio magenta `#e25b8a` | `Studio` | Restless scroll tick |
| **Grok Bot** | Angular chassis, weld spark | Monochrome `#d7dde6` + electric `#7ee0ff` | `xAI` / `X` | Crisp telemetry blink; spark while welding |
| **Dot** | Sharp diamond, axis ticks | Minimal teal `#7ec8c0` | `Studio` | Precise, almost still |
| **Astra** | Chalkboard with orbiting mote | Chalk `#c9b48a` | `Studio` | Float + orbit |
| **T3 · Codex / OpenAI** | Rounded work-tile | OpenAI green `#10a37f` | `Codex` / `Cx` | Steady glide |
| **Neon · Gemini / Google** | Hex work-tile with stray parts | Gemini blue `#8ab4f8` | `Gemini` / `Ne` | Inexplicable assembly bob |
| **Skydive** | Faceted rig specialist | Amber `#d7a441` | `Studio` | Light hover |
| **Slack Radio** | Radio brick | Squad green `#7d9a62` | `Squad` | Small antenna rock |

Rules for contributors and the Phase 2 iOS app:

1. Keep stations, type, sheets, and controls identical across families.
2. Identify a bot by silhouette first, then accent, then family badge.
3. T3 threads always show a model-family marker (`modelFamily` + glyph). Do not paint every T3 thread the same gray.
4. Walk/idle personality is family-specific; status badges stay the shared holon treatment.
5. Do not import vendor logos or trade dress. Use the tokens and glyphs above.

## Thumb-first R2-T3 Computer Controls

Tapping the Computer Control Rig, or a computer-use agent (`grok-bot`, `skydive`), opens a bottom sheet:

1. **Screen peek** — latest `computer.frame` (simulated terminal/browser in demo mode).
2. **Pause** — freeze the occupant; mode `paused`.
3. **Take Over** — human owns the machine for login / 2FA / manual steps; mode `taken-over`.
4. **Hand Back** — return control; mode `running`.
5. **Nudge** — text or voice redirect without aborting the run (`POST /api/agents/:id/nudge`).
6. **Approval cards** — Approve / Deny for sensitive clicks and commands.

Control transitions:

| From | Action | To |
| --- | --- | --- |
| `running` | `pause` | `paused` |
| `running` or `paused` | `takeover` | `taken-over` |
| `taken-over` | `handback` | `running` |
| `paused` | `resume` | `running` |

Illegal transitions return `409`. Approvals resolve once; a second decision returns `409`.

## Trust and safety

- T3 event payloads are untrusted, same as tool results.
- The adapter is read-only in Phase 1.
- Computer takeover is a human action on the R2-T3 bus. It does not silently grant T3 Full access.
- Webhook verification uses Standard Webhooks HMAC and rejects stale timestamps.
