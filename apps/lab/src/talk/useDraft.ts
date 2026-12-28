import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { useSpeech, type Speech } from "./useSpeech.ts";

export interface Draft {
  text: string;
  field: RefObject<HTMLTextAreaElement | null>;
  speech: Pick<Speech, "listening" | "problem">;
  type: (text: string) => void;
  toggleMic: () => void;
  /** How the words that are in the field right now got there. */
  channel: () => "text" | "voice";
  /** Empties the field. The microphone can stay on, so the next order can follow straight away. */
  clear: (keepListening?: boolean) => void;
}

/** What is being written or said, before it is sent. Shared by the field, the whiteboard, and the summon stage. */
export function useDraft(active: boolean): Draft {
  const [text, setText] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const spoken = useRef(false);
  const beforeSpeech = useRef("");
  /** Words heard since the microphone went on, and how many of them have already been sent. */
  const heardWords = useRef(0);
  const usedWords = useRef(0);

  const { listening, problem, toggle, stop } = useSpeech((heard) => {
    const words = heard.split(/\s+/).filter(Boolean);
    heardWords.current = words.length;
    const fresh = words.slice(usedWords.current).join(" ");
    if (!fresh) return;
    spoken.current = true;
    setText([beforeSpeech.current, fresh].filter(Boolean).join(" "));
  });

  useEffect(() => {
    if (!active) stop();
  }, [active, stop]);

  const type = useCallback((next: string) => {
    // Keep manual corrections when the recognizer repeats its running transcript.
    beforeSpeech.current = next.trim();
    usedWords.current = heardWords.current;
    spoken.current = false;
    setText(next);
  }, []);

  const toggleMic = () => {
    // Only when starting: the last words still arrive after the microphone is switched off.
    if (!listening) {
      beforeSpeech.current = text.trim();
      heardWords.current = 0;
      usedWords.current = 0;
    }
    toggle();
  };

  const channel = useCallback(() => (spoken.current ? "voice" : "text"), []);

  const clear = useCallback(
    (keepListening = false) => {
      if (!keepListening) stop();
      beforeSpeech.current = "";
      usedWords.current = heardWords.current;
      spoken.current = false;
      setText("");
    },
    [stop],
  );

  return { text, field, speech: { listening, problem }, type, toggleMic, channel, clear };
}
