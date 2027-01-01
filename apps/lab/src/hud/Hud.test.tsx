import { renderToStaticMarkup } from "react-dom/server";
import { DEFAULT_FLEET, type LabState } from "@r2-t3/shared";
import { expect, it } from "vitest";
import { BoardWall } from "../office/BoardWall.tsx";
import { sampleMonitor } from "../office/sample.ts";
import { Datapad, Glance } from "./Hud.tsx";
import { hudModel } from "./model.ts";

const host = {
  label: "Zamboni", cpus: 12, load: [.7, .5, .4] as [number, number, number], memory: { total: 64 * 1024 ** 3, free: 60 * 1024 ** 3 },
  uptimeSeconds: 90_000, sampledAt: new Date().toISOString(), receivedAt: Date.now(),
};
const local: LabState = { ...sampleMonitor(), agents: [], approvals: [], fleet: DEFAULT_FLEET };
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

it("leads the simulator rail with sourced readings and keeps the board wall and its button", () => {
  const html = renderToStaticMarkup(<BoardWall state={local} link="local" hud={hudModel(local, "local", { host })} />);
  expect(html).toContain('aria-label="Shared Studio Board Wall"');
  expect(html.match(/<button/g)).toHaveLength(1);
  const page = text(html);
  expect(page.indexOf("Datapad")).toBeLessThan(page.indexOf("Shared Studio Board Wall"));
  // The newest card sits above the crew, and its link points at the wall.
  expect(page.indexOf("Board:")).toBeLessThan(page.indexOf("Crew"));
  const target = /href="#([^"]+)"/.exec(html)![1]!;
  expect(html).toContain(`id="${target}" tabindex="-1"`);
  for (const words of ["0 Alerts SIM", "Crew SIM Since last update", "Approvals SIM 0 pending", "Board SIM 0 reviews pending",
    "Fleet machines SIM Simulated, not measured", "Quotas SIM", "Reset times — NOT REPORTED", "Serving host HOST",
    "0.70 load, 1 min Zamboni, 12 CPUs", "4.0 of 64.0 GB", "1d 1h", "Other machines, measured — NOT REPORTED",
    "Tokens · Cost · CI · PR · Merge gate — NOT REPORTED", "Board: no updates yet SIM Board Wall ↓",
    "Form Cross-Model Group Project", "Built in Alaska · 64.8°N", "J Logan K · @JuneauBeanLogan"]) expect(page).toContain(words);
});

it("gives the monitor a read-only rail with dashes where T3 reports nothing", () => {
  const state: LabState = { ...sampleMonitor(), mode: "t3-live" };
  const page = renderToStaticMarkup(<BoardWall state={state} link="live" hud={hudModel(state, "live")} />);
  expect(page).not.toMatch(/<button|<form|<input|>SIM</);
  const words = text(page);
  for (const line of ["2 Alerts LIVE", "Threads LIVE", "4 of 6 shown, requests first", "Board — NOT REPORTED", "Board: — NOT REPORTED",
    "Fleet machines — NOT REPORTED", "Quotas — NOT REPORTED", "Serving host — NOT REPORTED"]) expect(words).toContain(line);
  // Announcements belong to the wall and the dock. A ticking clock must not add its own.
  expect(renderToStaticMarkup(<Datapad model={hudModel(state, "live")} active />)).not.toMatch(/role="(status|alert)"|aria-live/);
  expect(text(renderToStaticMarkup(<Datapad model={hudModel(state, "reconnecting")} active />))).toContain("3 Alerts STALE");
});

it("shows memory as unreported where the host gives no honest figure", () => {
  const model = hudModel(local, "local", { host: { ...host, memory: { total: host.memory.total, free: null } } });
  const words = text(renderToStaticMarkup(<Datapad model={model} active />));
  expect(words).toContain("Memory used — NOT REPORTED");
  expect(words).not.toContain("of 64.0 GB");
});

it("lists notices without counting them", () => {
  const state: LabState = { ...sampleMonitor(), mode: "t3-live", agents: [], approvals: [], historyGapAt: new Date().toISOString() };
  const html = renderToStaticMarkup(<Datapad model={hudModel(state, "live")} active />);
  expect(html).toContain('data-tone="clear"');
  expect(text(html)).toContain("0 Alerts LIVE Nothing needs you right now Notice: Event history has a gap");
});

it("sums up the office in one button on a phone and in a passive rail on a desktop", () => {
  const model = hudModel(sampleMonitor(), "local", { host, cast: [] });
  const phone = renderToStaticMarkup(<Glance model={model} active wide={false} />);
  expect(phone.match(/<button/g)).toHaveLength(1);
  expect(phone).toContain('aria-label="Open datapad. SIM. 2 working, 1 waiting, 2 alerts"');
  expect(phone).not.toContain("<dialog");
  // The monitor allows no control words, including in a label.
  expect(phone).not.toMatch(/Approve|Deny|Pause|Nudge|Send|Launch|Stop/);
  const wide = renderToStaticMarkup(<Glance model={model} active wide />);
  expect(wide).not.toContain("<button");
  expect(text(wide)).toContain("HOST 0.70 Zamboni · 1 min load");
  expect(text(wide)).toContain("1 Waiting");
  expect(wide + phone).not.toContain("Needs OK");
});

it("keeps asking for your OK on the simulator's own crew", () => {
  const state: LabState = { ...local, approvals: [{
    id: "one", agentId: "grok-bot", stationId: "review-desk", title: "Run it", detail: "", command: "redacted",
    status: "pending", requestedAt: new Date().toISOString(), resolvedAt: null,
  }] };
  const phone = renderToStaticMarkup(<Glance model={hudModel(state, "local")} active wide={false} />);
  expect(phone).toContain("1 needs your OK, 1 alert");
  expect(text(phone)).toContain("1 Needs OK");
});
