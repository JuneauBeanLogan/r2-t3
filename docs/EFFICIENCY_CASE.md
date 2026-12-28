# R2-T3 efficiency case

Modeled estimates for one human plus R2-T3. Full Amdahl's Law, Little's Law, and the stress-test audit live here. The GitHub landing page is [README.md](../README.md).

# Part 1: Why One Human + R2-T3 Breaks the Serial Chat Ceiling

**Status of the numbers.** Everything below is a modeled estimate. Nothing here is a benchmark or a measured result from R2-T3. Each figure is either arithmetic shown on the page or an assumption labeled as one. Section 1e lists every input so you can substitute your own.

**The claim.** In serial AI chat, the scarce resource is human attention, and the workflow spends it on waiting, re-reading, and relaying. Adding agents does not fix that. Lowering the attention cost of each agent-hour does, and so does letting agent-hours accumulate while the human is elsewhere.

## 1a. Amdahl's Law, with the human as the serial section

Split a unit of work into a serial fraction `s` and a parallelizable fraction `p = 1 - s`. With `N` parallel workers, Amdahl's Law gives:

```text
S(N) = 1 / (s + p/N)        S(∞) = 1/s
```

In human-in-the-loop coding, the serial section is you. Two people's worth of agents cannot read a diff with your judgment, and you cannot read two diffs at once.

**Modeled assumption: human-serial minutes per 60 minutes of total work**

| Human-serial activity | Serial chat | Parallel local threads | Event-driven (R2-T3) |
|---|---:|---:|---:|
| Prompting and specifying | 10 | 6 | 0.50 |
| Reading output | 10 | 5 | 0.60 |
| Switching and reloading context | 4 | 2 | 0.05 |
| Approving and unblocking | 3 | 1 | 0.35 |
| Waiting while nothing else advances | 3 | 1 | 0.00 |
| **Total** | **30** | **15** | **1.50** |
| **Serial fraction `s`** | **30/60 = 0.50** | **15/60 = 0.25** | **1.5/60 = 0.025** |

Feed those into the law (modeled estimate):

| `s` | S(2) | S(4) | S(8) | Ceiling 1/s |
|---:|---:|---:|---:|---:|
| 0.50 | 1.33 | 1.60 | 1.78 | **2** |
| 0.25 | 1.60 | 2.29 | 2.91 | **4** |
| 0.025 | 1.95 | 3.72 | 6.81 | **40** |

Worked example for serial chat at `N = 8`: `1 / (0.50 + 0.50/8) = 1 / 0.5625 = 1.78`.

Read `S` as the effective number of workstreams. At `s = 0.50`, eight agents deliver fewer than two, and infinitely many deliver exactly two. That is the serial chat ceiling: **one laptop, one tab, and about 1 to 2 effective workstreams.**

It also exists only while you are at the desk. For a builder with a day job, assume 3 to 4 focused hours a day:

```text
3.0 / 24 = 12.5%
3.5 / 24 = 14.6%
4.0 / 24 = 16.7%
```

For roughly 83% to 88% of every day, the system does nothing. Amdahl's Law has no term for that, because it assumes the machine is on. So there are two separate problems: a high serial fraction, and a low duty cycle.

## 1b. Little's Law and the context-switch tax

Little's Law relates items in a system (`L`), arrival rate (`λ`), and time each item spends there (`W`):

```text
L = λ × W
```

**Babysitting N tabs.** Modeled assumptions:

- `T = 12 min`: how long an agent runs before it needs you
- `c = 4 min`: cost of one visit, made of 1.5 min to reload context and 2.5 min to read and act

You can serve at most `1/c = 0.25` visits per minute, or 15 per hour. You saturate at:

```text
N* = (T + c) / c = 16 / 4 = 4 tabs
```

Past four tabs, `λ` is pinned at 0.25, so Little's Law sets the cycle time: `W = N / 0.25`.

| Tabs `N` | Cycle time `W` | Agent idle, waiting for you | Agents actually working (`N × T/W`) | Human load |
|---:|---:|---:|---:|---:|
| 3 | 16 min | 0 min | 2.25 | 75% |
| 4 | 16 min | 0 min | 3.0 | 100% |
| 6 | 24 min | 8 min | 3.0 | 100% |
| 8 | 32 min | 16 min | 3.0 | 100% |

*Modeled estimate. It assumes evenly spaced arrivals. Random arrivals make queues form earlier.*

Three consequences follow:

1. **Opening more tabs stops working at four.** Six tabs or sixty, three agents are working and the rest are in line for your eyes.
2. **At saturation, `15 × 1.5 = 22.5` minutes of every hour go to reloading context.** That is 37.5% of desk time spent remembering where you were.
3. **The two laws agree.** The serial fraction here is `c / (T + c) = 4/16 = 0.25`, and Amdahl's ceiling `1/s = 4` is exactly the saturation point `N*`.

**Event-driven exception handling.** Now the human is woken only for approvals, 2FA or takeover, and architectural taste. Modeled assumptions for one day at 96 gross agent-hours (derived in 1c):

| Human event | Count per day | Minutes each | Total |
|---|---:|---:|---:|
| One-thumb decision cards | 24 | 1.25 | 30 min |
| Deep reviews (architecture, taste) | 8 | 7.5 | 60 min |
| Takeovers, including 2FA | 4 | 2.5 | 10 min |
| **Exceptions subtotal** | **36** | | **100 min** |
| Planning blocks | 2 | 25 | 50 min |
| **Total attention** | | | **150 min = 2.5 h** |

*Modeled estimate. The card count assumes 2 agent-hours per work item, so 96/2 = 48 items, half of which raise a card.*

Over an assumed 16 waking hours (960 min):

```text
λ = 36 / 960 = 0.0375 events per minute, about one every 27 minutes
exception load = 100 / 960 = 10.4% of waking time

If a card waits W = 30 min:    L = 0.0375 × 30  = 1.1 open decisions
If a card waits W = 120 min:   L = 0.0375 × 120 = 4.5 open decisions
```

Even with two-hour response times, which is what a day job looks like, about four or five decisions are open at once. Each sits on a card that carries its own context, so none has to live in your head.

Babysitting the same day by hand means one visit per 12 minutes of agent work:

```text
96 agent-hours × 5 visits/hour = 480 visits
480 visits × 4 min = 1,920 min = 32 human-hours
```

There are 24 hours in a day. **At this volume, manual supervision is not merely tiring. It is arithmetically impossible.**

## 1c. Duty cycle and the compute-to-attention ratio

**Definitions**

| Symbol | Meaning |
|---|---|
| `N` | Average active parallel streams while the system is running |
| `D` | Duty cycle, the fraction of 24 hours those streams run |
| `y` | Verification yield, the fraction of agent-hours whose output survives |
| `A` | Captive human attention, in hours per day |
| `G = 24 × N × D` | Gross agent-hours per day |
| `V = G × y` | Verified agent-hours per day |
| `Λ = V / A` | Leverage: verified agent-hours per hour of attention |
| `M = Λ / Λ₁` | Leverage multiplier relative to Rung 1 |

An agent-hour is **verified** when its output passed automated checks or cross-review by another agent, and received a human decision wherever one was required. Work that was discarded, duplicated, or redone counts as zero.

**Regime A: waking-only serial chat**

```text
G = 24 × 1 × 0.125 = 3 agent-hours/day
V = 3 × 0.80       = 2.4 verified
Λ = 2.4 / 3.0      = 0.8 verified agent-hours per attention-hour
```

This is generous to the baseline. The ledger in 1a says a serial-chat hour is only half agent work, so strict accounting would credit 1.5 agent-hours instead of 3. We credit the full 3, which cuts R2-T3's apparent advantage in half.

**Regime B: multi-machine, always-on bots, one event bus (central case)**

```text
G = 24 × 5 × 0.80 = 96 agent-hours/day
V = 96 × 0.55     = 52.8 verified
Λ = 52.8 / 2.5    = 21.1 verified agent-hours per attention-hour
M = 21.1 / 0.8    = 26.4× modeled, not measured
```

We assume a *lower* yield than serial chat, 0.55 against 0.80. Unattended agents waste more work, and the model says so.

**The modeled range**

| Case | N | D | y | A (h) | Gross | Verified | Leverage Λ | Multiplier |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Serial chat | 1 | 12.5% | 0.80 | 3.0 | 3.0 | 2.4 | 0.8 | 1.0× |
| R2-T3, low | 4 | 85% | 0.50 | 4.0 | 81.6 | 40.8 | 10.2 | 12.8× |
| R2-T3, central | 5 | 80% | 0.55 | 2.5 | 96.0 | 52.8 | 21.1 | 26.4× modeled, not measured |
| R2-T3, high | 8 | 85% | 0.60 | 4.0 | 163.2 | 97.9 | 24.5 | 30.6× |

*Modeled estimate.* That is roughly 40 to 100 verified agent-hours a day, and a **10× to 30×** jump in leverage.

**Where the central 26.4× comes from**

```text
parallelism     5 / 1         = 5.00×
duty cycle      0.80 / 0.125  = 6.40×
yield           0.55 / 0.80   = 0.69×   (a loss)
attention       3.0 / 2.5     = 1.20×
product                       = 26.4× modeled, not measured
```

The largest factor is the clock. A machine that keeps working through the night contributes more than any increase in stream count.

**Why stress goes down while output goes up.** In the central case, attention falls from 180 minutes a day to 150. The bigger change is what those minutes buy:

```text
serial chat:  180 min / 2.4 verified  = 75 min of attention per verified agent-hour
R2-T3:        150 min / 52.8 verified = 2.8 min of attention per verified agent-hour
```

The character of the work changes too. A raw terminal wall asks you to work out whether anything is wrong, what it is, and what to do. A decision card arrives with the first two answered. You make 36 bounded decisions and hold two planning blocks, and no part of the job consists of watching.

This does depend on discipline. In the low and high cases above, attention rises to 4 hours. Lower stress comes from an escalation policy that holds, not from the software's existence.

## 1d. The seven rungs compared

**Modeled estimates.** Formula, applied identically to every row:

```text
M = [ (24 × N × D × y) / A ] / 0.8
```

| Rung | Active Parallel Streams | Duty Cycle (% of 24h) | Human Babysitting Tax | Bottleneck Removed | Effective Leverage Multiplier |
|---|---:|---:|---|---|---:|
| 1. MacBook + iPhone | 1 | 12.5% | 3.0 h/day (75 min per verified agent-hour) | Baseline | **1.0×** |
| 2. + T3 Code | 3 | 12.5% | 3.0 h/day (26.7 min) | One serial thread | **2.8×** |
| 3. + Linux boxes | 4 | 20% | 3.5 h/day (16.8 min) | Laptop heat, memory, and lid | **4.5×** |
| 4. + Tailscale | 4 | 30% | 3.5 h/day (11.2 min) | Network location | **6.7×** |
| 5. + Fleet Manager | 4 | 50% | 3.25 h/day (6.8 min) | Human as scheduler | **11.1×** |
| 6. + Always-on cloud bots | 5 | 70% | 4.5 h/day (6.4 min) | No coverage while you're away | **11.7×** |
| 7. R2-T3 | 5 | 80% | 2.5 h/day (2.8 min) | Human as message bus | **26.4× modeled, not measured** |

**Assumed inputs and derived values (modeled estimates)**

| Rung | N | D | y | A (h) | G | V | Λ | Why these values |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| 1 | 1 | 0.125 | 0.80 | 3.00 | 3.0 | 2.40 | 0.80 | 3 desk hours, everything read by a human |
| 2 | 3 | 0.125 | 0.75 | 3.00 | 9.0 | 6.75 | 2.25 | Below the 4-tab saturation point |
| 3 | 4 | 0.20 | 0.65 | 3.50 | 19.2 | 12.48 | 3.57 | Jobs outlive the lid, then the queue drains; SSH overhead |
| 4 | 4 | 0.30 | 0.65 | 3.50 | 28.8 | 18.72 | 5.35 | Queue can be refilled from anywhere |
| 5 | 4 | 0.50 | 0.60 | 3.25 | 48.0 | 28.80 | 8.86 | Backlog drains overnight without hand placement |
| 6 | 5 | 0.70 | 0.50 | 4.50 | 84.0 | 42.00 | 9.33 | Bots mostly listen, so all four add one average stream; duplicated work lowers yield; human relays context |
| 7 | 5 | 0.80 | 0.55 | 2.50 | 96.0 | 52.80 | 21.12 | Same streams; shared context recovers some yield; relaying ends |

Look at Rung 6. Verified output rises 46% (28.8 to 42.0), attention rises 38% (3.25 to 4.5 hours), and leverage barely moves. **Adding brilliant agents without a shared nervous system buys output by spending the human.** Rung 7 adds no streams at all, and leverage still grows 2.3×. That gap is the reason R2-T3 exists.

## 1e. How to audit these numbers

Replace any value below and re-run the formula in 1d.

| Assumption | Value used |
|---|---|
| Focused desk time | 3 h/day baseline; 3 to 4 h range |
| Serial minutes per 60 | 30 / 15 / 1.5, itemized in 1a |
| Agent run time before needing a human, `T` | 12 min |
| Visit cost, `c` | 1.5 min reload + 2.5 min act |
| Waking hours | 16 |
| Work item size | 2 agent-hours |
| Share of items raising a card | 50% |
| Deep reviews, takeovers, planning blocks per day | 8, 4, 2 |
| Minutes per card, review, takeover, planning block | 1.25, 7.5, 2.5, 25 |
| Card response time, `W` | 30 min; 120 min when away |
| `N`, `D`, `y`, `A` per rung | Table in 1d |

**Consistency check.** Rung 7 implies a serial fraction of `A / (A + G) = 2.5 / 98.5 = 0.025`, matching the 0.025 used in 1a.

**Stress test of the central case (modeled estimate)**

| Change | Multiplier |
|---|---:|
| Duty cycle halved to 40% | 13.2× |
| Attention doubled to 5 h | 13.2× |
| Yield cut to 0.25 | 12.0× |
| All three at once | 3.0× |

To reach 10×, yield must be at least `10 × 0.8 × 2.5 / 96 = 20.8%`. If your unattended agents produce less usable work than that, fix the yield before adding machines.

**What the model leaves out**

- **Value per hour.** A verified agent-hour is not an engineer-hour. This model compares workflows and does not price labor.
- **Money.** Hardware, power, and subscriptions are excluded.
- **Backlog.** 96 agent-hours consume about 48 well-specified work items a day. If you cannot supply them, `D` falls.
- **Correlated failure.** One bad specification can waste several streams at once.

---

# Part 2: The Ladder of Leverage

Seven rungs. Each one is a system boundary, the bottleneck it removes, and the next bottleneck it exposes. You can stop on any of them and still have something useful.

All leverage figures are modeled estimates from the table in 1d.

## Rung 1: Just a MacBook + an iPhone

*Late evening, after the day job. The kitchen table is the lab. One chat window is open, the fans are loud, and the battery is at the wrong end of its range. You close the lid to go to bed, and the work stops with it.*

**What you have.** One capable machine, one serial conversation, and a phone that can ask questions but cannot reach the work. For short prompts and small edits, this is excellent.

**What breaks.** Three things share one failure domain: the interface, the compute, and the session state. The agent waits while you read. You wait while it builds. When the lid closes, all three go away together.

**Why the next piece exists.** The first limit you hit is not hardware. It is that a single chat has a single thread of control, so concurrency has to come before horsepower.

> **Modeled leverage: 1.0×** (the baseline)

## Rung 2: Add T3 Code

*The same table, but now three threads are running. One refactors, one writes tests, one chases a bug. Each has its own worktree, so none of them is standing on another's files.*

**What you have.** The real foundation. T3 Code provides the provider harnesses, git worktrees, structured multi-thread coding, diff review, and model switching. It also provides an `/mcp` endpoint, MCP Events, and remote tunnels, which matter a great deal at Rung 7.

The architectural move is isolation. A worktree per thread turns parallel agents from a merge hazard into a review queue, and the diff becomes the unit of human judgment in place of the transcript.

**What breaks.** Every thread still draws on one laptop's cores, memory, and battery. A heavy swarm makes the machine you are typing on unpleasant to type on. And it still sleeps when closed.

**Why the next piece exists.** The interface should be light and mobile. The compute should be neither. They need to live on different machines.

> **Modeled leverage: 2.8×**

## Rung 3: Add Linux Boxes

*A headless box sits on a shelf with no monitor and nothing to look at. Outside it is dark and very cold. Inside, a test suite is running, and nobody is in the room.*

**What you have.** Dedicated workhorses that absorb builds, tests, and swarms. The MacBook goes quiet and becomes what it should be, a control surface. Job lifetime is no longer tied to lid state.

This is where Alaska shapes the design. When the nights are long and the builder is at work all day, a machine that needs watching is a liability. A machine worth owning keeps running when nobody is looking.

**What breaks.** The compute is scattered. Each box has its own address, its own keys, and its own idea of which network it lives on. Away from home, you are back to jump hosts and half-remembered SSH configs, and an empty queue stays empty until you return.

**Why the next piece exists.** You own enough compute. You cannot reliably address it.

> **Modeled leverage: 4.5×**

## Rung 4: Add Tailscale

*You are standing in line somewhere with the phone in your hand. The box at home finished its job an hour ago. You give it the next one before the line moves.*

**What you have.** An encrypted peer-to-peer mesh in which the iPhone, the MacBook, and every Linux box behave like one private LAN from anywhere. There is no port forwarding and nothing exposed to the public internet.

T3 Code's remote tunnels already make a session reachable. The mesh solves a different problem by giving every *machine* a stable address, so anything built above it can assume the whole fleet is one hop away. Location stops being a variable in the design.

**What breaks.** You now have a private supercomputer with a human scheduler. You decide which box takes the build. You notice, too late, that one is out of disk. You exhaust one model subscription while another sits idle all week.

**Why the next piece exists.** Placement and quota balancing are scheduling problems, and scheduling is a poor use of a person.

> **Modeled leverage: 6.7×**

## Rung 5: Add a Fleet Manager

*Overnight, a box fills up and gets cleaned. A job moves to a quieter machine. One provider's quota runs low, so the next task goes to another. You learn about all of it in the morning, or never.*

**What you have.** Automated orchestration over two resource pools:

- **Machines:** CPU, RAM, and disk hygiene, with work routed to idle boxes.
- **Paid model capacity:** Claude, Codex/Astra, Gemini, and Grok quotas used in balance, so none is starved while another is maxed out.

The second pool is easy to overlook. Unused subscription quota is idle compute you have already paid for.

**What breaks.** The fleet is very good at coding work you have already defined. It does not do continuous research, take in new requests, handle outreach, cross-check claims, or tell you that something changed while you were away.

**Why the next piece exists.** Some work has no natural start or end. It needs residents, not jobs.

> **Modeled leverage: 11.1×**

## Rung 6: Add Always-On Cloud Bots

*Four in the morning, long before the sun. A question arrives and is triaged. A draft gets sharper. A build plan gains a missing part. The house is asleep and the crew is not.*

**What you have.** Specialists with distinct strengths. Dot, Muse, Duet, and Grok Bot are resident in the cloud around the clock. Astra and Gemini are the deep technical and multimodal talent they work alongside.

| Teammate | Role | Character |
|---|---|---|
| **Grok Bot** | Foundational builder | SpaceX-style aerospace engineer, assembling the chassis everything else bolts onto |
| **Duet** (Claude) | Architect and writer | A goofy little warm-terracotta poet with a very sharp pencil |
| **Dot** | Intake and coordination | Always at the door, always knows what came in |
| **Muse** | Social and creative loops | A chaotic social-media gremlin, on purpose |
| **Astra** | Deep technical work | Handles the "quantum physics" end of the problem |
| **Gemini** | Multimodal work | The enigmatic wunderkind; it does something inexplicable, and it works |

**What breaks.** You have a brilliant orchestra in separate soundproof rooms. Each bot lives in its own chat, and none can hear the others. You copy a finding from one window into the next, restate the decision you made an hour ago, and have no live view of who is doing what.

You have stopped being the scheduler and become the message bus. In the model, attention climbs to its worst point on the ladder, 4.5 hours a day, and leverage goes almost flat.

**Why the next piece exists.** Another agent would make this worse. The missing component is the one that connects them.

> **Modeled leverage: 11.7×**

## Rung 7: Why They All Converge into R2-T3

*The phone is in your pocket. On its screen, if you looked, a small lab is busy: engineers on the chassis, a terracotta poet at the drafting table, a gremlin up to something. You don't look, because nothing needs you. Then it taps your shoulder once. You read one card, press one button, and put it away.*

**What you have.** One open-source add-on layer on top of T3 Code, made of five parts:

| Component | What it does | Why it is shaped that way |
|---|---|---|
| **Studio Bus** | One event bus for every bot | Context is published once instead of pasted N times |
| **T3 Adapter** | Reads T3 Code through MCP Events | It is read-only, so observing the work cannot alter it |
| **Living Lab** | iPhone-first, full-screen PWA; agents are characters on a lab floor | Fleet state is legible at a glance, without parsing logs |
| **Computer controls** | Pause, Take Over, Hand Back, Nudge, Approve | Five verbs, all reachable by thumb |
| **Liora** | One shared voice | Many agents, one point of contact |

The bus changes the topology. With `k` agents in separate chats, there are up to `k(k-1)/2` pairs of context for a human to keep in sync. For the six teammates above, that is `6 × 5 / 2 = 15` pairs. On a bus, each agent has one connection, so there are 6, and none of them runs through you.

The Living Lab has an engineering purpose as well. Every model family looks unmistakably different, yet all of them belong to one cohesive holon, our R2-D2. You can tell who is working, who is stuck, and who is waiting by looking at the room.

**What still needs you.** Approvals, takeovers, 2FA, and taste. Those are the parts that should have been yours all along.

**Why this is the convergence point.** Each earlier rung removed a bottleneck and moved the load onto the human. T3 Code gave you more threads to read, Linux gave you more machines to track, and the bots gave you more conversations to relay. R2-T3 removes the relay itself.

We built the thing using the thing. It is one real step closer to Jarvis.

> **Modeled leverage: 26.4× modeled, not measured** (modeled range 12.8× to 30.6×)

---

# Part 3: GitHub README Copy Blocks

## Block A: Opening hook

```markdown
# R2-T3

**Built in Alaska · 64.8°N**

Up here the winter dark is long, the cold punishes waste, and a machine earns its
place by running when nobody is watching. R2-T3 is an open-source layer on top of
T3 Code that puts your whole AI crew on one event bus and one living lab floor on
your phone. The intended design is that agents coordinate with each other, and the droid taps your shoulder
only when a human decision matters.

*We built the thing using the thing.* — J Logan K
```

## Block B: Architecture

Each arrow names the bottleneck removed by the rung it leads into. The ASCII table beside it is the same ladder, top rung first.

**Mermaid**

```mermaid
flowchart BT
    R1["1. MacBook + iPhone<br/>interface"]
    R2["2. T3 Code<br/>threads, worktrees, diffs, MCP Events"]
    R3["3. Linux boxes<br/>headless 24/7 compute"]
    R4["4. Tailscale<br/>private encrypted mesh"]
    R5["5. Fleet Manager<br/>machines + model quotas"]
    R6["6. Always-on cloud bots<br/>Dot, Muse, Duet, Grok Bot"]

    R1 -->|"Rung 2 removes: one serial thread"| R2
    R2 -->|"Rung 3 removes: laptop heat, RAM, and lid"| R3
    R3 -->|"Rung 4 removes: network location"| R4
    R4 -->|"Rung 5 removes: human as scheduler"| R5
    R5 -->|"Rung 6 removes: no coverage while you're away"| R6

    subgraph R7["7. R2-T3: one holon"]
        ADAPTER["T3 Adapter<br/>read-only"]
        BUS["Studio Bus"]
        LAB["Living Lab<br/>iPhone PWA, controls, Liora"]
        ADAPTER --> BUS
        BUS --> LAB
    end

    R2 -.->|"MCP Events"| ADAPTER
    R6 -->|"Rung 7 removes: human as message bus"| BUS
    LAB <-->|"only when it matters"| HUMAN(["You"])
```

**ASCII**

```text
+---+---------------------------+--------------------------------+
| # | LAYER                     | BOTTLENECK REMOVED             |
+---+---------------------------+--------------------------------+
| 7 | R2-T3                     | human as message bus           |
| 6 | Always-on cloud bots      | no coverage while you're away  |
| 5 | Fleet Manager             | human as scheduler             |
| 4 | Tailscale                 | network location               |
| 3 | Linux boxes               | laptop heat, RAM, and lid      |
| 2 | T3 Code                   | one serial thread              |
| 1 | MacBook + iPhone          | (baseline)                     |
+---+---------------------------+--------------------------------+

Inside rung 7:

T3 Code --MCP Events--> T3 Adapter (read-only) --+
                                                 +--> Studio Bus --> Living Lab <--> You
Dot, Muse, Duet, Grok Bot -----------------------+
```

## Block C: Efficiency table

**Modeled estimates, not benchmarks.** Leverage is verified agent-hours per hour of human attention, relative to serial chat:

```text
M = [ (24 × streams × duty cycle × yield) / attention hours ] / 0.8
```

| Rung | Active Parallel Streams | Duty Cycle (% of 24h) | Human Babysitting Tax | Bottleneck Removed | Effective Leverage Multiplier |
|---|---:|---:|---|---|---:|
| 1. MacBook + iPhone | 1 | 12.5% | 3.0 h/day (75 min per verified agent-hour) | Baseline | **1.0×** |
| 2. + T3 Code | 3 | 12.5% | 3.0 h/day (26.7 min) | One serial thread | **2.8×** |
| 3. + Linux boxes | 4 | 20% | 3.5 h/day (16.8 min) | Laptop heat, memory, and lid | **4.5×** |
| 4. + Tailscale | 4 | 30% | 3.5 h/day (11.2 min) | Network location | **6.7×** |
| 5. + Fleet Manager | 4 | 50% | 3.25 h/day (6.8 min) | Human as scheduler | **11.1×** |
| 6. + Always-on cloud bots | 5 | 70% | 4.5 h/day (6.4 min) | No coverage while you're away | **11.7×** |
| 7. R2-T3 | 5 | 80% | 2.5 h/day (2.8 min) | Human as message bus | **26.4× modeled, not measured** |

Assumed yield by rung: 0.80, 0.75, 0.65, 0.65, 0.60, 0.50, 0.55. Halve the duty cycle, double the attention, and cut Rung 7's yield to 0.25 all at once, and the model still gives 3.0×. Bring your own numbers.

## Block D: Quick Start and closer

````markdown
## Quick Start

R2-T3 sits on top of T3 Code, so have T3 Code running first.

```bash
git clone https://github.com/JuneauBeanLogan/r2-t3.git
cd r2-t3
```

You do not need the whole ladder on day one. Start with the rung you are on.

## Why Star This

- **It targets the real bottleneck.** More agents do not help when a human relays every
  message. R2-T3 replaces the relay with a bus.
- **It respects the foundation.** T3 Code does the coding work. The adapter is read-only.
- **It fits in one hand.** Pause, Take Over, Hand Back, Nudge, Approve.
- **It shows its math.** Every efficiency figure is a labeled model you can rerun and
  argue with.
- **It has a soul.** Aerospace engineers, a terracotta poet, a quantum mind, an
  inexplicable wunderkind, and one gremlin, all aboard the same droid.

Star it if you want your machines working through the night and your attention back
in the morning.

---

**Built in Alaska · 64.8°N**
Made in the long dark by **J Logan K**, for machines that keep running when nobody
is watching.

*We built the thing using the thing.*
````
