import { useCallback, useEffect, useRef, useState } from "react";
import type { ApprovalDecision } from "@r2-t3/shared";
import { PROFILES, type BotId } from "../bots.ts";
import type { Lab } from "../useLab.ts";
import { converse, list, sentence, type Step } from "./converse.ts";
import type { Order } from "./whiteboard.ts";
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
  /** Hand the orders out as drawn. Otherwise R2-T3 reads the message first and uses them only if it can't place it. */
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

  const rehearsalNote = useCallback(() => {
    if (rehearsalTold.current) return "";
    rehearsalTold.current = true;
    return "\nThese actions stay in the simulator. T3 Code connections are read only.";
  }, []);

  /** Hands out the whiteboard's orders and says who got what. One bot being out of reach doesn't stop the rest. */
  const deliver = useCallback(
    async (orders: Order[], channel: "text" | "voice", submitted: number) => {
      const pausedBefore = labRef.current.bots.filter((bot) => bot.mood === "paused").map((bot) => bot.id);
      const sent: Order[] = [];
      const missed: string[] = [];
      for (const order of orders) {
        try {
          await run({ do: "nudge", bot: order.bot, text: order.text }, channel, submitted);
          sent.push(order);
        } catch (error) {
          missed.push(`${PROFILES[order.bot].name} didn’t get “${order.title}”: ${error instanceof Error ? error.message : "something went wrong"}.`);
        }
      }
      topic.current = sent.length === 1 ? sent[0]!.bot : null;
      if (sent.length) received.current?.(sent);

      const byTitle = new Map<string, BotId[]>();
      for (const { bot, title } of sent) byTitle.set(title, [...(byTitle.get(title) ?? []), bot]);
      const lines = [...byTitle].map(([title, bots]) => `${sentence(list(bots))}: ${title}`);
      const woken = sent.map((order) => order.bot).filter((bot) => pausedBefore.includes(bot));
      if (woken.length > 0) lines.push(`${sentence(list(woken))} ${woken.length === 1 ? "was" : "were"} paused, so this starts things up again.`);
      return {
        text: [...lines, ...missed].join("\n") + (sent.length > 0 ? rehearsalNote() : ""),
        watch: sent.length ? sent : undefined,
      };
    },
    [rehearsalNote, run],
  );

  const send = useCallback(
    (text: string, channel: "text" | "voice", plan?: Plan) => {
      const said = text.trim();
      if (!said || labRef.current.link === "reconnecting") return;
      const submitted = connection.current;
      const context = about;
      add({ from: "you", text: said });
      setAbout(null);
      setPendingTurns((count) => count + 1);

      queue.current = queue.current.then(async () => {
        if (!plan?.firm) await wait(520);
        if (submitted !== connection.current || labRef.current.link === "reconnecting") {
          setPendingTurns((count) => count - 1);
          return;
        }
        if (plan?.firm) {
          add({ from: "r2", ...await deliver(plan.orders, channel, submitted) });
          setPendingTurns((count) => count - 1);
          return;
        }
        const { bots, approvals, link, mode } = labRef.current;
        const turn = converse(said, { bots, approvals, link, mode, about: context, topic: topic.current });
        topic.current = turn.topic ?? context;
        if (turn.waiting) setAbout(turn.waiting);
        let answer: { text: string; watch?: Assignment[] } = { text: turn.text };
        try {
          for (const step of turn.steps) await run(step, channel, submitted);
          const orders = turn.steps.filter((step) => step.do === "nudge");
          if (orders.length) {
            received.current?.(orders);
            answer = { text: turn.text + rehearsalNote(), watch: orders };
          }
          if (turn.lost && plan) answer = await deliver(plan.orders, channel, submitted);
        } catch (error) {
          answer = { text: `That didn’t go through. ${error instanceof Error ? error.message : "Try again in a moment."}` };
        }
        const roster = turn.roster ? bots.map(({ id, mood, label, task }) => ({
          bot: id, label: mood === "working" ? task || label : label,
        })) : undefined;
        add({ from: "r2", ...answer, roster });
        setPendingTurns((count) => count - 1);
      });
    },
    [about, add, deliver, rehearsalNote, run],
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
