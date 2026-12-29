# R2-T3:
**One Step Closer to JARVIS**

See which [T3 Code](https://github.com/pingdotgg/t3code) threads need your attention, follow the work in progress, and answer requests in T3 Code. R2-T3 monitors one or more T3 environments through their public MCP endpoints. It never launches, messages or stops a T3 thread.

**Activity** puts pending input and failed turns first. **Threads** lets you search by label, model, vendor or status and expand a row for recent events. Choose **Watch in The Office** to keep that thread in view as its status changes.

## Try the workshop

With Node 24 and pnpm 10.33.4, run these commands from the repository root. You can explore the whole demo without T3 Code or an AI account.

```sh
pnpm install --frozen-lockfile
pnpm studio
```

1. Open [The Office](http://127.0.0.1:5173/#office). Choose a scene by tapping the title on the rug. Tap the glowing model to **Run** it. Watch the crew turn the sketch into a miniature, then find it on the windowsill. Tap a teammate or their desk to inspect their work.
2. Tap the **Talk** radio. Try “Dot, plan the next release.” Choose **Watch in The Office** on the reply. Type “Flow, a yellow robot skateboards through a rainy city” and tap **Make film**. Pressing Return opens your idea at the projector for adjustments.
3. Tap the **Flow** projector on the shelf. Describe the scene, or tap **Try an idea**. Pick a style and portrait or wide framing. Tap **Make film** and follow the reel across the room. **Sample film** runs a separate scripted scene.
4. Open **My stack**, tap a slot and choose **Change tool**. Pick from the catalog or **Name my own** and choose a drawing. Picking an existing tool swaps its position. **Remove** clears a slot.
5. Tap the star labeled **Views** and choose [Threads](http://127.0.0.1:5173/#threads). You can also slide from the star to preview a view, then release to visit. Search for “Gemini”, expand the sample and choose **Watch in The Office**. **Back to studio** returns to the simulator.

Opening a different view pauses a local scene. Peeking keeps it running. Reduced motion keeps the steps and captions. See the [interaction notes](./docs/INTERACTION.md) for design decisions and phone checks.

The workshop runs scripted scenes in your browser without connecting to T3 or the Studio Bus, even with credentials in your shell. The browser remembers Dot’s appearance, your shelf and which miniatures you finished. Prompts and the scene queue disappear on reload. Optional dictation uses your browser’s speech service, which may process audio remotely.

The shelf holds three personal shortcuts. Placing equipment or playing a local scene never signs in, invokes an API or checks a subscription. The demo starts with GitHub, Figma and Google Flow. A fresh T3 monitor starts with an empty shelf.

### Screen a film in the office

Open [the projector](http://127.0.0.1:5173/#flow) and try “um, a white fox jumps through snowy pines at sunset.” Tap **Make film**. The agent takes a reel to the projector, the lights dim, and your six-second film plays on the pull-down screen. There's no clipboard or second app in this path.

- **Watch the work.** While the writer thinks, you can see your idea and then its camera direction. The on-device illustrator shows frames as it draws them. **Minimize** lets you keep working in this tab. Tap the small projector to return.
- **Watch your film.** Tap the picture to pause. Drag across it to scrub, or focus it and step with the left and right arrow keys. **Edit idea** takes you back to your words. **Last film** reopens the take without rendering again. Reduced motion and browsers that block autoplay wait for a tap.
- **Save a copy.** With H.264 WebCodecs and a worker canvas, your browser makes a silent 720p MP4 at 24 frames per second. Other browsers can draw the same animation live and show **Live** instead of a download. Save an MP4 before a new take or reload. The app only holds the current work and last film in memory.

The on-device illustrator uses original artwork and English cues. It can combine an actor, a setting, weather, color and motion. Try a dog chasing a blue ball at the beach, a train crossing the mountains, or a whale leaping through space. A sailboat, rocket, bookshop, laundromat or garden gets its own scene. The shutter names the subject it recognized. Unfamiliar ideas get an explicit **Animate title** option. It can't draw every detail or invent arbitrary footage.

### Direct the shot

The **built-in guide** writes in the browser. Tap **Shape my prompt** to read or change the direction before filming. For supported camera sentences, **See framing** lets you slide the subject between thirds. **Reset** restores the sentence. Editing and reframing never request another draft.

For a writer on your own machine, bring a trusted Qwen3.5 GGUF model and a recent `llama-server` with Unix socket support. We tested [llama.cpp b13759](https://github.com/ggml-org/llama.cpp/releases/tag/b13759) with [Qwen3.5-4B Q4_K_M](https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/tree/e87f176479d0855a907a41277aca2f8ee7a09523) on Linux. The repository includes neither download.

```sh
pnpm studio:ai --model /path/to/Qwen3.5-4B-Q4_K_M.gguf --runner /path/to/llama-server
```

In this mode, **Make film** uses the selected workspace writer in both Talk and the projector. The phone sends the scene, look and aspect to the computer running Qwen. Its camera direction can arrive before the ending. **Finish on device** cancels a slow request and keeps a usable camera note. **Instant guide** keeps an idea on the phone. To read the direction first, choose **Shape with Qwen**. Check small-model suggestions for invented details.

### Use Google's video model

For an original video generated by [Gemini Omni](https://aistudio.google.com/docs/omni), make a billing-enabled `GEMINI_API_KEY` available to the launcher on a trusted computer. Keep secrets out of the browser and the repository. Read the [security notes](./SECURITY.md#flow-director) before connecting providers.

```sh
R2_FLOW_RENDER=1 pnpm studio:flow
```

Open [the projector](http://127.0.0.1:5173/#flow), enter an idea, choose **Render here with Gemini…** and check the quote. **Pay & render** approves one six-second 720p video with sound. The returned MP4 plays in the office. Tap **Sound on** to listen. Keep the tab open. Stopping can still incur a charge. A replay or download uses the same bytes. There are no automatic paid retries.

The guide works with just the Google key. An optional `ANTHROPIC_API_KEY` enables Haiku. Set `R2_FLOW_MODEL=sonnet` to switch writers. The confirmation identifies both providers when you go directly from an idea through Claude to Gemini. **Shape with Haiku** or **Shape with Sonnet** sends one separately billed writing request if you prefer to read and edit the prompt first. Use `pnpm dev:t3:flow` for the same projector beside a read-only T3 monitor. No T3 history goes to either provider.

[Gemini API billing](https://aistudio.google.com/docs/pricing#gemini-omni-1.2-flash) is separate from Flow. R2-T3 doesn't control consumer Flow projects. If you want a prompt for [Flow](https://flow.google.com/) itself, choose **Export prompt** from the draft. Only that optional path uses the clipboard and opens another tab.

#### Private iPhone setup for Google video

If you already use [Tailscale Serve](https://tailscale.com/kb/1312/serve#identity-headers), you can keep the API key on your computer and watch on your phone. Use a trusted single-user machine, HTTPS and MagicDNS. Sign in on the phone with the same Tailscale login on an untagged device. Reserve a dedicated Serve origin for this app. Replace the example hostname and login below with your own.

```sh
R2_FLOW_RENDER=1 pnpm studio:phone --host studio.example.ts.net --owner you@example.com
```

In a second terminal, run `tailscale serve 5173` and open the printed HTTPS URL with `#flow` on the phone. Keep both terminals open. Stop Serve first with Ctrl+C, then stop the studio. If you change the port, pass the same number to `--port` and Serve. This mode serves a private static workshop on loopback with no bus or T3 connection. Never use Funnel or a public proxy.

## Connect to T3 Code

Use Node 24 and pnpm 10.33.4. Start T3 Code. If the `t3` CLI is on your PATH, R2-T3 discovers the endpoint with `t3 mcp url --json`. Otherwise copy the MCP URL from **Settings → Sharing & access** in T3 Code and export it as `T3_MCP_URL`. Use an HTTPS `/mcp` address or loopback HTTP.

For interactive sign-in, leave `T3_MCP_TOKEN` unset. From the repository root run

```sh
pnpm install --frozen-lockfile
pnpm dev:t3
```

1. Open the local sign-in link printed in the terminal on the same computer within five minutes.
2. Verify the T3 environment and choose **Read only**. If prompted for a code, create a one-time pairing code in **Settings → Sharing & access** or run `t3 auth pairing create --scope orchestration:read --ttl 2m` on the T3 host. Enter it only on T3’s consent page. Broader grants are rejected.
3. Open [R2-T3](http://127.0.0.1:5173). **T3 · Read only** appears after the first successful sync. Stop the session with Ctrl+C to revoke the temporary grant.

Already have a read-only MCP OAuth access token? Supply both `T3_MCP_URL` and `T3_MCP_TOKEN` to skip sign-in. You manage that token’s lifetime. The regular `pnpm dev` and `pnpm start` commands never open an OAuth session. See the [configuration examples](./.env.example) and [security notes](./SECURITY.md).

### Monitor several machines

Set `T3_MCP_ENVIRONMENTS` to a JSON array in the bus process environment, then run `pnpm dev` or `pnpm start`. Each entry can include its own read-only `token`. Keep the array in a private secret store when it contains credentials. Fleet mode skips interactive sign-in and disables the single-source webhook.

```json
[
  {"environmentId":"air","label":"Air","url":"https://air.example/mcp"},
  {"environmentId":"fsd","label":"FSD","url":"https://fsd.example/mcp"}
]
```

IDs and labels are visible to readers. Use unique, stable IDs containing letters, digits, dots, underscores or hyphens. Defaults are a hash of the endpoint and the host name, respectively. Alternatively, set `T3_MCP_URLS` to comma-separated endpoints. Only use a shared `T3_MCP_TOKEN` with that list if every destination should receive it. Leave single-host settings unset when using JSON. Only loopback endpoints may use HTTP.

The authenticated `/api/state` and event stream include `environments`. Join agents and milestones by `environmentId`. A host is degraded until its first successful sync, live when synced, and stale after losing sync. The bus stays live while any host is live. Reordering hosts or rotating credentials preserves checkpoints. Changing membership, endpoints or IDs selects a separate journal and starts a new observation window.

### What you can see

- **The Office.** Up to four characters represent threads and workflows. Requests take priority. A pinned thread stays on screen until you choose **Unpin** or it leaves the feed. Characters represent status and can change roles. Open T3 Code to review or act on a request.
- **Selected model.** The desk shows a label such as Gemini when T3 reports a recognized model. A model label tells you which model the thread selected. It says nothing about a provider account, tools or subscription.
- **Private by default.** Threads get short labels such as `Thread A17C02`. To see titles on a trusted computer, run `T3_SHOW_TITLES=1 pnpm dev:t3`. Anyone with local read access can then see them. Titles stay out of the journal.
- **Current status plus new events.** The first connection lists active, unarchived threads and follows new events from that point. T3 decides which event types are available. Workflows can be off. An existing workflow question may only become visible after a new event.
- **Connection loss.** A stale or reconnecting view retains its last snapshot. Check T3 Code for current state. After a history gap, some events may be missing even when the thread list is current.

### Triage on a phone

In **Activity** or **Threads**, swipe the host row and tap a machine to filter. Tap **All** to restore the fleet. Each count includes threads that need input or are blocked, plus one alert for an unavailable host. **All** also counts journal warnings. **Needs attention** keeps affected threads and activity from unavailable hosts in view. Journal warnings apply to the whole bus and remain visible for every selection.

Expand a live thread and tap **Copy thread reference** to copy its environment-scoped `t3-thread://` identifier. This opaque reference is for matching observations in R2-T3. It contains no endpoint or credentials and does not open a T3 session. Review requests in T3 Code.

**Fleet insights** shows the age of each host’s last successful sync in the current bus session. An outage keeps that time until recovery. The summary counts working threads, threads with pending approvals and blocked threads across the entire fleet, regardless of the selected filter.

**Copy sanitized fleet snapshot** exports relative ages, host states, counts, journal flags and the four board rules. It preserves the six known fleet names and replaces other labels with numbered aliases. If clipboard access is unavailable, select the JSON in the read-only field. No report is sent anywhere.

### Journal retention and recovery

Each Studio Bus journal has one writer. Set these positive decimal integers in its environment. Zero, fractions and unsafe integers stop startup.

| Setting | Default | Rewrite trigger |
| --- | ---: | --- |
| `STUDIO_BUS_MAX_JOURNAL_EVENTS` | 10000 | Records since the last snapshot |
| `STUDIO_BUS_MAX_JOURNAL_BYTES` | 16777216 | Total journal bytes, including the snapshot |
| `STUDIO_BUS_RETENTION_MS` | 604800000 | Age of the oldest uncompacted write (7 days) |

The bus checks limits on startup and after batches. It replaces the journal with a checksummed snapshot using a synced temporary file in the same directory. Leave space for both files during replacement. Keep cursor files with their journal. They track the original write position across rewrites. Legacy JSONL journals remain readable.

Compaction trims history by event time, count and available bytes. Duplicate detection retains a bounded window of event IDs. Stream readers with expired cursors resume from the current state. Active agents and pending requests take priority over the byte target. If they alone exceed it, the bus reports `overBudget`. This target applies per journal, excluding cursor files and previous fleet configurations.

Check `journal` on `/api/health` or `/api/state` for bytes, uncompacted records, compaction count and time, failure status and recovered tails. A failed replacement leaves the previous journal available for retry. Startup repairs one damaged final record after a valid prefix and persists the count. An invalid first record, damaged snapshot, illegal transition or interior corruption stops replay. Preserve the file for inspection before restoring a known-good copy. The journal check in `pnpm doctor` only inspects the file.

### Rehearse an external route

Open **Talk** with an empty draft and choose **External bot dock**. Try **Play focus music on Spotify** or **Order Taco Bell**. The inspector checks disconnected declarations against an empty grant list and shows which actions would require a human Approval Card. It cannot submit a card, contact a vendor, spend money or assign a simulator seat. Closing it clears the test input.

### Simulator board

The simulator exposes `GET /api/board/cards` for readers and `POST /api/board/cards` for writers. The body is one shared board card with `source` set to `simulator`. The bus computes the hop. Both routes are disabled while monitoring T3. Cards are local records and trigger no jobs or external actions.

- Supply an artifact reference or HTTP(S) URL. A critique names an existing parent in the same topic and comes from a different agent and normalized family. Skydive cannot author, lead or occupy a seat.
- Pitches, critiques and squad calls advance the topic by one. A fourth hop, a duplicate pitch URL or a repeated ID returns HTTP 409. Invalid submissions return HTTP 400.
- To rehearse a reset, the embedding host supplies exact normalized receipt or human decision cards with hop zero through the StudioBus constructor’s `boardEvidence` option. The default list is empty. A client cannot grant itself verification. The reset must reference the latest card, and a receipt run can be used only once.
- Board history survives journal compaction. The simulator caps a board at 1,024 cards to bound the retained history. Use synthetic artifacts and avoid sensitive text or signed URLs. Board readers can see the submitted content.

## Test the Studio Bus simulator

With all `T3_MCP_*` settings unset, run `pnpm dev` and open [the lab](http://127.0.0.1:5173). Use **Talk** and **The Office** to test simulated tasks, pauses and approvals through the authenticated bus. Workshop scenes and sample monitor data are exclusive to the browser-only demo.

A default `pnpm build` also produces a browser-only simulator in `apps/lab/dist`. A private build must opt in to a bus explicitly. See the [standalone build instructions](./CONTRIBUTING.md#standalone-lab).

## Check a setup

```sh
pnpm run doctor
pnpm --silent run doctor --json
```

The doctor uses your shell environment. With a configured MCP URL it checks event discovery, one poll and thread listing. The interactive launcher keeps its grant in memory, so a separate terminal cannot use that grant. Amber checks for optional tools and unset credentials are expected in the simulator.

| Learn more | Guide |
| --- | --- |
| How the monitor works | [Architecture](./docs/ARCHITECTURE.md) and [Studio Bus protocol](./docs/STUDIO_BUS_PROTOCOL.md) |
| Build and test a change | [Contributing](./CONTRIBUTING.md) and [custom agent example](./examples/custom-agent-adapter.ts) |
| Project background | [Roadmap](./docs/ROADMAP.md), [changelog](./docs/CHANGELOG.md) and [modeled efficiency estimates](./docs/EFFICIENCY_CASE.md) |
| Original project links | [Project site](https://r2-t3.apps.grok.bot) and [hosted simulator](https://living-lab.apps.grok.bot) |

R2-T3 is an independent, unofficial project. T3 Tools, Inc. has no affiliation with it and has not endorsed it.

**Built in Alaska · 64.8°N**

*We built the thing using the thing.* — J Logan K · [MIT](./LICENSE)
