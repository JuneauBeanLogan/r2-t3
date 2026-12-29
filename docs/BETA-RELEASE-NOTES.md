# R2-T3 Beta v0.1

**Live control stays on HOLD.** Watch real T3 activity with read-only access. Rehearse decisions in the simulator. Neither a green check nor a board card authorizes launching, messaging, approving, pausing or stopping real work.

These notes cover the private Beta milestones across branches. An individual checkout may contain only some of them. Check its manifest for the scripts and documents included.

## Watch the fleet

- The multi-machine monitor tracks each machine separately. Mobile triage lets you spot a blocked thread and copy a safe reference. A stale machine shows its last known state. A degraded machine may have no current data.
- Atomic journal compaction replaces history in one step and preserves recovery positions. End-to-end tests exercise the phone layout. Repeated six-host chaos tests cover outages, recovery and compaction.
- The **Desktop Board Wall** shows projects, owners and reviewer families. **Fleet Insights** shows freshness and exports selected fields. **Ops Telemetry** flags long gaps between milestones, repeated work and possible stalls. A gap alone cannot tell you why work paused.

## Rehearse in the studio

The **Studio Board** applies four rules.

1. Point each card to an artifact. A repeated pitch link or card ID is rejected.
2. A critique must identify the original card and come from a different agent and model family.
3. Stop after three steps on a topic. Only a verified receipt or human decision tied to the latest card can restart it.
4. Give a squad one lead and distinct jobs across two or three independent families. Name the verification step and stopping rule.

The **Bot Dock** starts disconnected. Without a grant it can explain a proposed route but cannot contact a provider, place an order or spend money. **Research Pulse** lets you review offline digests and pitch one to the simulator board. The read-only monitor shows counts.

## Beta tools

Run the available scripts with Node 24 from the project root.

| Goal | Script or command |
| --- | --- |
| Create a token-free template | `pnpm beta:init --input hosts.json` |
| Exercise six mock machines offline | `pnpm beta:smoke` |
| Check a privately configured fleet offline | `pnpm beta:preflight`, then `pnpm beta:start --dry-run` |
| Collect a sanitized support summary | `pnpm --silent beta:diagnose --json` |
| Check a revision and compare timed trials | `pnpm beta:gate "$EXPECTED_SHA"` and [timed trials](./BETA.md#timing-a-change) |
| Require every Beta suite | `pnpm --silent beta:check --require-all --json` |
| Save and verify a file inventory | `pnpm beta:manifest --out ../manifest.json`, then `pnpm beta:manifest --verify ../manifest.json` |

Keep the original manifest unchanged in trusted storage. It records the revision, selected working files and HOLD policy. It does not authenticate the publisher or cover the compiled app.

### Optional live readiness check

Offline preflight cannot confirm access. Have your secret manager inject `T3_MCP_ENVIRONMENTS` with a verified MCP address and approved `orchestration:read` token for each protected host. Never commit tokens. Follow the [private setup steps](./BETA-QUICKSTART.md#2-open-the-mac-monitor-only-with-separate-read-access).

With permission, run `pnpm beta:preflight -- --live-probe` or `pnpm --silent beta:diagnose -- --live-probe --json`. READY means HTTP 2xx and still needs a sync check. AUTH_REQUIRED means check the grant (401/403). UNREACHABLE means check the service and port. HTTP_ERROR covers other responses. Zero ready hosts fails. Mixed results warn. Host numbers follow array order.

The Lab combines read-only data at `/api/state` and streams updates at `/api/events`. Live-control POST requests remain blocked (405).

## Still to verify

Browser emulation and local fixtures cannot establish physical iPhone behavior. Before wider release, verify Safari touch controls, sleep and reconnect, private Tailscale access and recovery on the actual Mac and fleet hardware. Record the device, revision and result. Public release and live control remain separate decisions.
