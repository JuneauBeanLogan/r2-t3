# R2-T3 private beta

**HOLD for live control and public release.** This plan targets the integration line at `843e85f7f1f0444f91235ae36b4ab62c7dd4236f`. [PR 1](https://github.com/JuneauBeanLogan/r2-t3/pull/1) is 51 commits behind that baseline at `567653d`. Keep the projector, the read-only monitor, and the standalone lab contracts intact. Recheck both heads and the active owners before integrating patches.

## Design principle

Give one idea to a calm studio. Show who owns it, who challenged it, the evidence that changed the plan, and the one decision that still needs a human. Show a chair waiting for its owner. Constant availability should cost no attention while nothing has changed.

Claude Duet, Dot, Muse and Grok Bot are the intended always-on assistants. Astra and Neon can join as identified T3 participants. Skydive is off the roster. A character, a model family or a fresh timestamp alone cannot establish identity, capability or presence. “One bot to orchestrate” describes the goal. No third-party service is implied to work.

## Gate for a private, simulator-only beta

A new tester must be able to rehearse a request from Talk, see its owner in Office and follow a challenge to evidence. Every screen and recording must show the source. Nothing in this beta may dispatch live work. A green build by itself never lifts this hold.

| Milestone and ownership | Depends on | Evidence required before moving on |
| --- | --- | --- |
| M1 · Contracts, roster, routing and CI. FSD Astra owns the isolated patch. | Pinned integration head and no overlap with the app owner | Both shared contracts byte-identical. Claude Duet present and no scheduled Skydive. Board station normalizes. All negative prompts across five contexts yield zero orders and zero action steps. Named, valid assignments retain their owners. One type check per project per Node version. |
| M2 · Event history and attribution. Studio Bus and adapter owners to confirm. | M1 schemas, recorded fixtures, separate authorization for a real read-only check | Replay interrupted, duplicate, expired and out-of-order events with no duplicate application. Recover a complete snapshot after a gap. Distinguish reconnecting, degraded, simulator and read-only. Validate every receipt against environment, thread and requested run. A different run never closes a task. |
| M3a · Desktop board. Office owner to confirm. | M1 cards and M2 offline event fixtures | Each visible move, critique and group is explainable by an event. No synthetic card presented as live. Keyboard and reduced motion expose the same owner, evidence and blocker. Pass 390 × 844 and desktop with no lost controls and minimum 44px tap targets. |
| M3b · Slack bridge. Separate owner to confirm. | M2 replay, identity mapping, private channel and access verification, explicit authorization | Start with offline fixtures. Duplicate, edited, missing-parent and self-echo messages cannot dispatch or create new evidence. Verify split scopes and keep secrets off clients. No connection under the current hold. |
| Independent acceptance. Dot and Muse are requested reviewers, pending fresh review. | A single reviewed revision and results for all preceding gates | Rerun the original witness cases on the same revision. Show a known bad owner, stale approval and duplicate receipt each fail. Then obtain explicit fresh decisions on the fixes. |

## Mechanical checks to run early

- Compare `packages/shared/src/types.ts` with `apps/lab/src/shared.ts`. Keep the standalone lab usable without a workspace install.
- Run `pnpm typecheck`, `pnpm test`, `pnpm --filter @r2-t3/lab run bundle` and `pnpm run doctor`. The integration CI matrix checks four workspace projects, examples and browser tests. Reusing those checks removes the four repeated compiler runs per Node job. The ordinary `pnpm build` remains self-checking outside CI.
- In an isolated fixture environment with the existing browsers, run `pnpm test:e2e` and `pnpm test:e2e --browser=webkit`. WebKit emulation is separate from physical iPhone evidence.
- Verify Enter, Send, Assign and late dictation corrections. Questions, quotes, negations, unavailable services, parsing failures and stale approvals produce no actions. After a changed assignment, show the surviving owner and require review again. On partial failure show the actual successes and misses. Never resume a paused assistant implicitly.
- Test cross-family critique against the original author and artifact. Require new evidence after three hops, one lead, two or three independent families, distinct jobs, a verification gate and a stop rule. Block duplicates, stale leases and unknown identities. Only a current owner may renew a claim. A human correction invalidates the previous approval.
- Treat 78/78 as an archived run-attribution replay across 25 threads. Five assignments had no matching first check. It does not measure work quality or prove a live adapter. Recheck that fixture set if available and log exclusions. Collect a fresh observation-only sample before considering automation.

## M1b · Company assistants and verification

The first useful experiment is one editable music-search draft. Keep the destination, proposed query, target and source visible. Under the current hold, the only valid external results are unavailable, ambiguous or review. Ask for clarification when intent is uncertain. Do not open a vendor, copy a draft, or send it automatically. A2A is one possible future transport. No specific vendor protocol is assumed.

- The studio owns its four rehearsal seats. A copied identity, a model name or an external declaration cannot acquire one. Recognizing a company name can explain a refusal. It cannot grant a capability.
- `resolveService` accepts JSON declarations, separate host-owned grants and a structured request. Require one exact provider, vendor, capability, target and environment. Check connection state on both sides. Every external match stops at review, even when a provider lists no approval requirement. The simulator starts with zero third-party grants and zero third-party providers.
- Use a new fixture such as `archive.lookup` to prove the policy works without adding vendor-specific branches. The lab's English hints have limited coverage. Neither source names nor generated text are trusted inputs for control.
- A future real path needs separately authorized service evidence, identity and freshness checks, a human review of action, target, environment and consequences, and a new authorization check at submission. Never auto-retry an uncertain outcome.

The project skills in `.agents/skills/` help choose what to build, how to show it and what an observation proves. They grant no access. Describe them as available only after the relevant host has loaded them.

### Test evidence

Run `node --test scripts/beta-checks.test.mjs` and, in a clean checkout, `node scripts/beta-gate.mjs "$EXPECTED_SHA"`. Supply the full candidate commit from an independent record. A patch on a dirty working tree is not an exact-commit result. In pull request CI, `GITHUB_SHA` identifies the checkout being tested. Record any different PR head separately.

The gate discovers workspace test scripts, runs the complete Vitest suites once and compares their output with tracked test files. A wrong revision, dirty tree, skipped or missing file, failed child, malformed report or zero tests fails the check. If a test script changes, review the runner. Keep the independent type, build, doctor and browser checks. Browser or device results require their own receipts.

Seeded tests vary when a correction lands, whether the first recipient fails and whether a reconnect interrupts delivery. They exercise the local whiteboard and rehearsal loop. Server event ordering, duplicate receipt IDs, lease expiry and cross-machine consistency still belong to M2.

### Timing a change

Use a separate session for each surface and scenario. Set A and B to two distinct full revision IDs. Generate a blank schedule with `node scripts/beta-trials.mjs plan "$A" "$B" web draft-visible device-alias browser-build`. Preserve a copy before filling the records. Choose `iphone-web` only for a physical phone running the web app. Never pool emulation, desktop, phone and native results.

Keep the device, browser build, display settings, local simulator fixture, network conditions and cache policy fixed. Warm both versions equally. Run five blocks in A, B, B, A order. Each case starts from the same state.

- `talk-loaded` starts on local navigation and ends on the first painted Talk composer with the Simulator label.
- `draft-visible` starts on the last input event of “Dot, plan the next release” and ends on the first painted draft naming Dot.
- `office-visible` starts on the Office tap and ends on the first painted Office with the owner and source visible.

Record elapsed milliseconds and a distinct local trace or frame-range reference per trial. Keep the raw recording and any invalid trials. If a block is interrupted, document it and start a separate complete series. Never drop a slow result. Read the filled JSON with `node scripts/beta-trials.mjs report "$A" "$B" < trials.json`. The summary reports each block's mean B minus mean A and the median of those differences. Negative means lower latency. Synthetic data tests arithmetic only. Inspect the source traces before making a performance claim.

## Evidence and release

For each run record the exact commit, source, fixture version, command, exit status, omissions and reviewer. Compare solo and cross-family work on matched tasks. Track corrected mistakes, elapsed time, duplicate actions, cost and human rereads. Keep the simpler path if critique adds no verified value.

Natural-language service detection is a conservative English heuristic. It can miss new expressions or decline valid local requests. It must never become the authorization boundary. A service capability is only a candidate. Unsupported requests stay unsent. A future connected action requires a separate review of the exact action, target, environment and consequences. A changed target or stale source cancels it. The independent live-control hold, authorization and a real filmed iPhone-to-fleet demonstration are separate gates. No X launch before the film.
