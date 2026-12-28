import { useState } from "react";
import { LioraTalk } from "./LioraTalk.tsx";
import { MISSION_PRESETS, type MissionPresetId } from "./dispatch.ts";

export function CommandSheet({
  onClose,
  onPreset,
  onDirective,
}: {
  onClose: () => void;
  onPreset: (id: MissionPresetId) => void;
  onDirective: (text: string, channel: "text" | "voice") => void;
}) {
  const [draft, setDraft] = useState("");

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
            <h2 id="command-sheet-title">Dispatch</h2>
            <p className="role telemetry">⌘K · Studio Bus</p>
          </div>
          <button type="button" className="ghost" onClick={onClose}>
            Close
          </button>
        </header>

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
