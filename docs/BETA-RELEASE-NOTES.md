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
| Prepare a private fleet file and check the machine | `fleet-init.mjs`, then `beta-preflight.mjs` |
| Exercise six mock machines offline | `node scripts/beta-smoke.mjs` |
| Preview the launch plan | `node scripts/beta-fleet-start.mjs --dry-run` |
| Collect a sanitized support summary | `node scripts/beta-diagnose.mjs --json` |
| Check a revision and compare timed trials | `beta-gate.mjs` and `beta-trials.mjs` |
| Require every Beta suite | `node scripts/beta-release-check.mjs --require-all --json` |
| Save and verify a file inventory | `node scripts/beta-release-manifest.mjs --out manifest.json`, then `node scripts/beta-release-manifest.mjs --verify manifest.json` |

Keep the original manifest unchanged in trusted storage. It records the revision, selected working files and HOLD policy. It does not authenticate the publisher or cover the compiled app.

## Still to verify

Browser emulation and local fixtures cannot establish physical iPhone behavior. Before wider release, verify Safari touch controls, sleep and reconnect, private Tailscale access and recovery on the actual Mac and fleet hardware. Record the device, revision and result. Public release and live control remain separate decisions.
