# Contributing

R2-T3 is a standalone layer on T3 Code. Do not fork or patch T3 Code. Talk to it over the public `/mcp` surface and MCP Events.

## Run locally

```bash
pnpm install
pnpm run doctor
pnpm dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). Leave `T3_MCP_URL` unset to use the labeled simulator. `pnpm dev` generates local Studio Bus tokens and the Vite proxy injects the write token.

## Checks

```bash
pnpm typecheck
pnpm test
pnpm build
pnpm run doctor
pnpm run doctor -- --json
```

GitHub Actions runs the same typecheck, test, and build on every push and pull request.

## Add a read-only MCP adapter

1. Keep the adapter read-only. Do not call mutating T3 tools such as `t3_thread_launch` or `t3_thread_send`.
2. Map inbound events in `packages/t3-adapter/src/map.ts`. Scope IDs by environment. Expiry, cancellation, and neutral resolution must never become approval.
3. Reconcile with `t3_thread_list` on boot, cursor gap, and reconnect. Do not use `t3_thread_read` for snapshots; reading a child result can mark it delivered.
4. Publish mapped events onto the Studio Bus. Keep simulator provenance separate from live T3 state.
5. Add unit tests in `packages/t3-adapter/test`.

## Add a Living Lab agent card

1. Add the agent kind and model family in `packages/shared/src/types.ts` and the vendored copy in `apps/lab/src/shared.ts`.
2. Add the cast member in `packages/studio-bus/src/simulator.ts` and `apps/lab/src/localLab.ts`.
3. Give the card a distinct sprite in `apps/lab/src/Sprite.tsx` and avatar treatment in `apps/lab/src/avatars.ts`.
4. Keep simulated cards labeled `SYNTHETIC`. Pair Up stays a scripted demo.
5. Run `pnpm typecheck`, `pnpm test`, and `pnpm build`.

## Defensive rules

Keep the localhost bind, fail-closed scoped tokens, CORS allowlist, public ID redaction, and simulator isolation. Never print secret values in logs, doctor output, or screenshots.
