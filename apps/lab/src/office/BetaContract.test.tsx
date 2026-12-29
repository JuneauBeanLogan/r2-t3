import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { renderToStaticMarkup as render } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "../App.tsx";
import { BetaGuide } from "../BetaGuide.tsx";
import { ResearchPulse } from "../ResearchPulse.tsx";
import { Activity, Threads } from "./Live.tsx";
import { BoardWall } from "./BoardWall.tsx";
import { fleetSnapshot } from "./FleetInsights.tsx";
import { sampleMonitor } from "./sample.ts";
import triage from "./Triage.tsx?raw";
import insights from "./FleetInsights.tsx?raw";
const wall = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
const research = readFileSync(new URL("../research.css", import.meta.url), "utf8");
const guide = readFileSync(new URL("../beta-guide.css", import.meta.url), "utf8");

vi.mock("../dotSkins.ts", () => ({ useDotSkin: () => "classic" }));
vi.mock("../useMedia.ts", () => ({ useMedia: () => true }));
vi.mock("./useStack.ts", () => ({ useStack: () => ({ pins: [null, null, null], slot: null, director: {} }) }));
vi.mock("../useLab.ts", () => ({ useLab: () => feed }));
afterEach(() => vi.unstubAllGlobals());

function fixture(mode: "t3-live" | "t3-degraded") {
  const state = sampleMonitor(0);
  state.mode = mode;
  const id = "t3-thread_" + "a".repeat(26) + "abc123";
  state.agents = [{ ...state.agents[0]!, id, threadId: id, name: "Thread ABC123" }];
  state.approvals = [{ ...state.approvals[0]!, agentId: id, command: "Bearer private-canary" }];
  state.milestones = [];
  state.environments = [{ environmentId: "one", status: "stale", label: "https://secret.invalid",
    lastError: "Bearer private-canary" }];
  return { state, mode, link: "live" as const };
}
let feed: ReturnType<typeof fixture>;

const leak = /Bearer|private-canary|https:\/\/secret\.invalid/i;
function readOnly(html: string) {
  expect(html).not.toMatch(leak);
  expect(html).not.toMatch(/<(?:form|textarea)\b|<input\b(?![^>]*type="(?:search|checkbox)")/i);
  for (const [button] of html.matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/gi)) {
    const label = button.match(/aria-label="([^"]+)"/)?.[1] ?? button.replace(/<[^>]+>/g, "");
    expect(label.trim()).not.toMatch(/^(approve|deny|nudge|send|stop|launch|pitch|dismiss|spawn)\b/i);
  }
}

it.each(["t3-live", "t3-degraded"] as const)("keeps all %s surfaces observational", mode => {
  feed = fixture(mode);
  vi.stubGlobal("window", { location: { hash: "#office" } });
  const shell = render(<App />);
  // Render the actual monitor shell, including ThreadOffice and both mounted panels.
  expect(shell).toContain("data-monitor");
  expect(shell).toContain("Shared Studio Board Wall");
  expect(shell.match(/role="tabpanel"/g)).toHaveLength(3);
  expect(shell).toContain('aria-label="Beta Guide"');
  expect(shell).not.toMatch(/<dialog|guide-title|Readiness checklist|panel-talk/);
  readOnly(shell);
  readOnly(render(<BetaGuide lab={feed} tabs={["office", "activity", "threads"]} onClose={() => {}} />));
  for (const panel of [<BoardWall {...feed} />, <ResearchPulse {...feed} />]) {
    const html = render(panel);
    readOnly(html);
    expect(html).not.toMatch(/<button|<a\b/);
  }
  expect(JSON.stringify(fleetSnapshot(feed.state, 0))).not.toMatch(leak);
});

// Only the two byte-exact pre-integration blobs have known duplicate matches.
// Any edit (including the PR #3 and #9 fixes) activates strict uniqueness.
const digest = (text: string) => createHash("sha256").update(text).digest("hex");
const originalReference = digest(triage) === "4c9acc7d4f8ae967a4e318cd5d4c6a41a8f6dc424a37f0d85d840363ff7f527d";
const originalHeading = digest(insights) === "28f6117e565c438eb2aca4f41dd03340a03f09cc5695c94b3a8e4e15d1b30917";

it.each(["t3-live", "t3-degraded"] as const)("checks strict thread and heading locators in %s", mode => {
  const lab = fixture(mode);
  const threads = render(<Threads lab={lab} />);
  const activity = render(<Activity lab={lab} />);
  for (const html of [threads, activity]) {
    expect(html.match(/<summary>/g)).toHaveLength(1);
    expect(html.match(/>Thread ABC123</g)).toHaveLength(originalReference ? 2 : 1);
    expect(html.match(/<h2\b/g)).toHaveLength(1);
    expect(html).not.toMatch(/Beta Guide|guide-title/);
  }
  const headings = (html: string) => html.match(/<h[1-6]\b|role="heading"/g)?.length;
  expect(headings(threads)).toBe(originalHeading ? 2 : 1);
  expect(headings(activity)).toBe(originalHeading ? 4 : 3);
});

it("keeps board actions thumb-sized and all three surfaces motion-safe", () => {
  expect(wall).toMatch(/\.board-wall button\s*\{[^}]*min-height: 44px/);
  for (const [css, selector] of [[wall, ".board-wall"], [research, ".pulse-dialog"], [guide, ".beta-guide"]] as const) {
    const rule = css.split("@media (prefers-reduced-motion: reduce)")[1]?.split("}")[0];
    expect(rule).toContain(selector + " *");
    expect(rule).toContain("animation: none");
    expect(rule).toContain("transition: none");
  }
});
