# R2-T3 HUD information spec

Owner ask (J, Dec 30 2026, 9:35 PM AKST): "let's push hard to make it incorporate more information in the heads up display. I see these clickbait thumbnails on twitter all the time that look really cool something like that but actually useful information not just clickbait noise."

Reading: borrow the X-thumbnail visual language (bold hierarchy, big numerals, punchy color callouts, annotated badges, dense but readable at a glance) and spend it only on true, live, actionable data. No decoration, no invented numbers.

## Where it lives

- **The Office**: the dense HUD. Desktop gets a datapad rail; phones get a compact glance strip plus an expandable datapad sheet.
- **Ambient layer**: a thin status rail is allowed on The Office only.
- **Talk to R2-T3**: stays calm and low-clutter at rest. No HUD there.
- Activity and Threads are unchanged.

## Source badges

Every value carries where it came from, in text, not color alone:

| Badge | Meaning |
|---|---|
| `SIM` | Produced by the local or bus simulator. |
| `LIVE` | Read from a connected T3 Code monitor. |
| `STALE` | Last snapshot: the bus is reconnecting, T3 is degraded, or any one host is not live, since totals combine hosts. |
| `HOST` | Measured on the machine serving this preview, read-only. |
| `NOT REPORTED` | The data does not exist in any source. Shown as a dash, never guessed. |

History gaps and a repaired journal tail are permanent records. They are listed as notices and never counted or colored as alerts.

Inferred plans stay labeled as drafts. The HUD is read-only: it never nudges, approves, pauses, or dispatches.

## Data, in priority order

| # | Item | Source | Notes |
|---|---|---|---|
| 1 | Alerts needing J: bots waiting on approval, blocked bots, stale or degraded hosts, journal warnings, history gaps | `state.approvals`, `state.agents`, `state.environments`, `state.journal`, `state.historyGapAt`, `lab.link` | Big count. Zero is shown as zero, not hidden. |
| 2 | Crew board: each of Dot, Claude, Grokbot, Muse with status, current task, model family, time since last update | `lab.bots`, `state.agents` | Elapsed is "since last update" because no task-start time exists. Say so. |
| 3 | Threads: active, waiting, blocked, paused counts | `state.agents` where kind is `t3-thread` | Monitor mode only; simulator shows crew instead. |
| 4 | Approvals queue depth and oldest pending age | `state.approvals` | |
| 5 | Last board decision and review state | `state.board.recent`, `state.board.projects` | Review pending is the "who still has to acknowledge" signal that exists. |
| 6 | Fleet machines: load, CPU headroom, temperature, worktrees | `state.fleet` | Simulator defaults, so `SIM`. |
| 7 | Serving host: load average, CPU count, memory used, uptime | New read-only `GET /api/hud/host` from the dev/preview server on the host | `HOST`. Only the machine serving the page. Other machines are `NOT REPORTED`. Loopback requests only. Named only if it is a published fleet label. Memory is `NOT REPORTED` on macOS. |
| 8 | Quota meters per model family | `state.fleet[].quotas` | `SIM`. Reset times are not in any source: `NOT REPORTED`. |
| 9 | Tokens and cost | none | `NOT REPORTED`. |
| 10 | CI and PR state, merge gate | none in the app | `NOT REPORTED`. |

## Look

R2 astromech datapad on an Alaska night: deep obsidian `#05080F`, ceramic white type, chamfered frames, hairline ticks, IBM Plex Mono for numerals. Big numerals for counts, small caps labels, one accent per state (working, waiting, blocked). Origin stamp `Built in Alaska · 64.8°N`, signature `J Logan K · @JuneauBeanLogan`. No Santa kitsch. Touch targets at least 44px. Respect reduced motion.

## Guardrails

- Questions, negations and quoted examples never become whiteboard orders or dispatches.
- No real writes from the simulator. Real dispatch still needs explicit review of action, target and environment.
- Dot's Live-Control HOLD and the six Dot skins stay as they are.
