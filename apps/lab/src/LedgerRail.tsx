import { useState } from "react";
import { diffLines, type LedgerItem } from "./ledger.ts";

export function LedgerRail({
  items,
  onReview,
  onRevert,
}: {
  items: LedgerItem[];
  onReview: (id: string) => void;
  onRevert: (item: LedgerItem) => void;
}) {
  const [previewId, setPreviewId] = useState<string | null>(null);
  const preview = items.find((item) => item.id === previewId) ?? null;

  return (
    <section className="ledger-rail" aria-label="Decision ledger">
      <header className="ledger-head">
        <h2>Undo Rail</h2>
        <span className="synth-badge">SYNTHETIC</span>
      </header>
      {items.length === 0 ? <p className="muted">No decisions landed yet.</p> : null}
      <ol>
        {items
          .slice()
          .reverse()
          .map((item) => (
            <li key={item.id} className={`ledger-card ${item.reviewed ? "" : "fresh"}`}>
              <p className="telemetry">
                {item.who} · {item.what}
              </p>
              <p>{item.why}</p>
              <div className="ledger-actions">
                <button type="button" onClick={() => onReview(item.id)}>
                  {item.reviewed ? "Reviewed" : "Mark reviewed"}
                </button>
                <button
                  type="button"
                  className="amber"
                  disabled={item.reverted}
                  onClick={() => {
                    onReview(item.id);
                    setPreviewId(item.id);
                  }}
                >
                  {item.reverted ? "Reverted" : "Preview revert"}
                </button>
              </div>
            </li>
          ))}
      </ol>
      {preview ? (
        <div className="ledger-preview" role="dialog" aria-labelledby="revert-title">
          <h3 id="revert-title">Preview revert</h3>
          <p className="muted">This would undo {preview.who}: {preview.what}.</p>
          <ul>
            {diffLines(preview.after, preview.before).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <div className="ledger-actions">
            <button
              type="button"
              className="amber"
              onClick={() => {
                onRevert(preview);
                setPreviewId(null);
              }}
            >
              Confirm revert
            </button>
            <button type="button" onClick={() => setPreviewId(null)}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
