import { question, routingNotice, simulatorOwner } from "./talk/routing.ts";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Approval, ApprovalDecision, LabState, StudioEvent } from "@r2-t3/shared";
import { postApproval, postControl, postNudge, postStatus } from "./api.ts";
import { BOT_IDS, PROFILES, botForAgent, findAgent, readBot, type Bot, type BotId } from "./bots.ts";
import { connectBus, type Feed } from "./connection.ts";
import { localLab } from "./localLab.ts";

export type { Link } from "./connection.ts";

export interface BotApproval extends Approval {
  bot: BotId;
}

export interface Lab extends Feed {
  mode: LabState["mode"];
  bots: Bot[];
  approvals: BotApproval[];
  nudge: (bot: BotId, text: string, channel: "text" | "voice") => Promise<void>;
  setPaused: (bot: BotId, paused: boolean) => Promise<void>;
  resolve: (approvalId: string, decision: ApprovalDecision) => Promise<void>;
  onSpeech: (listener: (bot: BotId, text: string) => void) => () => void;
}

export function useLab(): Lab | { unavailable: boolean } {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const latest = useRef<Feed | null>(null);
  const speechListeners = useRef(new Set<(bot: BotId, text: string) => void>());

  useEffect(() => {
    const update = (next: Feed, event?: StudioEvent) => {
      latest.current = next;
      setFeed(next);
      if (next.state.mode !== "simulator" || event?.type !== "agent.message" || event.payload.from === "operator") return;
      const bot = botForAgent(next.state, event.payload.agentId);
      if (!bot) return;
      for (const listener of speechListeners.current) listener(bot, event.payload.text);
    };
    if (__R2_USE_BUS__) return connectBus({ update, unavailable: () => setUnavailable(true) });

    const local = (state: LabState, event?: StudioEvent) => update({ state, link: "local" }, event);
    local(localLab.snapshot());
    const unsubscribe = localLab.subscribe(local, (event, state) => local(state, event));
    localLab.start();
    return () => {
      unsubscribe();
      localLab.stop();
    };
  }, []);

  const writable = useCallback(() => {
    const current = latest.current;
    if (!current || current.link === "reconnecting") throw new Error("the Studio Bus is reconnecting");
    if (current.state.mode !== "simulator") throw new Error("T3 is read-only");
    return current;
  }, []);

  const agentFor = useCallback((bot: BotId) => {
    const current = writable();
    const agent = findAgent(current.state, bot);
    if (!agent) throw new Error(`${PROFILES[bot].name} hasn’t checked in on the Studio Bus yet`);
    return { ...current, agent };
  }, [writable]);

  const setPaused = useCallback(async (bot: BotId, paused: boolean) => {
    const { agent, state, link } = agentFor(bot);
    if (link === "local") return localLab.setPaused(agent.id, paused);
    const rig = state.computers.find((computer) => computer.occupantId === agent.id);
    if (paused && rig?.mode === "running") return postControl(rig.stationId, "pause");
    if (!paused && rig?.mode === "paused") return postControl(rig.stationId, "resume");
    if (!paused && rig?.mode === "taken-over") return postControl(rig.stationId, "handback");
    return postStatus(agent, paused ? "paused" : "working");
  }, [agentFor]);

  const nudge = useCallback(async (bot: BotId, text: string, channel: "text" | "voice") => {
    const { agent, link } = agentFor(bot);
    if (!simulatorOwner("studio.assign", bot)) throw new Error("unknown simulator target");
    const notice = routingNotice(text);
    if (notice || question(text)) throw new Error(notice ?? "I read that as a question. Nothing sent.");
    if (agent.status === "taken-over") throw new Error("hand the computer back first");
    if (agent.status === "paused") throw new Error("resume this bot explicitly first");
    if (link === "local") return localLab.nudge(agent.id, text);
    await postNudge(agent.id, text, channel);
  }, [agentFor]);

  const resolve = useCallback(async (approvalId: string, decision: ApprovalDecision) => {
    if (writable().link === "local") throw new Error("the Studio Bus isn’t connected");
    await postApproval(approvalId, decision);
  }, [writable]);

  const onSpeech = useCallback((listener: (bot: BotId, text: string) => void) => {
    speechListeners.current.add(listener);
    return () => { speechListeners.current.delete(listener); };
  }, []);

  const state = feed?.state;
  const bots = useMemo(() => state?.mode === "simulator" ? BOT_IDS.map((id) => readBot(state, id)) : [], [state]);
  const approvals = useMemo(() => state?.mode === "simulator" ? state.approvals.flatMap((approval) => {
    const bot = botForAgent(state, approval.agentId);
    return bot ? [{ ...approval, bot }] : [];
  }) : [], [state]);

  if (!feed) return { unavailable };
  return { ...feed, mode: feed.state.mode, bots, approvals, nudge, setPaused, resolve, onSpeech };
}
