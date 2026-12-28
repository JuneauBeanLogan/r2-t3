import { useRef, useState } from "react";
import { Waveform } from "./Waveform.tsx";

const FALLBACK_CHIPS = [
  "Pause the rig",
  "Take over the machine",
  "Ask Duet to review the schema",
  "Dispatch parallel worktrees",
];

export function LioraTalk({
  onDirective,
}: {
  onDirective: (text: string, channel: "voice") => void;
}) {
  const [holding, setHolding] = useState(false);
  const [heard, setHeard] = useState("");
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const speechSupported = Boolean(window.SpeechRecognition ?? window.webkitSpeechRecognition);

  function startHold() {
    setHolding(true);
    setHeard("");
    const Speech = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (!Speech) return;
    const recognition = new Speech();
    recognition.lang = "en-US";
    recognition.onresult = (event: SpeechRecognitionEvent) => {
      const text = event.results[0]?.[0]?.transcript ?? "";
      setHeard(text);
    };
    recognitionRef.current = recognition;
    recognition.start();
  }

  function endHold() {
    if (!holding) return;
    setHolding(false);
    recognitionRef.current?.stop?.();
    recognitionRef.current = null;
    if (heard.trim()) onDirective(heard.trim(), "voice");
  }

  return (
    <section className="liora-talk" aria-label="Voice Liora push to talk">
      <div className="liora-head">
        <span className="telemetry">Voice: Liora 1.0x</span>
        <span className="muted">{holding ? "Listening" : speechSupported ? "Hold to talk" : "Tap a chip"}</span>
      </div>
      <Waveform active={holding} />
      <button
        type="button"
        className={`liora-hold ${holding ? "hot" : ""}`}
        onPointerDown={(event) => {
          event.preventDefault();
          startHold();
        }}
        onPointerUp={endHold}
        onPointerCancel={endHold}
        onPointerLeave={endHold}
      >
        {holding ? "Release to send" : "Hold · Liora"}
      </button>
      {heard ? <p className="telemetry">{heard}</p> : null}
      <div className="voice-chips">
        {FALLBACK_CHIPS.map((chip) => (
          <button key={chip} type="button" onClick={() => onDirective(chip, "voice")}>
            {chip}
          </button>
        ))}
      </div>
    </section>
  );
}
