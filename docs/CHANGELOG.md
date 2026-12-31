# Changelog

## Unreleased

- Added a heads-up datapad to The Office: alerts, crew or threads, approvals, board reviews, fleet machines, quotas and the serving host. It leads the desktop Board Wall rail and opens from a glance strip on phones. Every reading is labeled SIM, LIVE, STALE or HOST. Tokens, cost, quota resets, CI, PR and merge state show NOT REPORTED. The development and preview servers answer a read-only `GET /api/hud/host` with load, memory and uptime.
- Moved simulation controls onto the worktable, desks and radio. The Views star previews each destination before you switch. Finished miniatures live on the windowsill.
- Added in-office screenings from Talk and the projector. Local illustrated shorts play inline, with saveable MP4s on compatible devices. A separately approved Gemini render follows the same path and can also be reached through a private Tailscale Serve setup.
- Added a filmstrip, live sketch and camera diagram to the Flow projector. Adjust supported camera directions directly in the diagram and reset without another request. A complete camera note can survive a failed ending.
- Addressing “Flow,” in Talk opens an unsent idea on Return and protects any unfinished draft. A teammate can still receive a local film assignment.
- Reworked Activity, Threads and the read-only inspector to show working threads, pending requests and recent events together.

- The Flow projector turns rough ideas into editable video prompts. Choose the built-in guide, a self-hosted Qwen writer or Claude. **Export prompt** remains available for people working in a separate Flow project.
- Added a miniature director’s desk. The workspace model can provide a camera direction before it finishes the prompt. An unsent idea from Talk can also open the projector.
- Minimize a writing request to check other threads. The projector beside the title lets you return to a finished prompt from any tab.
- Added recognized model labels and search, including Gemini, without storing provider instance names.
- Added a personal equipment shelf, a short film starring the studio cat and replayable workshop keepsakes.
- Fixed startup on T3 Code 0.1.18 with Workflows disabled. R2-T3 discovers pollable events and lists threads in the selected environment.
- Added `pnpm dev:t3` for temporary read-only access, plus a separate journal and cursor file for each environment.
- Added Activity, Threads and The Office to the read-only monitor. Pin a thread to follow its status. The monitor keeps its last snapshot during an outage and warns when event history is incomplete.
- Added `pnpm studio` for a browser-only workshop with scripted projects and a sample T3 monitor. Talk remains exclusive to the simulators.
- Added scoped proxy access, bounded stream replay and mobile browser checks for Chromium and WebKit.

The sprint notes below describe earlier revisions. See the [README](../README.md) for the current interface and commands.

## Sprint notes — Dec 27

Shipped on `cursor/r2-t3-phase1-studio-bus-72f3`, from the git log:

- Phase 1 Studio Bus, read-only T3 adapter, and iPhone Living Lab
- Mission Whisper, Pair Up, replay, and Liora voice badge
- Alaska identity and the modeled efficiency case
- Dispatch, Bus inspector, and holoprojector chrome
- Fleet telemetry, mission chains, and defensive review fixes
- GitHub Actions CI, MIT trust files, and `pnpm run doctor`
- Studio Bus protocol docs and a tested custom-agent example
- While You Were Away replay and the Undo Rail
- Ask the Lab and stuck-bot diagnosis
- Tactile iPhone computer controls: peek zoom, hold-to-confirm Take Over, nudge chips, undo toast

Known gaps:

- Live T3 credentials and public live controls stay off. The hosted lab is a labeled simulator.
- Snapshots use read-only `t3_thread_list`, not `t3_thread_read`.
- Ask the Lab is a deterministic matcher, not a model.
- Revert restores simulator state. It does not rewrite a live T3 thread.

Highest-leverage next steps toward Jarvis:

1. Keep a live, read-only T3 environment on the bus with stale-state handling and no public controls.
2. Make Undo Rail revert emit compensating studio events instead of only restoring a local snapshot.
3. Turn Ask the Lab citations into a durable decision log that survives reload.
