# James’s private Beta quickstart

**Live control is on HOLD.** Observe only. Do not launch, message, pause, approve, stop or reassign real work. A green smoke check grants no access and does not clear a public release.

## 1. Check the Mac offline

In Terminal, open the project folder. Use Node 24, pnpm 10 and a prepared workspace with dependencies. Build the monitor and check it offline.

```sh
VITE_STUDIO_BUS=true pnpm build
node --test scripts/beta-smoke.test.mjs
pnpm beta:smoke
```

Look for six passing tests and a JSON receipt with `"result":"PASS"`, four denied methods and `"upstreamWrites":0`. The six machines are local fakes. Four are live, one keeps its last thread after going stale, and one never connects. Even `t3-live` here describes the fixture. The check stops its servers automatically. If it fails, stop here and share only the receipt.

## 2. Open the Mac monitor only with separate read access

1. Ask the owner to verify each MCP address and the existing `orchestration:read` grant for that machine. In your secret manager, store a JSON array with one object per machine. Each object needs `environmentId`, `label`, `mcpUrl` and, if required, its own `token` (the raw value without a Bearer prefix). Use HTTPS outside loopback.
2. Have the secret manager inject that array into the Mac terminal as `T3_MCP_ENVIRONMENTS`. Leave `T3_MCP_TOKEN`, `T3_MCP_URL`, `T3_MCP_URLS` and title sharing unset. Never commit tokens, type them into a shell command or send them to the phone.
3. Run `pnpm beta:preflight` and `pnpm beta:start --dry-run` offline. These check configuration only. With permission to contact those hosts, run `pnpm beta:preflight -- --live-probe`. For a sanitized report use `pnpm --silent beta:diagnose -- --live-probe --json`.

Each probe sends one read-only MCP `events/list` request per host with a three-second timeout and no retries or redirects. Match `host-1` to the first array entry, and so on.

| Result | What to do |
| --- | --- |
| READY | HTTP 2xx. Confirm actual thread sync in the monitor. |
| AUTH_REQUIRED | HTTP 401 or 403. Check that host’s approved read-only token in the injected array. |
| UNREACHABLE | Check Tailscale, DNS and whether T3 MCP is listening on the configured host and port. |
| HTTP_ERROR | Check the MCP path and service response, including any redirects. |

Zero ready hosts fails the check. Partial availability warns. Resolve failures before launching. The Lab serves consolidated read-only state at `/api/state` and updates at `/api/events`. Live-control POST requests stay blocked with HTTP 405.

With separate approval for read-only access, run `pnpm beta:start` and open `http://127.0.0.1:5173` on the Mac. Check for **T3 · Read only** and the expected machines. Simulator means rehearsal. Stale means last known data. Degraded means a current view is unavailable. Stop if the source or access level is wrong.

## 3. View privately on iPhone

Connect both devices to your private Tailscale network. This route needs an existing approved SSH login to the Mac with port forwarding and an iPhone SSH app that keeps a tunnel open in Safari.

1. In the SSH app, connect to the Mac’s Tailscale name with your Mac account. Verify the host key.
2. Add a **local** forward from iPhone `127.0.0.1:5173` to Mac `127.0.0.1:5173`. Keep the tunnel running.
3. In Safari, open `http://127.0.0.1:5173`. Confirm the same read-only label and host states as on the Mac. If the tunnel sleeps, reconnect and reload.

Keep the bus and lab on loopback. Never expose them through Funnel or a public proxy. The separate `studio:phone` workshop has no fleet connection. To finish, close Safari, disconnect the tunnel and press Control-C in the Mac terminal. Run `unset T3_MCP_ENVIRONMENTS` when finished.
