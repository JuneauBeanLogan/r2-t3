import { useRef, useState } from "react";
import { approvalActions, inspectRoute, slots } from "./dock.ts";
import "./dock.css";

const examples = ["Play focus music on Spotify", "Order Taco Bell"];

export function RoutePreview({ input }: { input: string }) {
  const result = inspectRoute(input);
  return <div className="dock-result" role="status">
    <strong>Blocked · {result.label ?? "No matching slot"}</strong>
    <span>{result.capability ?? "No matching capability"} · {result.status}</span>
    <span>{result.actions.length ? "Approval Card required · " + result.actions.join(", ") : "No route authorized"}</span>
    <small>No fallback. Nothing sent or spent.</small>
  </div>;
}

export function BotDock() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [input, setInput] = useState(examples[0]!);
  return <>
    <button className="dock-launch" type="button" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
      <span aria-hidden="true">◇</span> External bot dock <small>0 connected</small>
    </button>
    <dialog className="bot-dock" ref={dialog} aria-labelledby="dock-title" onClose={() => setInput(examples[0]!)}>
      <header>
        <div><small>LOCAL REHEARSAL</small><h2 id="dock-title">External bot dock</h2></div>
        <button type="button" aria-label="Close external bot dock" onClick={() => dialog.current?.close()}>×</button>
      </header>
      <div className="dock-body">
        <section>
          <label htmlFor="dock-input">Test a route</label>
          <input id="dock-input" autoComplete="off" maxLength={512} value={input} onChange={e => setInput(e.target.value)} />
          <div className="dock-examples">
            {examples.map(example => <button type="button" key={example} onClick={() => setInput(example)}>{example}</button>)}
          </div>
          <RoutePreview input={input} />
          <h3>Human approval required</h3>
          <div className="dock-actions">{approvalActions.map(action => <code key={action}>{action}</code>)}</div>
        </section>
        <ul aria-label="Vendor slots">
          {slots.map(({ label, declaration }) => <li key={declaration.id}>
            <strong>{label}</strong>
            <small>FAIL-CLOSED · NOT CONNECTED</small>
            <span>Trust · {declaration.trust_tier}</span>
            <code>{declaration.capabilities.join(" · ")}</code>
          </li>)}
        </ul>
      </div>
    </dialog>
  </>;
}
