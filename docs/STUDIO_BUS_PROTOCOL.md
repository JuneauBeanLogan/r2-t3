# Studio Bus protocol

The [server](../packages/studio-bus/src/server.ts) listens on `127.0.0.1:8787` by default. See [architecture](./ARCHITECTURE.md) for what each mode means and how T3 state is recovered.

## Access

Send `Authorization: Bearer <token>` to the bus. `STUDIO_BUS_READ_TOKEN` grants reads and `STUDIO_BUS_WRITE_TOKEN` grants both scopes. `STUDIO_BUS_TOKEN` supplies either missing token. Protected routes reject requests when no token is configured. The local dev proxy adds credentials for the browser. Direct SSE clients can use `fetch` with headers.

Requests with an `Origin` must match `STUDIO_BUS_ORIGINS`, a comma-separated list defaulting to `http://127.0.0.1:5173` and `http://localhost:5173`. Send JSON objects for routes with a body. The body limit is 256 KiB, including webhooks.

## Routes

| Request | Access | Response |
| --- | --- | --- |
| `GET /api/health` | Public | `{ ok, mode, updatedAt }`. Liveness only. Check `mode` for T3 status. |
| `GET /api/state` | Read | Current redacted `LabState` |
| `GET /api/events` | Read | [Server-sent events](#server-sent-events) |
| `POST /api/ingest` | Write | `202` with normalized `{ event, state }` |
| `POST /api/webhooks/t3` | Signature | [T3 delivery acknowledgment](#signed-t3-webhooks) |

The following POST routes require write access and `simulator` mode. Both T3 modes return `409` for these controls.

| Path | JSON fields or action |
| --- | --- |
| `/api/agents/:id/nudge` | `text` and optional `channel` (`text` or `voice`) |
| `/api/approvals/:id` | `decision` of `approve` or `deny`, once per pending request |
| `/api/computer/:stationId/control` | `action` of `pause`, `resume`, `takeover` or `handback`. Take over a running or paused rig. Handback resumes it. |
| `/api/demo/burst` | Start a demo burst (`202`) |
| `/api/mission/chain` | Run a scripted mission (`202`) |
| `/api/fleet/rebalance` | `nodeId` |

Errors return `{ error }`. Expect `400` for invalid input, `401` for missing or invalid credentials, `403` for disallowed origin, insufficient scope or reserved identity, `404` for an unknown resource, `409` for an invalid transition or read-only operation and `413` for an oversized body.

## Publishing events

For example, send this [shared event](../packages/shared/src/types.ts) to `POST /api/ingest`.

```json
{
  "id": "build_42_finished",
  "type": "agent.message",
  "source": "studio-bus",
  "payload": { "agentId": "build-bot", "from": "Build", "text": "Tests passed." }
}
```

The bus supplies missing `id` and `at` fields. Use a stable ID for retries, with 1–512 printable ASCII characters and no surrounding spaces. Supply `at` as ISO 8601 with a time zone. A repeated ID causes no state change or new broadcast, even after restart.

- `t3-adapter`, `t3-` event IDs and list snapshots are reserved. Send operator nudges through their dedicated route.
- In either T3 mode, independent producers may publish only `agent.state` and `agent.message` for their own agents. Omit `threadId` and avoid `t3-` agent IDs, `t3-thread` identities and the `simulator` source.
- Only T3 thread snapshots may include a `modelLine` in `agent.state`. It must match `modelFamily` according to [the shared contract](../packages/shared/src/types.ts). Later milestones preserve that selection. A new snapshot without a line clears it.
- REST and SSE retain opaque T3 thread and workflow references for matching. They redact project IDs and approval commands. `T3_SHOW_TITLES=1` enables in-memory display names on a loopback bus. Custom messages and labels are visible to readers and recorded in the journal. Keep secrets out of them.

See the [custom agent example](../examples/custom-agent-adapter.ts) for publishing, reading state and consuming individual events.

## Server-sent events

Every connection begins with `event: snapshot` carrying the current redacted `LabState`. Replace local state on each snapshot. Both views send `event: heartbeat` with `{}` every 15 seconds.

- `GET /api/events` sends `event: studio` with `id: <event.id>` and JSON `{ event, state }`. Events accepted in one batch share its final state. Thread-list rows are combined into a snapshot with the last row’s ID.
- `GET /api/events?view=snapshot` is the T3 monitor feed. It coalesces changes over about 50 ms and skips individual events and replay. Mode changes trigger an immediate snapshot in both views.

On the default stream, send `Last-Event-ID` to resume. Deduplicate notifications by ID and save the latest cursor, including any `id` on a snapshot.

- If the ID is among the last 500 accepted events, the bus follows the initial snapshot with later non-list events. Each carries **current** state.
- If replay would exceed the 1 MiB backlog limit, the bus sends a fresh snapshot with the latest cursor and skips the backlog.
- An unknown or expired ID yields a fresh snapshot without replay. Slow clients that exceed the queue limit can be disconnected and should reconnect.

## Signed T3 webhooks

`POST /api/webhooks/t3` requires T3 mode and `T3_WEBHOOK_SECRET` (`whsec_` plus canonical base64 of 24–64 bytes). Set the same value as `delivery.secret` in the external MCP client that creates and renews the HTTPS subscription. [T3 leases](https://github.com/pingdotgg/t3code/blob/46857bc87daf3999b73c5acffbcff614e9c346a7/docs/user/outside-agents.md#L43) last up to one hour. Polling continues independently.

The [receiver](../packages/t3-adapter/src/webhook.ts) checks `webhook-id`, `webhook-timestamp` (Unix seconds within five minutes) and `webhook-signature`. It verifies Standard Webhooks v1 HMAC-SHA256 over `<id>.<timestamp>.<raw body>` before parsing JSON. Preserve the original body.

A signed `verification` gets `{ challenge }`. The bus acknowledges `gap` and `terminated` without changing poll cursors. A valid occurrence gets `{ ok: true, mapped }`. The count describes mapped events before deduplication. An absent secret or invalid signature returns `401` and a malformed signed occurrence returns `400`.
