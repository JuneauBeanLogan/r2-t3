import { useState } from "react";
import type { LabState } from "@r2-t3/shared";
import { LioraTalk } from "./LioraTalk.tsx";
import { MISSION_PRESETS, type MissionPresetId } from "./dispatch.ts";
import { askLab, type LabAnswer, type LabCitation } from "./askLab.ts";
import type { LedgerItem } from "./ledger.ts";
import type { HistoryFrame } from "./useLab.ts";

export function CommandSheet({
  state,
  ledger,
  history,
  onClose,
  onPreset,
  onDirective,
  onCitation,
}: {
  state: LabState;
  ledger: LedgerItem[];
  history: HistoryFrame[];
  onClose: () => void;
  onPreset: (id: MissionPresetId) => void;
  onDirective: (text: string, channel: "text" | "voice") => void;
  onCitation: (citation: LabCitation) => void;
}) {
  const [draft, setDraft] = useState("");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<LabAnswer | null>(null);

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <aside
        className="sheet command-sheet"
        role="dialog"
        aria-labelledby="command-sheet-title"
        onClick={(event) => event.stopPropagation()}
      >
        <header>
          <div>
            <h2 id="command-sheet-title">Ask the Lab</h2>
            <p className="role telemetry">⌘K · lab state only</p>
          </div>
          <button type="button" className="ghost" onClick={onClose}>
            Close
          </button>
        </header>

        <label className="nudge">
          <span>Question</span>
          <input
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="what's blocking ship?"
          />
        </label>
        <button
          type="button"
          className="wide"
          disabled={!question.trim()}
          onClick={() => setAnswer(askLab(question, state, ledger, history))}
        >
          Ask the Lab
        </button>
        {answer ? (
          <div className="ask-answer">
            <span className="synth-badge">SYNTHETIC</span>
            <p>{answer.text}</p>
            {answer.citations.map((citation) => (
              <button key={citation.id} type="button" onClick={() => onCitation(citation)}>
                {citation.label}
              </button>
            ))}
          </div>
        ) : null}

        <div className="preset-list">
          {MISSION_PRESETS.map((preset) => (
            <button key={preset.id} type="button" onClick={() => onPreset(preset.id)}>
              {preset.label}
            </button>
          ))}
        </div>

        <label className="nudge">
          <span>Directive</span>
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Route a mission to a model family"
            rows={2}
          />
        </label>
        <button
          type="button"
          className="wide amber"
          disabled={!draft.trim()}
          onClick={() => {
            onDirective(draft.trim(), "text");
            setDraft("");
          }}
        >
          Send directive
        </button>

        <LioraTalk onDirective={onDirective} />
      </aside>
    </div>
  );
}
