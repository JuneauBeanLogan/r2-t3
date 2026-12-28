# R2-T3 architecture

R2-T3 observes one T3 Code environment through its public `/mcp` endpoint. **Review, answer and control real work in T3 Code.** The [adapter](../packages/t3-adapter/src/mcp.ts) allows only `events/list`, `events/poll` and `tools/call` for `t3_thread_list`. It never launches, messages or stops threads. Even `t3_thread_read` can mark a child result as delivered, so the monitor skips it.

The adapter runs inside [Studio Bus](../packages/studio-bus/src/runtime.ts). The bus validates [shared events](../packages/shared/src/types.ts), journals them and serves the resulting `LabState` to the [web lab](../apps/lab/src/connection.ts) over [HTTP and SSE](./STUDIO_BUS_PROTOCOL.md). T3 credentials stay with the bus.

## What the lab is showing

| Bus mode | Source and behavior |
| --- | --- |
| No bus | `pnpm studio` and the default static build run a [local simulator](../apps/lab/src/localLab.ts). Workshop scenes use the local queue. The monitor reads an independent [sample snapshot](../apps/lab/src/office/sample.ts). |
| `simulator` | With no `T3_MCP_URL`, the bus runs a scripted demo. Actions affect the simulation only. |
| `t3-degraded` | T3 is configured and the adapter is starting or recovering from a failed poll or thread scan. The lab shows the latest available observations, which may be stale or empty. |
| `t3-live` | Discovery, polling and a thread scan have succeeded. Activity, Threads and The Office remain read-only. Independent producers may contribute their own agent state and messages. |

In either T3 mode, [The Office](../apps/lab/src/office/cast.ts) shows up to four threads or workflows. A pinned item takes one place. Pending requests and blocked work take priority for the rest. The scene freezes when observations go stale. Talk and project controls are available only in simulations.

The browser connection is separate from T3’s status. On a lost bus connection the lab keeps the last snapshot, marks it reconnecting and retries. Switching between the simulator and a T3 environment requires a reload. A failed T3 connection never starts the simulator.

## Models and equipment

Keep the following three questions independent when adding a provider.

| Question | Source | Behavior |
| --- | --- | --- |
| What selected model does T3 report? | `t3_thread_list.model` | The [adapter](../packages/t3-adapter/src/map.ts) maps recognized identifiers to a closed family and optional line. It discards the raw model string and ignores user-defined provider instance names. Unknown selections clear the previous line. |
| Which tools does the user want in the room? | [Local preferences](../apps/lab/src/office/stack.ts) | The browser saves preset IDs or a display name and an illustration. Only catalog entries can open an external destination. A model like Gemini never adds a tool like Flow automatically. |
| What did an agent actually use? | No such signal in the current observation feed | Only a local simulator scene can animate equipment. Adding live tool activity would require an explicit public T3 signal, scoped to a thread and a time, plus a stale state and privacy review. |

To add a model line, update `MODEL_LINE_FAMILY` in the shared contract and browser mirror, add the [display label](../apps/lab/src/office/model.ts), and test raw, wrapped, conflicting and unknown identifiers. New families also need a `MODEL_FAMILIES` entry. Thread status and pinning work without either addition. A change of model does not replace the character representing a thread. Milestones carry no model selection, so the UI never attributes past events to the latest model.

To add a piece of equipment, map a catalog name to a drawing and a local scene in `stack.ts`. Add a drawing to [Equipment](../apps/lab/src/office/Equipment.tsx) when needed. Office preferences stay out of the bus and its journal.

### From equipment to an action

The projector is the first tool that takes a [typed brief](../apps/lab/src/flow/brief.ts). A named shortcut that shares the projector drawing has no such capability. The browser owns the draft and the choice of writer. It can use the [local guide](../apps/lab/src/flow/local.ts) or, in a connected session, make one same-origin POST to the [director](../apps/lab/server/director.ts). The director has no dependency on thread state, MCP, the bus or the shelf.

The [director session](../apps/lab/src/flow/useDirector.ts) holds the draft, one active job and the last film in page memory. The job belongs to the office, so minimizing or changing views leaves it running. A small ticket shows progress without showing the idea. **Stop** aborts the transfer, rejects late results and explains any remaining billing risk. Reloading clears this state.

**Make film** in Talk can use the built-in guide or workspace writer. The [storyboard](../apps/lab/src/cinema/story.ts) maps English scene cues and camera directions to a fixed set of drawing instructions. When a complete camera note arrives, a [worker](../apps/lab/src/cinema/encode.worker.ts) can start drawing before the writer finishes. The director reuses that work only when the final drawing instructions match. The worker sends stills, frame counts and the finished H.264 MP4. Browsers without an encoder run the same drawing functions on a canvas.

**Pay & render** is available only at a configured projector. The user can approve one [Gemini render](../apps/lab/server/omni.ts) of a reviewed prompt, or a single pass from idea to film. If that pass uses the [Claude writer](../apps/lab/server/claude.ts), the confirmation names both providers. Claude receives the brief and Google receives the resulting prompt. The server validates the response before returning MP4 bytes. A [private phone launcher](../apps/lab/studio-phone.mjs) can place this mode behind Tailscale Serve with an [owner check](../apps/lab/server/phone.ts). Only **Export prompt** uses the clipboard.

The [cinema](../apps/lab/src/cinema/Cinema.tsx) starts playback once both the film and the operator have arrived. The stage observes a simulated actor’s walk to the selected projector. In a read-only T3 monitor a local guest handles the reel. The [player](../apps/lab/src/cinema/Player.tsx) handles replay, scrubbing and decoding failures locally. None of those actions starts a new job.

The [optional self-hosted launch](../apps/lab/studio-ai.mjs) starts a user-supplied model and serves a separate build from a private temporary directory. Each launch owns its build and socket. This mode accepts neither paid requests nor bus credentials.

The [workspace writer](../apps/lab/server/workspace.ts) asks for framing and a final detail. For conversational English, the [scene editor](../apps/lab/server/scene.ts) can request a cleaner opening in the same model call. It sets aside trailing constraints such as “No people apart from her” and restores them in full. It skips rewrites for detected counts, quotes and embedded exclusions. These rules reduce accidental changes. The user still needs to review the result and can always return to the original idea.

For a workspace request, the server can send two newline-delimited JSON records. A complete camera note updates the [viewfinder](../apps/lab/src/flow/Viewfinder.tsx) or appears beside the reel. The final prompt goes to the editor or illustrator according to the action the user chose. After an interruption a user can finish with the built-in guide and a complete note. If the user specified a camera angle, the writer leaves it alone. A timeout, cancellation or malformed last frame preserves the input. No raw provider messages or private reasoning reach the browser.

The office [projection](../apps/lab/src/office/Projection.tsx) receives only geometry, a status and a return action. The writer, its camera note and the prompt live in [one in-memory draft](../apps/lab/src/flow/useDirector.ts). The compass reads counts, with the same priority rules as the monitor. [Interaction notes](./INTERACTION.md) explain how these visuals stay consistent with the work.

Keep new actions similarly narrow. Define their inputs and output first. Give the user a chance to inspect what leaves the app. Keep effects such as posting, purchasing or rendering behind their own visible controls. A tool on a shelf never implies authorization.

## Following T3

`pnpm dev:t3` uses `T3_MCP_URL` or asks `t3 mcp url --json`. Without `T3_MCP_TOKEN` it starts OAuth. Choose **Read only**. Use HTTPS outside loopback. `T3_ENVIRONMENT_ID` scopes local references and defaults to a hash of the endpoint. It never selects a linked T3 environment.

[The polling loop](../packages/t3-adapter/src/adapter.ts) follows the capabilities T3 advertises. In T3 Code 0.1.18, [six events are available by default](https://github.com/pingdotgg/t3code/blob/46857bc87daf3999b73c5acffbcff614e9c346a7/apps/server/src/milestones/MilestoneEvents.ts#L55-L69). [Labs → Workflows](https://github.com/pingdotgg/t3code/blob/46857bc87daf3999b73c5acffbcff614e9c346a7/apps/server/src/mcp/McpHttpServer.ts#L2068-L2086) adds six more.

1. Discover supported event names offering `poll` on startup, after failure and roughly every five minutes. Poll each with its own cursor and `includeSubagentChildren: true`. A new cursor starts from now.
2. Read up to ten pages of 100 occurrences per name per pass. Order successful results by `data.occurredAt`, with requests before resolutions and final outcomes last on ties. Publish before saving the corresponding cursors. Failed names keep their previous positions.
3. List threads across all projects on discovery and after a cursor gap. T3 has no `thread.run_started` event, so intervening passes scan `queued`, `preparing`, `starting`, `running` and `waiting` threads. When a queued or starting turn or a background wait disappears, check the full list again. These transitions can happen without a milestone. Follow `nextCursor` even on a short or empty page because T3 limits response size.
4. Wait for `nextPollMs` between passes. [T3 defaults to 30 seconds](https://github.com/pingdotgg/t3code/blob/46857bc87daf3999b73c5acffbcff614e9c346a7/patches/effect@4.2.2.patch#L2338) and the adapter enforces a one-second minimum. Individual RPCs have a 10-second timeout and a 2 MiB response limit. Failures trigger exponential backoff from 2.5 to 60 seconds.

Only a complete, stable full scan with all rows accounted for can hide previously listed threads. A scan with repeated IDs or a shifting total leaves the monitor stale until a successful retry. T3 can [count indexed threads without returning their details](https://github.com/pingdotgg/t3code/blob/46857bc87daf3999b73c5acffbcff614e9c346a7/apps/server/src/mcp/OrchestratorMcpService.ts#L4407-L4440). When the cursor reaches the end of such a list, the monitor stays live and updates the available rows. It keeps the prior status of omitted rows until a later full scan can confirm their absence. Threads seen only through milestones, such as workflow steps, remain visible.

The optional [signed webhook receiver](./STUDIO_BUS_PROTOCOL.md#signed-t3-webhooks) feeds the same mapping alongside polling. SSE runs between the lab and the bus. The adapter does not open an `events/stream` subscription to T3.

## Reading the state

T3’s [thread list](https://github.com/pingdotgg/t3code/blob/46857bc87daf3999b73c5acffbcff614e9c346a7/apps/server/src/mcp/OrchestratorMcpService.ts#L1180-L1234) distinguishes human input from background work. A list row takes precedence over a milestone at the same timestamp. Older updates cannot roll back a newer thread state.

| T3 signal | [Monitor behavior](../packages/t3-adapter/src/map.ts) |
| --- | --- |
| `waitingForInput: true` | Waiting for a person, regardless of run status. |
| `waiting` with `waitingForInput: false` or a child wait (`blockedOnThreadWait`) and no human request | Working. A thread can keep waiting for background work after its turn settles. |
| `thread.needs_input` / `thread.input_resolved` | Both questions and approvals can put a thread into waiting. Only an approval creates a pending card, matched by thread and request. A newer non-waiting row can close a missed resolution as neutral. |
| `thread.run_settled` | Failed turns are blocked. Settled or snoozed failures and other finished turns show as idle. |
| `thread.guest_request`, `thread.guest_request_resolved`, `pr.watch_wake` | Activity only. These events do not change the run state. |
| `workflow.run_started`, `workflow.run_paused`, `workflow.run_resumed`, `workflow.run_ended` | Working, paused, working and idle respectively. Ending a run cancels remaining pending questions. |
| `workflow.needs_input` / `workflow.input_resolved` | Match questions by run, step and opening timestamp when available. Answering a question leaves a paused run paused. After a resume, any other open question still needs attention. A finished run stays idle. |

T3 reports that input was resolved without necessarily disclosing a decision. The bus records neutral, expired or cancelled outcomes and never infers approval. A late resolution can replace an outcome inferred from a thread list or a workflow ending.

## Restart and history gaps

The bus appends each validated event before updating memory. [Replay](../packages/studio-bus/src/bus.ts) rebuilds state and the set of accepted IDs. The same T3 milestone produces stable IDs from its environment, type and `data.id` across webhook retries and polls. The journal and ID set grow with unique events. Each snapshot keeps the latest 80 messages and 80 milestones.

Internal `thread.visibility` records hold the opaque IDs of listed threads that disappeared or reappeared. They keep archived threads and their pending requests hidden during an offline restart. They are private journal metadata and never travel as Studio Bus events.

`STUDIO_BUS_LOG` sets a base path, defaulting to `.r2-t3/studio-bus` under the bus working directory. Simulator and T3 logs have separate `.simulator.jsonl` and `.t3-<hash>.jsonl` suffixes. The hash includes the endpoint and environment. Replay repairs a recognizable unfinished final append. An invalid complete record stops startup.

A sibling `.cursors` file stores T3 cursors and the journal byte position. T3 buffers the latest 1,000 milestones in memory. If T3 reports truncation, the adapter processes the retained events and requests a full scan. A missing checkpoint for a nonempty journal or a checkpoint ahead of the log also signals a gap. `historyGapAt` records when the gap was detected. A new scan can recover thread status, but missing activity and workflow history may be unrecoverable.
