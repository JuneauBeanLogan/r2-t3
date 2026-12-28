import { Equipment } from "../office/Equipment.tsx";
import type { Ticket } from "./useDirector.ts";
import "./ticket.css";

const labels: Record<Ticket, [string, string]> = {
  writing: ["Writing", "Writing your Flow prompt"],
  framing: ["Finishing", "Finishing your Flow prompt. Camera note ready."],
  filming: ["Filming", "Watch the projector"],
  premiere: ["Play", "Your film is ready"],
  ready: ["Ready", "Flow prompt ready"],
  attention: ["Check", "Check your Flow draft"],
};

// No prompt text in the rest of the studio. Keep one focusable target as
// the ticket changes, even if the projector is no longer on the shelf.
export function FlowTicket({ state, onOpen }: { state: Ticket | null; onOpen: () => void }) {
  return (
    <>
      <span role="status" className="visually-hidden">{state ? labels[state][1] : ""}</span>
      {state && (
        <button type="button" className="flow-ticket" data-ticket={state} onClick={onOpen}
          aria-label={labels[state][1]} aria-haspopup="dialog">
          <Equipment machine="projector" />
          <span><small>Projector</small>{labels[state][0]}</span>
        </button>
      )}
    </>
  );
}
