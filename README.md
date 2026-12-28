# R2-T3:
**One Step Closer to JARVIS**

See which [T3 Code](https://github.com/pingdotgg/t3code) threads need your attention, follow the work in progress, and answer requests in T3 Code. R2-T3 runs alongside one T3 environment and uses its public MCP endpoint. It never launches, messages or stops a T3 thread.

**Activity** puts pending input and failed turns first. **Threads** lets you search by label, model, vendor or status and expand a row for recent events. Choose **Watch in The Office** to keep that thread in view as its status changes.

## Try the workshop

With Node 24 and pnpm 10.33.4, run these commands from the repository root. You can explore the whole demo without T3 Code or an AI account.

```sh
pnpm install --frozen-lockfile
pnpm studio
```

1. Open [The Office](http://127.0.0.1:5173/#office). Choose a scene by tapping the title on the rug. Tap the glowing model to **Run** it. Watch the crew turn the sketch into a miniature, then find it on the windowsill. Tap a teammate or their desk to inspect their work.
2. Tap the **Talk** radio. Try “Dot, plan the next release.” Choose **Watch in The Office** on the reply. For a video idea, type “Flow, a candle lights a tiny bookstore” and press Return to take that unsent draft to the projector.
3. Tap the **Flow** projector on the shelf. Try a few words and slide across the film to preview a style. Tap the shutter to **Shape my prompt**. **Play demo** runs a separate, hand-illustrated short starring the studio cat.
4. Open **My stack**, tap a slot and choose **Change tool**. Pick from the catalog or **Name my own** and choose a drawing. Picking an existing tool swaps its position. **Remove** clears a slot.
5. Tap the star labeled **Views** and choose [Threads](http://127.0.0.1:5173/#threads). You can also slide from the star to preview a view, then release to visit. Search for “Gemini”, expand the sample and choose **Watch in The Office**. **Back to studio** returns to the simulator.

Opening a different view pauses a local scene. Peeking keeps it running. Reduced motion keeps the steps and captions. See the [interaction notes](./docs/INTERACTION.md) for design decisions and phone checks.

The workshop runs scripted scenes in your browser without connecting to T3 or the Studio Bus, even with credentials in your shell. The browser remembers Dot’s appearance, your shelf and which miniatures you finished. Prompts and the scene queue disappear on reload. Optional dictation uses your browser’s speech service, which may process audio remotely.

The shelf holds three personal shortcuts. Placing equipment or playing a local scene never signs in, invokes an API or checks a subscription. The demo starts with GitHub, Figma and Google Flow. A fresh T3 monitor starts with an empty shelf.

### Turn a rough idea into a Flow prompt

Open [the projector](http://127.0.0.1:5173/#flow). Think of it as a director with a little instruction card. You give it an idea, a look and a frame. It suggests what the camera sees first, how the scene moves and where the shot ends.

The **built-in guide** runs in your browser. It uses English scene rules and leaves unfamiliar input alone. You can edit the prompt, go back to your idea and return to the previous draft. Closing the panel keeps your draft in memory until reload.

**Copy & open Flow** copies the edited text and opens [Google Flow](https://flow.google.com/). Choose a project, switch to video, paste, check the format and tap **Generate**. [Flow controls the generation](https://support.google.com/flow/answer/16353334?hl=en) and may use credits. R2-T3 has no verified way to prefill or submit a consumer Flow project.

For a model-written draft, make an Anthropic API key available to the local server as `ANTHROPIC_API_KEY` and run `pnpm studio:flow`. Use `pnpm dev:t3:flow` to put the same projector beside the read-only monitor. Each **Shape with Haiku** tap sends one new request to Anthropic and may incur API charges. Set `R2_FLOW_MODEL=sonnet` to choose Sonnet. The model receives only the scene and choices, with no T3 data, past messages or tools.

For a writer on your own machine, bring a trusted Qwen3.5 GGUF model and a recent `llama-server` with Unix socket support. We tested [llama.cpp b13759](https://github.com/ggml-org/llama.cpp/releases/tag/b13759) with [Qwen3.5-4B Q4_K_M](https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/tree/e87f176479d0855a907a41277aca2f8ee7a09523) on Linux. The repository includes neither download.

```sh
pnpm studio:ai --model /path/to/Qwen3.5-4B-Q4_K_M.gguf --runner /path/to/llama-server
```

**Shape with Qwen** can tidy a rambling opening and add camera direction and a last frame. The viewfinder draws the camera note as it arrives. Review the result before copying. Small models can invent details. The model runs on the computer serving the studio, so a phone sends your brief to that computer. Choose **Instant guide** to write on the device instead. No paid API or T3 credentials are used in this mode.

Tap **Minimize** while Qwen or Claude writes. In the local simulator the table shows a page, a camera note if one arrives, then an envelope. The projector beside the title lets you return from any view, even after rearranging the shelf. **Stop** cancels the request. If Qwen delivers a complete camera note and the rest fails, you can finish with that note on your device.

When the draft contains a recognized camera direction, **See framing** reopens the diagram. For supported shots, tap or slide to place the subject left, center or right. The matching sentence changes immediately. **Reset** restores the original direction. Changing the framing is local and never requests another draft.

Optional **Render here with Gemini** creates a separate MP4 using [Google’s Omni API](https://aistudio.google.com/docs/omni). It requires `R2_FLOW_RENDER=1` and `GEMINI_API_KEY` in a Flow mode, plus approval for each clip. [Gemini API billing](https://aistudio.google.com/docs/pricing#gemini-omni-1.2-flash) is separate from your Flow account. Save your clip before refreshing. Read the [security notes](./SECURITY.md#flow-director) before connecting paid services.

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

### What you can see

- **The Office.** Up to four characters represent threads and workflows. Requests take priority. A pinned thread stays on screen until you choose **Unpin** or it leaves the feed. Characters represent status and can change roles. Open T3 Code to review or act on a request.
- **Selected model.** The desk shows a label such as Gemini when T3 reports a recognized model. A model label tells you which model the thread selected. It says nothing about a provider account, tools or subscription.
- **Private by default.** Threads get short labels such as `Thread A17C02`. To see titles on a trusted computer, run `T3_SHOW_TITLES=1 pnpm dev:t3`. Anyone with local read access can then see them. Titles stay out of the journal.
- **Current status plus new events.** The first connection lists active, unarchived threads and follows new events from that point. T3 decides which event types are available. Workflows can be off. An existing workflow question may only become visible after a new event.
- **Connection loss.** A stale or reconnecting view retains its last snapshot. Check T3 Code for current state. After a history gap, some events may be missing even when the thread list is current.

## Test the Studio Bus simulator

With `T3_MCP_URL` and `T3_MCP_TOKEN` unset, run `pnpm dev` and open [the lab](http://127.0.0.1:5173). Use **Talk** and **The Office** to test simulated tasks, pauses and approvals through the authenticated bus. Workshop scenes and sample monitor data are exclusive to the browser-only demo.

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
