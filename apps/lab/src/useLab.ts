import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Approval, ApprovalDecision, LabState, StudioEvent } from "@r2-t3/shared";
import { fetchState, postApproval, postControl, postNudge, postStatus, subscribeBus } from "./api.ts";
import { BOT_IDS, PROFILES, botForAgent, findAgent, readBot, type Bot, type BotId } from "./bots.ts";
import { localLab } from "./localLab.ts";

/** live: on the Studio Bus. reconnecting: the bus went quiet. local: the in-browser studio. */
export type Link = "live" | "reconnecting" | "local";

export interface BotApproval extends Approval {
  bot: BotId;
}

export interface Lab {
  link: Link;
  mode: LabState["mode"];
  bots: Bot[];
  approvals: BotApproval[];
  nudge: (bot: BotId, text: string, channel: "text" | "voice") => Promise<void>;
  setPaused: (bot: BotId, paused: boolean) => Promise<void>;
  resolve: (approvalId: string, decision: ApprovalDecision) => Promise<void>;
  /** Hear what the four bots say. Returns an unsubscribe function. */
  onSpeech: (listener: (bot: BotId, text: string) => void) => () => void;
}

/** How often to look again for a bus that was not there, in ms. After that, only when the tab wakes up. */
const RETRIES = [3_000, 8_000, 20_000];
const DROP_GRACE_MS = 8_000;

export function useLab(): Lab {
  const [state, setState] = useState<LabState>(() => localLab.snapshot());
  const [link, setLink] = useState<Link>("local");
  const linkRef = useRef<Link>("local");
  const stateRef = useRef(state);
  const firstLook = useRef<Promise<void>>(Promise.resolve());
  const speechListeners = useRef(new Set<(bot: BotId, text: string) => void>());

  useEffect(() => {
    let closed = false;
    let stopSource: () => void = () => {};
    let retryTimer: number | undefined;
    let dropTimer: number | undefined;
    let attempt = 0;
    let looking = false;

    const changeLink = (next: Link) => {
      linkRef.current = next;
      setLink(next);
    };
    const takeState = (next: LabState) => {
      stateRef.current = next;
      setState(next);
    };
    const takeEvent = (event: StudioEvent, next: LabState) => {
      takeState(next);
      if (event.type !== "agent.message" || event.payload.from === "operator") return;
      const bot = botForAgent(next, event.payload.agentId);
      if (!bot) return;
      for (const listener of speechListeners.current) listener(bot, event.payload.text);
    };

    const goLocal = () => {
      stopSource();
      window.clearTimeout(dropTimer);
      changeLink("local");
      takeState(localLab.snapshot());
      const unsubscribe = localLab.subscribe(takeState, takeEvent);
      localLab.start();
      stopSource = () => {
        unsubscribe();
        localLab.stop();
      };
    };

    const goLive = (snapshot: LabState) => {
      stopSource();
      attempt = 0;
      changeLink("live");
      takeState(snapshot);
      stopSource = subscribeBus({
        onState: takeState,
        onEvent: takeEvent,
        onOpen: () => {
          window.clearTimeout(dropTimer);
          if (linkRef.current === "reconnecting") changeLink("live");
        },
        onDrop: (gone) => {
          const fallBack = () => {
            goLocal();
            lookAgain();
          };
          window.clearTimeout(dropTimer);
          if (gone) {
            fallBack();
            return;
          }
          changeLink("reconnecting");
          dropTimer = window.setTimeout(fallBack, DROP_GRACE_MS);
        },
      });
    };

    const look = async () => {
      if (looking || linkRef.current !== "local") return;
      looking = true;
      try {
        const snapshot = await fetchState();
        if (!closed) goLive(snapshot);
      } catch {
        if (!closed) lookAgain();
      } finally {
        looking = false;
      }
    };
    const lookAgain = () => {
      const delay = RETRIES[attempt];
      window.clearTimeout(retryTimer);
      if (delay === undefined) return;
      attempt += 1;
      retryTimer = window.setTimeout(() => void look(), delay);
    };
    const wake = () => {
      if (document.visibilityState === "visible") void look();
    };

    goLocal();
    firstLook.current = look();
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);

    return () => {
      closed = true;
      stopSource();
      window.clearTimeout(retryTimer);
      window.clearTimeout(dropTimer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
    };
  }, []);

  const agentFor = useCallback((bot: BotId) => {
    const agent = findAgent(stateRef.current, bot);
    if (!agent) throw new Error(`${PROFILES[bot].name} hasn’t checked in on the Studio Bus yet`);
    return agent;
  }, []);

  const setPaused = useCallback(
    async (bot: BotId, paused: boolean) => {
      await firstLook.current;
      const agent = agentFor(bot);
      if (linkRef.current === "local") {
        localLab.setPaused(agent.id, paused);
        return;
      }
      // A bot sitting at the computer rig is paused through the rig, so the two never disagree.
      const rig = stateRef.current.computers.find((computer) => computer.occupantId === agent.id);
      if (paused && rig?.mode === "running") return postControl(rig.stationId, "pause");
      if (!paused && rig?.mode === "paused") return postControl(rig.stationId, "resume");
      if (!paused && rig?.mode === "taken-over") return postControl(rig.stationId, "handback");
      return postStatus(agent, paused ? "paused" : "working");
    },
    [agentFor],
  );

  const nudge = useCallback(
    async (bot: BotId, text: string, channel: "text" | "voice") => {
      await firstLook.current;
      const agent = agentFor(bot);
      if (linkRef.current === "local") {
        localLab.nudge(agent.id, text);
        return;
      }
      // The bus wakes a nudged bot but leaves its rig paused. Resume first so both agree.
      if (agent.status === "paused" || agent.status === "taken-over") await setPaused(bot, false);
      await postNudge(agent.id, text, channel);
    },
    [agentFor, setPaused],
  );

  const resolve = useCallback(async (approvalId: string, decision: ApprovalDecision) => {
    if (linkRef.current === "local") throw new Error("the Studio Bus isn’t connected");
    await postApproval(approvalId, decision);
  }, []);

  const onSpeech = useCallback((listener: (bot: BotId, text: string) => void) => {
    speechListeners.current.add(listener);
    return () => {
      speechListeners.current.delete(listener);
    };
  }, []);

  const bots = useMemo(() => BOT_IDS.map((id) => readBot(state, id)), [state]);
  const approvals = useMemo(
    () =>
      state.approvals.flatMap((approval) => {
        const bot = botForAgent(state, approval.agentId);
        return bot ? [{ ...approval, bot }] : [];
      }),
    [state],
  );

  return { link, mode: state.mode, bots, approvals, nudge, setPaused, resolve, onSpeech };
}
