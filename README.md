# R2-T3:
**One Step Closer to JARVIS**

See which [T3 Code](https://github.com/pingdotgg/t3code) threads need your attention, follow the work in progress, and answer requests in T3 Code. R2-T3 runs alongside one T3 environment and uses its public MCP endpoint. It never launches, messages or stops a T3 thread.

**Activity** puts pending input and failed turns first. **Threads** lets you search by label, provider or status, filter to work that needs attention, and expand a row for its recent events.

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

- **Private by default.** Threads get short labels such as `Thread A17C02`. To see titles on a trusted computer, run `T3_SHOW_TITLES=1 pnpm dev:t3`. Anyone with local read access can then see them. Titles stay out of the journal.
- **Current status plus new events.** The first connection lists active, unarchived threads and follows new events from that point. T3 decides which event types are available. Workflows can be off. An existing workflow question may only become visible after a new event.
- **Connection loss.** A stale or reconnecting view retains its last snapshot. Check T3 Code for current state. After a history gap, some events may be missing even when the thread list is current.

## Try the simulator

With `T3_MCP_URL` and `T3_MCP_TOKEN` unset, run `pnpm dev` and open [the lab](http://127.0.0.1:5173). No T3 installation is required.

In **Talk to R2-T3**, try “What’s everyone working on?” or draft “Dot, plan the next release.” **The Office** lets you inspect the simulated team, pause a bot and give it a new task. The replies are scripted. Actions only affect the simulation.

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
