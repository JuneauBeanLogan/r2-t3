# Contributing to R2-T3

R2-T3 runs alongside T3 Code. Keep changes in this repository and use public MCP interfaces. See [AGENTS.md](./AGENTS.md) for the repository rules, branch names and model attribution.

## Development

Use pnpm 10.33.4 and Node 24. CI covers Node 20, 22 and 24. The minimum supported versions on the older lines are 20.19.0 and 22.12.0.

```sh
pnpm install --frozen-lockfile
pnpm run doctor
pnpm dev
```

Open [the lab](http://127.0.0.1:5173). With no `T3_MCP_URL`, the simulator starts on the local Studio Bus. The dev launcher generates separate credentials for reading and writing. Vite reloads UI changes automatically. Restart the command after changing the bus or adapter.

For [workshop scenes and the sample monitor](./README.md#try-the-workshop), run `pnpm studio` in place of `pnpm dev`. Studio mode disables the API proxy and ignores `VITE_STUDIO_BUS` and bus credentials. Both launchers default to port 5173. Set `LAB_PORT` to use another port.

To exercise the read-only integration, use [the sign-in steps](./README.md#connect-to-t3-code). Check the server name on T3’s consent page. Use an isolated environment and synthetic data for screenshots and fixtures.

## Checks

```sh
pnpm typecheck
pnpm test
pnpm build
pnpm run doctor
pnpm --silent run doctor --json
pnpm exec playwright install chromium webkit --only-shell
pnpm test:e2e
pnpm test:e2e --browser=webkit
```

The [bus tests](./e2e/lab.spec.ts) run the real proxy and Studio Bus on loopback ports 4193 and 38973. The [workshop tests](./e2e/studio.spec.ts) and [Flow handoff tests](./e2e/flow.spec.ts) use a separate browser-only build on port 4194. The [cinema checks](./e2e/cinema.spec.ts) exercise real browser MP4 encoding, playback, scrubbing, cancellation and live canvas fallback. The [connected director tests](./e2e/connected.spec.ts) run the actual HTTP handler on port 4195 with a [test-only provider stub](./e2e/fixture-providers.mjs). No T3 or provider account is needed. CI checks the shared contract and runs mobile Chromium and WebKit on Node 24.

## Changing an integration

- Keep the [MCP client](./packages/t3-adapter/src/mcp.ts) read-only. `t3_thread_read` can mark child results delivered. Use `t3_thread_list` to observe status.
- Test event discovery with Workflows enabled and disabled. Exercise out-of-order delivery, redelivery after restart and failed thread listing. Preserve the difference between a resolved request and an explicit approval.
- Use [shared types](./packages/shared/src/types.ts) for the bus contract. Copy contract changes to `apps/lab/src/shared.ts` for standalone builds. Keep UI-only state inside the lab.
- Label simulated actions, keep mobile targets at least 44 CSS pixels high, and check keyboard navigation, a narrow phone and reduced motion.
- For an independent producer, see the [typed example](./examples/custom-agent-adapter.ts) and [protocol](./docs/STUDIO_BUS_PROTOCOL.md).

## Standalone lab

Copy `apps/lab` with its npm lockfile into a separate directory. With bus credentials and `VITE_STUDIO_BUS` unset, run these commands there.

```sh
npm ci
npm test
npm run build
npm run preview
```

The resulting `dist` directory runs the local simulator without a bus or T3. A private build using `VITE_STUDIO_BUS=true` expects an authenticated same-origin proxy for `/api/` that streams SSE without buffering. Never put credentials into a `VITE_*` variable.

## Sending a change

Describe the problem, how to reproduce it and how you checked the fix. Include screenshots for visible changes, with private details removed. Keep the change small enough to review independently. Follow the commit trailer and pull request metadata examples in [AGENTS.md](./AGENTS.md).
