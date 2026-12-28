# R2-T3 working rules

## Product boundaries

- R2-T3 is a standalone layer on T3 Code. Never fork, vendor, or patch T3 Code core.
- Talk to T3 Code only through its public `/mcp` tools and MCP Events (`events/poll`, `events/stream`, `events/subscribe`).
- The Phase 1 T3 adapter is **read-only**. Do not launch, message, or stop T3 threads from this repo unless a later phase explicitly adds a supervised control path.
- Keep `@r2-t3/shared` as the contract for the web lab and the future Expo app. Do not put UI-only types in that package.

## Moneyball model attribution

Every commit and pull request records which model did the work.

### Commit trailer

```
Model: <model-id>
```

Optional trailers:

```
Task-Category: <category>
Harness: <harness>
Host: <host>
Follow-Up-Of: <sha-or-pr>
```

Example:

```
Add Studio Bus simulator loop

Model: grok-4.7
Task-Category: feature
Harness: cursor-cloud
Host: github
```

### Branch naming

Use `<model>/<short-task>` for human and bot branches, for example `grok-4.7/studio-bus`. Cloud-agent branches may keep the harness prefix when the environment requires it.

### Pull request body

Include a Moneyball metadata block:

```html
<!-- moneyball
model: grok-4.7
task-category: feature
harness: cursor-cloud
host: github
-->
```

## Code

- TypeScript, strict, ESM.
- Prefer small packages: `shared`, `studio-bus`, `t3-adapter`, `apps/lab`.
- Simulator mode must stay demo-ready with no T3 Code install.
- UI: tactile studio instrument. No generic purple-gradient “AI slop”. Thumb targets stay at least 44px.

## Checks

Before opening a PR:

```bash
pnpm typecheck
pnpm test
pnpm build
```
