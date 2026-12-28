import { useCallback, useEffect, useRef, useState } from "react";

/** Just enough of the Web Speech API, which TypeScript's DOM types leave out. */
interface Recognition {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  abort: () => void;
  stop: () => void;
}

type RecognitionClass = new () => Recognition;

function recognitionClass(): RecognitionClass | undefined {
  const scope = window as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
}

const PROBLEMS: Record<string, string> = {
  "not-allowed": "The microphone is blocked. Allow it in your browser settings.",
  "service-not-allowed": "The microphone is blocked. Allow it in your browser settings.",
  "audio-capture": "No microphone found.",
  "no-speech": "Didn’t catch anything. Tap the mic to try again.",
  network: "Voice needs an internet connection.",
};

export interface Speech {
  listening: boolean;
  /** A short message when listening isn't possible. Clears by itself. */
  problem: string | null;
  toggle: () => void;
  stop: () => void;
}

export function useSpeech(onHeard: (text: string) => void): Speech {
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const active = useRef<Recognition | null>(null);
  const heard = useRef(onHeard);
  heard.current = onHeard;

  useEffect(() => {
    if (!problem) return;
    const timer = window.setTimeout(() => setProblem(null), 6000);
    return () => window.clearTimeout(timer);
  }, [problem]);

  useEffect(() => () => {
    const recognition = active.current;
    active.current = null;
    recognition?.abort();
  }, []);

  const stop = useCallback(() => {
    const recognition = active.current;
    active.current = null;
    recognition?.abort();
    setListening(false);
  }, []);

  const toggle = useCallback(() => {
    if (active.current) {
      active.current.stop();
      return;
    }
    const Recognizer = recognitionClass();
    if (!Recognizer) {
      setProblem("This browser can’t listen. Use the mic on your keyboard instead.");
      return;
    }
    const recognition = new Recognizer();
    recognition.lang = navigator.language || "en-US";
    recognition.interimResults = true;
    recognition.onresult = (event) => {
      if (active.current !== recognition) return;
      heard.current(Array.from(event.results, (result) => result[0]?.transcript ?? "").join(" ").trim());
    };
    recognition.onerror = (event) => {
      if (active.current !== recognition) return;
      if (event.error !== "aborted") setProblem(PROBLEMS[event.error] ?? "Voice stopped working. Tap the mic to try again.");
    };
    recognition.onend = () => {
      if (active.current !== recognition) return;
      active.current = null;
      setListening(false);
    };
    active.current = recognition;
    setProblem(null);
    setListening(true);
    try {
      recognition.start();
    } catch {
      active.current = null;
      setListening(false);
      setProblem("Voice stopped working. Tap the mic to try again.");
    }
  }, []);

  return { listening, problem, toggle, stop };
}
