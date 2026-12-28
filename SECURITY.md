# Security

R2-T3 is a local studio layer on T3 Code. The hosted Living Lab is a labeled simulator. Do not point a public demo at live T3 credentials.

## Studio Bus defaults

- The bus binds to `127.0.0.1` unless `STUDIO_BUS_HOST` is set.
- Live reads and writes fail closed when no token is configured.
- `STUDIO_BUS_READ_TOKEN` can read `/api/state` and `/api/events`.
- `STUDIO_BUS_WRITE_TOKEN` is required for ingest, nudge, approval, computer control, and other writes.
- `STUDIO_BUS_TOKEN` is accepted as a combined local fallback.
- CORS allows only the explicit `STUDIO_BUS_ORIGINS` list. Wildcard origins are rejected.
- Public views redact thread, project, and workflow IDs.
- Webhooks fail closed without `T3_WEBHOOK_SECRET` and require a valid HMAC.

## Simulator isolation

Scripted Pair Up, Mission Whisper, Demo Burst, fleet telemetry, and mission chains publish as simulator events. They are not verified T3 events. When `T3_MCP_URL` is set, a lost live connection marks the floor stale. The simulator does not mix into live state.

## Reporting

Open a private report with the repository owner. Do not paste tokens, webhook secrets, or live thread IDs into a public issue.
