# Security

R2-T3 is designed for a trusted local machine. Keep live credentials, the bus and its dev proxy off public networks. The [standalone simulator](./CONTRIBUTING.md#standalone-lab) is suitable for a public demo with synthetic data.

## T3 access

- `pnpm dev:t3` requests only `orchestration:read` through T3’s public OAuth flow. Check the T3 host before granting access. Sign in on the same computer as the launcher. The callback binds to a temporary loopback port, uses PKCE and checks the issuer and state.
- A broader grant is rejected and revocation is attempted immediately. The launcher keeps an accepted temporary grant in memory and revokes it on normal shutdown, including Ctrl+C. After an abrupt termination or a revocation warning, remove the session in **T3 Code → Sharing & access**.
- For unattended use, supply a read-only MCP OAuth access token through `T3_MCP_TOKEN` and its exact endpoint through `T3_MCP_URL`. You own the lifetime and permissions of a supplied token. R2-T3 never revokes it. A T3 pairing code is for the consent screen.
- The adapter permits only event discovery, polling and `t3_thread_list`. It uses HTTPS outside loopback, rejects embedded credentials and does not follow redirects. All decisions and changes to real work happen in T3 Code.

## Local boundaries

The bus listens at `127.0.0.1:8787` by default. The dev launcher restricts both services to loopback. The proxy adds a server-side read credential and receives a write credential only for the simulator. Treat access to the local proxy as access to that view. Other processes and users on the same computer may be able to reach it.

- With `pnpm start`, set distinct random `STUDIO_BUS_READ_TOKEN` and `STUDIO_BUS_WRITE_TOKEN` values as needed. The write credential includes reads. `STUDIO_BUS_TOKEN` is a combined fallback. Protected routes without a matching credential fail closed. The health endpoint discloses mode and update time.
- The bus checks browser origins against `STUDIO_BUS_ORIGINS`. For a network deployment provide TLS, authentication and access controls in front of the service. CORS alone cannot restrict non-browser clients.
- An optional T3 [webhook receiver](./docs/STUDIO_BUS_PROTOCOL.md#signed-t3-webhooks) authenticates the raw body, message ID and timestamp with `T3_WEBHOOK_SECRET`. Use a dedicated secret that matches the subscribing MCP client’s `delivery.secret`. R2-T3 creates no webhook subscriptions.
- The simulator has its own journal. Its controls cannot operate a T3 thread. Browser dictation is optional and may send audio to the speech service used by your browser.

## Flow director

- The standard launchers, public static build and Qwen preview have no paid provider routes. The explicitly enabled Flow and phone modes run a separate HTTP handler on the lab’s IPv4 loopback server. Keep the server private. Its exact Host and Origin checks help protect against requests from other websites. Other software on your machine can still make requests and incur charges.
- Export provider keys only in the launcher’s shell. Never use a `VITE_` prefix, paste keys into the app or check them into source control. Use workspace-scoped keys, spending limits and a trusted machine. The T3 adapter and Studio Bus have no role in these requests.
- The built-in guide works without an API. Browser dictation can use a remote speech service. Drafting with Claude sends the idea, style and aspect ratio to Anthropic. Approving a direct take can send a rough idea to Claude and its new prompt straight to Google. Shape the prompt first if you want to review it. Gemini receives the prompt and frame settings. Provider terms, retention and billing apply. Requests have no automatic retries. Stopping a request cannot reverse a provider charge.
- The on-device renderer runs fixed drawing code in a worker, with a canvas fallback. A model can supply text and camera direction. The app never executes model output or fetches video URLs supplied by a model. The player can retry decoding the same local bytes. Video generation and playback never access the clipboard.
- Only **Export prompt** offers a clipboard handoff. **Copy & open Flow** puts your edited prompt on the system clipboard. It opens a fixed URL in a separate tab. Pasting the prompt shares it with Google. The lab keeps draft text and rendered video in page memory and excludes them from shelf storage, the journal and URLs.
- `pnpm studio:ai` runs a local Qwen model through a private Unix socket. Use a trusted executable and weights. The launcher passes neither provider keys nor T3 credentials to the child. It disables the model UI, disk caching and logs. The server holds model state in memory while running. Stop with Ctrl+C. In a private Cloud preview, an exact HTTPS preview host may use this writer. The platform must authenticate viewers before forwarding to the app. Never expose this service publicly.
- `pnpm studio:phone` requires the exact Tailscale Serve hostname and one login. Keep the listener on 127.0.0.1 and only use the [Serve identity proxy](https://tailscale.com/kb/1312/serve#identity-headers) with a dedicated origin. The app rejects missing or mismatched identities and Funnel requests. Only Serve can be trusted to strip untrusted identity headers. A process on the same machine could forge them, so use a trusted single-user host. Stop the proxy before releasing the port.

## Local data

The default bus journal lives under `packages/studio-bus/.r2-t3/`. Keep the journal and cursor files private. On POSIX systems new files use mode 0600. Stable opaque references allow observations to be matched across restarts. They still reveal timing, status and relationships. The bus records custom producer data and simulator messages, so never include secrets in them.

R2-T3 omits T3 transcripts, raw IDs, commands and titles from its journal. Setting `T3_SHOW_TITLES=1` on a loopback bus exposes titles to **every reader** through state and streamed snapshots for that session. Leave it unset when sharing a screen or recording a demo.

Journals grow with new events. To clear a local history, stop the bus and move the matching journal and its `.cursors` file together to a private archive. Restarting without them starts at the current T3 event position. Past activity and pending workflow requests may be unavailable.

## Reporting

Contact the repository owner privately. Remove tokens, consent URLs, webhook secrets, journal records, personal data and thread identifiers from reports and screenshots.
