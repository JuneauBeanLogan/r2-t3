# R2-T3

See every coding agent you have running, find the one that is stuck, and answer it. Built on [T3 Code](https://github.com/pingdotgg/t3code).

[![The R2-T3 workshop: desks with agents at work and a small blue and white droid](docs/workshop.jpg)](https://r2t3.dev)

**[Drive the demo](https://r2t3.dev)**. It runs in your browser, on a phone too. The agents in it are pretend.

## What works today

| | |
| --- | --- |
| The workshop at r2t3.dev | Playable demo. Keyboard, touch or controller. |
| Monitor for real T3 Code threads | Runs from source. It only reads: it never starts, messages or stops a thread. |
| Answering a real thread from a desk | Not yet. |
| The workshop with your own threads | [Download the alpha](https://github.com/JuneauBeanLogan/r2-t3/releases). It only looks: it can't send anything to an agent. |

## Run the workshop on your own threads

You need Node 18 or newer, and T3 Code running on a Mac or Linux. Download `r2-t3-workshop.zip` from [Releases](https://github.com/JuneauBeanLogan/r2-t3/releases), then:

```sh
unzip r2-t3-workshop.zip
cd r2-t3-workshop
node r2t3.mjs
```

## Run the monitor

The code is on [`gpt-6/t3-integration`](https://github.com/JuneauBeanLogan/r2-t3/tree/gpt-6/t3-integration) until it moves to `main`. The [readme there](https://github.com/JuneauBeanLogan/r2-t3/blob/gpt-6/t3-integration/README.md) has the steps.

Found something broken or confusing? [Tell us](https://r2t3.dev/feedback/).

MIT licensed. Independent project, not affiliated with T3 Tools, Inc.
