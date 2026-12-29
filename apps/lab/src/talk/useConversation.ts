import { useCallback, useEffect, useRef, useState } from "react";
import type { ApprovalDecision } from "@r2-t3/shared";
import { PROFILES, type BotId } from "../bots.ts";
import type { Lab } from "../useLab.ts";
import { converse, list, samePendingRequest, sentence, type Step } from "./converse.ts";
import { rehearse } from "./rehearse.ts";
import type { Order } from "./whiteboard.ts";
import { question, routingNotice } from "./routing.ts";
import type { Assignment } from "../office/projects.ts";

export type Entry =
  | { id: number; at: number; from: "you"; text: string; to?: BotId }
  | { id: number; at: number; from: "r2"; text: string; roster?: { bot: BotId; label: string }[]; watch?: Assignment[] }
  | { id: number; at: number; from: "bot"; bot: BotId; text: string }
  | { id: number; at: number; from: "approval"; bot: BotId; approvalId: string; requestedAt: string; title: string; detail: string };

type NewEntry = Entry extends infer E ? (E extends Entry ? Omit<E, "id" | "at"> : never) : never;

/** What the whiteboard had drawn when the message was sent. */
export interface Plan {
  orders: Order[];
  /** A draft can never serve as a fallback after failed parsing. */
  firm: boolean;
}

export interface Conversation {
  entries: Entry[];
  thinking: boolean;
  about: BotId | null;
  setAbout: (bot: BotId | null) => void;
  send: (text: string, channel: "text" | "voice", plan?: Plan) => void;
  /** A nudge given in the office, so the reply makes sense when it lands here. */
  nudge: (bot: BotId, text: string) => Promise<void>;
  resolve: (approvalId: string, decision: ApprovalDecision) => Promise<void>;
}

/** After you give a bot something, its next line within this window counts as the reply. */
const REPLY_WINDOW_MS = 3 * 60_000;

const wait = (ms: number) => new Promise((done) => window.setTimeout(done, ms));

type Received = (orders: Assignment[]) => void;

export function useConversation(lab: Lab, onReceived?: Received): Conversation {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [pendingTurns, setPendingTurns] = useState(0);
  const [about, setAbout] = useState<BotId | null>(null);
  const nextId = useRef(1);
  const topic = useRef<BotId | null>(null);
  const awaiting = useRef(new Map<BotId, number>());
  const rehearsalTold = useRef(false);
  const queue = useRef<Promise<void>>(Promise.resolve());
  // A delayed turn must never execute on the other side of a reconnect.
  const connection = useRef(0);
  const labRef = useRef(lab);
  labRef.current = lab;
  const received = useRef(onReceived);
  received.current = onReceived;

  const add = useCallback((entry: NewEntry) => {
    const id = nextId.current++;
    setEntries((all) => [...all, { ...entry, id, at: Date.now() } as Entry]);
  }, []);

  const run = useCallback(async (step: Step, channel: "text" | "voice", submitted = connection.current) => {
    if (submitted !== connection.current) throw new Error("the Studio Bus connection changed");
    const { nudge, setPaused, resolve } = labRef.current;
    if (step.do === "nudge") {
      await nudge(step.bot, step.text, channel);
      if (submitted === connection.current) awaiting.current.set(step.bot, Date.now() + REPLY_WINDOW_MS);
    } else if (step.do === "pause") {
      await setPaused(step.bot, step.paused);
    } else {
      await resolve(step.approvalId, step.decision);
    }
  }, []);

  const current = useCallback((submitted: number) =>
    submitted === connection.current && labRef.current.mode === "simulator" && labRef.current.link !== "reconnecting", []);

  const rehearsalNote = useCallback(() => {
    if (rehearsalTold.current) return "";
    rehearsalTold.current = true;
    return "\nThese actions stay in the simulator. T3 Code connections are read only.";
  }, []);

  /** Hands out the whiteboard's orders and says who got what. One bot being out of reach doesn't stop the rest. */
  const deliver = useCallback(
    async (orders: Order[], channel: "text" | "voice", submitted: number) => {
      const result = await rehearse(orders, () => current(submitted), (order) =>
        run({ do: "nudge", bot: order.bot, text: order.text }, channel, submitted));
      const { sent } = result;
      const missed = result.missed.map(({ item, reason }) =>
        `${PROFILES[item.bot].name} didn’t get a confirmation for “${item.title}”. ${reason}.`);
      topic.current = sent.length === 1 ? sent[0]!.bot : null;
      if (sent.length) received.current?.(sent);

      const byTitle = new Map<string, BotId[]>();
      for (const { bot, title } of sent) byTitle.set(title, [...(byTitle.get(title) ?? []), bot]);
      const lines = [...byTitle].map(([title, bots]) => `${sentence(list(bots))}: ${title}`);
      return {
        text: [...lines, ...missed].join("\n") + (sent.length > 0 ? rehearsalNote() : ""),
        watch: sent.length ? sent : undefined,
      };
    },
    [current, rehearsalNote, run],
  );

  const send = useCallback(
    (text: string, channel: "text" | "voice", plan?: Plan) => {
      const said = text.trim();
      if (!said || labRef.current.link === "reconnecting" || labRef.current.mode !== "simulator") return;
      const pending = labRef.current.approvals.filter((item) => item.status === "pending").map((item) => ({ ...item }));
      const reviewed = plan?.firm && !question(said) && !routingNotice(said)
        ? plan.orders.map((order) => ({ ...order })) : undefined;
      if (plan && !reviewed?.length) {
        add({ from: "r2", text: "Review the draft before assigning it. Nothing sent." });
        return;
      }
      const submitted = connection.current;
      const context = about;
      add({ from: "you", text: said });
      setAbout(null);
      setPendingTurns((count) => count + 1);

      queue.current = queue.current.then(async () => {
        if (!reviewed) await wait(520);
        if (submitted !== connection.current || labRef.current.link === "reconnecting" || labRef.current.mode !== "simulator") {
          setPendingTurns((count) => count - 1);
          return;
        }
        if (reviewed?.length) {
          add({ from: "r2", ...await deliver(reviewed, channel, submitted) });
          setPendingTurns((count) => count - 1);
          return;
        }
        const { bots, approvals, link, mode } = labRef.current;
        const turn = converse(said, { bots, approvals, link, mode, about: context, topic: topic.current });
        const deciding = turn.steps.some((step) => step.do === "resolve");
        if (deciding && !samePendingRequest(pending, approvals)) {
          add({ from: "r2", text: "The request changed. Review the current approval card. Nothing sent." });
          setPendingTurns((count) => count - 1);
          return;
        }
        topic.current = turn.topic ?? context;
        if (turn.waiting) setAbout(turn.waiting);
        let answer: { text: string; watch?: Assignment[] } = { text: turn.text };
        const { sent, missed } = await rehearse(turn.steps, () => current(submitted), (step) =>
          run(step, channel, submitted));
        const orders = sent.filter((step) => step.do === "nudge");
        if (missed.length) {
          const who = (step: Step) => step.do === "resolve" ? "Approval" : PROFILES[step.bot].name;
          answer = { text: [
            ...sent.map((step) => `${who(step)} confirmed.`),
            ...missed.map(({ item, reason }) => `${who(item)} unconfirmed. ${reason}.`),
          ].join("\n") };
          topic.current = orders.length === 1 ? orders[0]!.bot : null;
        }
        if (orders.length) {
          received.current?.(orders);
          answer = { text: answer.text + rehearsalNote(), watch: orders };
        }
        const roster = turn.roster ? bots.map(({ id, mood, label, task }) => ({
          bot: id, label: mood === "working" ? task || label : label,
        })) : undefined;
        add({ from: "r2", ...answer, roster });
        setPendingTurns((count) => count - 1);
      });
    },
    [about, add, current, deliver, rehearsalNote, run],
  );

  const nudge = useCallback(
    async (bot: BotId, text: string) => {
      await run({ do: "nudge", bot, text }, "text");
      received.current?.([{ bot, text }]);
      add({ from: "you", text, to: bot });
    },
    [add, run],
  );

  const resolve = useCallback(
    async (approvalId: string, decision: ApprovalDecision) => {
      try {
        await labRef.current.resolve(approvalId, decision);
      } catch (error) {
        add({ from: "r2", text: `That answer didn’t go through: ${error instanceof Error ? error.message : "something went wrong"}. Try again in a moment.` });
      }
    },
    [add],
  );

  const { onSpeech } = lab;
  useEffect(
    () =>
      onSpeech((bot, text) => {
        const until = awaiting.current.get(bot);
        if (until === undefined) return;
        awaiting.current.delete(bot);
        if (Date.now() <= until) add({ from: "bot", bot, text });
      }),
    [onSpeech, add],
  );

  const asked = useRef(new Set<string>());
  useEffect(() => {
    for (const approval of lab.approvals) {
      const key = `${approval.id}@${approval.requestedAt}`;
      if (approval.status !== "pending" || asked.current.has(key)) continue;
      asked.current.add(key);
      add({ from: "approval", bot: approval.bot, approvalId: approval.id, requestedAt: approval.requestedAt, title: approval.title, detail: approval.detail });
    }
  }, [lab.approvals, add]);

  // Say so once if the bus drops mid-conversation, and once when it returns.
  const lastLink = useRef<"live" | "dropped" | null>(null);
  useEffect(() => {
    if (lab.link === "live") {
      if (lastLink.current === "dropped") add({ from: "r2", text: "The Studio Bus simulator is back." });
      lastLink.current = "live";
    } else if (lab.link === "reconnecting" && lastLink.current === "live") {
      lastLink.current = "dropped";
      connection.current++;
      awaiting.current.clear();
      add({ from: "r2", text: "The Studio Bus disconnected. You can keep drafting. Unsent actions won’t retry automatically." });
    }
  }, [lab.link, add]);

  return { entries, thinking: pendingTurns > 0, about, setAbout, send, nudge, resolve };
}

export function approvalLine(bot: BotId, title: string): string {
  return `${PROFILES[bot].name} needs your OK: ${title}.`;
}
