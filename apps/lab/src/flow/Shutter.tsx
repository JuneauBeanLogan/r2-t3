import { useId, type ReactNode } from "react";
import { FLOW_URL } from "./brief.ts";

type Action = "shape" | "working" | "transfer" | "open";

// The ring stays still on the camera body. Only the iris moves.
function Iris({ action }: { action: Action }) {
  const id = useId();
  const busy = action === "working";
  return (
    <svg className="iris" aria-hidden="true" focusable="false" viewBox="-52 -52 104 104" fill="none" stroke="currentColor">
      <defs>
        <radialGradient id={id} cx=".36" cy=".22" r=".78">
          <stop stopColor="#ebffed" />
          <stop offset=".53" stopColor="#9ef6d9" />
          <stop offset="1" stopColor="#65d3c6" />
        </radialGradient>
      </defs>
      <circle r="46" pathLength="120" strokeDasharray=".43 1.57" strokeWidth="5" opacity=".72" />
      <circle r="41" strokeWidth="1.2" />
      <circle r="34.5" fill={busy ? "#12394a" : `url(#${id})`} />
      {busy ? (
        <>
          <circle className="exposure" r="37" pathLength="100" strokeWidth="3.6" strokeDasharray="18 32" />
          <path strokeWidth="4.2" strokeLinecap="round" d="M-12 0h.01 M0 0h.01 M12 0h.01" />
        </>
      ) : action === "shape" ? (
        <g className="aperture" stroke="#103445" strokeWidth="2" strokeLinejoin="round">
          <circle r="17" />
          {[0,1,2,3,4,5].map((i) => <path key={i} d="M-7 -15.49V4" transform={`rotate(${i * 60})`} />)}
        </g>
      ) : (
        <path d="M-11 11 11-11M-6-11h17V6" stroke="#103445" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  );
}

interface Props {
  action: Action;
  label: string;
  caption: string;
  left?: ReactNode;
  right?: ReactNode;
  disabled?: boolean;
  onClick?: () => void;
}

export function Shutter({ action, label, caption, left, right, disabled, onClick }: Props) {
  const description = useId();
  const content = <><Iris action={action} /><span>{label}</span></>;
  return (
    <div className="shutter" data-action={action}>
      {left && <div className="shutter-left">{left}</div>}
      {action === "working" ? (
        <p className="shutter-main" role="status">{content}</p>
      ) : action === "open" ? (
        <a className="shutter-main" href={FLOW_URL} aria-describedby={description} target="_blank" rel="noopener noreferrer">{content}</a>
      ) : (
        <button className="shutter-main" type={action === "shape" ? "submit" : "button"}
          onClick={onClick} disabled={disabled} aria-describedby={description}>{content}</button>
      )}
      {right && <div className="shutter-right">{right}</div>}
      <p className="shutter-caption" id={description} role={action === "transfer" || action === "open" ? "status" : undefined}>{caption}</p>
    </div>
  );
}
