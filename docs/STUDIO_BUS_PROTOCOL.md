# Studio Bus protocol

Peer reference for the typed event bus. The hosted Living Lab is a labeled simulator. Live T3 credentials stay off public demos.

## Envelope

Every bus event is a `StudioEvent`:

```ts
{
  id: string;
  type: StudioEventType;
  at: string; // ISO-8601
  source: AgentKind | "studio-bus" | "t3-adapter" | "simulator";
  payload: StudioEventPayload[type];
}
```

Types: `agent.state`, `agent.message`, `thread.milestone`, `approval.requested`, `approval.resolved`, `computer.frame`, `computer.control`, `fleet.rebalanced`.

`POST /api/ingest` accepts a partial envelope. The bus fills `id` and `at` when omitted, then normalizes the payload. Replaying the same `id` is a no-op.

## Auth and bind

- Default bind is `127.0.0.1`.
- Reads need `Authorization: Bearer <STUDIO_BUS_READ_TOKEN>` or the write/combined token.
- Writes need `STUDIO_BUS_WRITE_TOKEN` or `STUDIO_BUS_TOKEN`. A read token on a write route returns 403.
- If no token is configured, live reads and writes fail closed with 401.
- CORS allows only `STUDIO_BUS_ORIGINS`. Foreign preflights return 403.
- Public `/api/state` and SSE payloads redact thread, project, and workflow IDs.

`GET /api/health` is unauthenticated and returns `{ ok, mode, updatedAt }`.

## REST

| Method | Path | Scope | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/health` | public | Liveness |
| `GET` | `/api/state` | read | Redacted lab snapshot |
| `GET` | `/api/events` | read | SSE stream |
| `POST` | `/api/ingest` | write | Publish a studio event |
| `POST` | `/api/agents/:id/nudge` | write | `{ text, channel }` |
| `POST` | `/api/approvals/:id` | write | `{ decision: "approve" \| "deny" }` |
| `POST` | `/api/computer/:stationId/control` | write | `{ action }` |
| `POST` | `/api/webhooks/t3` | HMAC | T3 webhook ingress |
| `POST` | `/api/demo/burst` | write | Simulator only |
| `POST` | `/api/mission/chain` | write | Simulator only |
| `POST` | `/api/fleet/rebalance` | write | Simulator only |

## SSE

`GET /api/events` sends:

1. `event: snapshot` with the redacted `LabState`
2. any events after `Last-Event-ID`, if that header is present
3. live `event: studio` frames

Each studio frame carries `id: <event.id>` so EventSource can resume. Clients should ignore a repeated `id`. If `Last-Event-ID` is unknown, the bus replays its in-memory tail. Durable event-ID dedupe still applies across process restarts.

```
id: evt_123
event: studio
data: {"event":{...},"state":{...}}
```

## T3 adapter

`packages/t3-adapter` is read-only. It polls MCP Events, lists threads with `t3_thread_list` on boot, cursor gap, and reconnect, and maps milestones onto the bus. IDs are scoped by environment. Expiry, cancellation, and neutral resolution never become approval. The adapter does not call `t3_thread_launch`, `t3_thread_send`, or `t3_thread_read`.

See [examples/custom-agent-adapter.ts](../examples/custom-agent-adapter.ts) for a write-token ingest plus read-token SSE subscribe.
