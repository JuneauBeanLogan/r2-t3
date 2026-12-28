import type { Agent } from "@r2-t3/shared";
import { FAMILY_COLOR, KIND_COLOR } from "./avatars.ts";

export function Sprite({ agent }: { agent: Agent }) {
  const accent =
    agent.modelFamily === "studio" || agent.modelFamily === "squad"
      ? KIND_COLOR[agent.kind]
      : FAMILY_COLOR[agent.modelFamily];
  return (
    <svg
      className={`sprite sprite-${agent.kind} family-${agent.modelFamily} status-${agent.status}`}
      viewBox="0 0 64 64"
      width="48"
      height="48"
      aria-hidden="true"
    >
      {shape(agent, accent)}
    </svg>
  );
}

function shape(agent: Agent, accent: string) {
  switch (agent.kind) {
    case "duet":
      return (
        <g className="sprite-body">
          <ellipse cx="32" cy="54" rx="14" ry="3.2" fill="#000" opacity="0.28" />
          <rect className="clomp-l" x="18" y="42" width="10" height="12" rx="3" fill="#8a4a2c" />
          <rect className="clomp-r" x="36" y="42" width="10" height="12" rx="3" fill="#8a4a2c" />
          <rect x="16" y="22" width="32" height="24" rx="8" fill="#c46a3c" />
          <rect x="20" y="26" width="24" height="8" rx="3" fill="#e2b07a" />
          <circle cx="26" cy="30" r="2.1" fill="#2a1a12" />
          <circle cx="38" cy="30" r="2.1" fill="#2a1a12" />
          <path d="M27 36c2.4 2 7.6 2 10 0" stroke="#2a1a12" strokeWidth="1.6" fill="none" />
          <rect x="28" y="14" width="8" height="10" rx="2" fill={accent} />
        </g>
      );
    case "muse":
      return (
        <g className="sprite-body">
          <ellipse cx="32" cy="54" rx="12" ry="3" fill="#000" opacity="0.28" />
          <path d="M20 18c2-8 22-8 24 0v20c0 8-6 14-12 14s-12-6-12-14z" fill="#3a2430" />
          <rect className="muse-phone" x="40" y="22" width="10" height="16" rx="2" fill="#1a1016" stroke={accent} />
          <circle cx="26" cy="30" r="2.2" fill="#f6d7e4" />
          <circle cx="36" cy="30" r="2.2" fill="#f6d7e4" />
          <path d="M24 38c3 3 11 3 14 0" stroke="#f6d7e4" strokeWidth="1.6" fill="none" />
        </g>
      );
    case "grok-bot":
      return (
        <g className="sprite-body">
          <ellipse cx="32" cy="54" rx="13" ry="3" fill="#000" opacity="0.3" />
          <rect x="18" y="16" width="28" height="30" rx="4" fill="#1a1d22" stroke="#d7dde6" strokeWidth="1.6" />
          <rect x="22" y="22" width="20" height="8" rx="1.5" fill="#0b0d10" />
          <rect className="grok-eye" x="24" y="24.5" width="6" height="3" fill={accent} />
          <rect className="grok-eye" x="34" y="24.5" width="6" height="3" fill={accent} />
          <rect x="24" y="36" width="16" height="3" fill="#d7dde6" />
          <circle className="grok-spark" cx="48" cy="20" r="2.2" fill="#7ee0ff" />
          <path className="grok-weld" d="M46 40l8 6" stroke="#f0c36a" strokeWidth="1.8" />
        </g>
      );
    case "dot":
      return (
        <g className="sprite-body">
          <ellipse cx="32" cy="54" rx="11" ry="2.8" fill="#000" opacity="0.28" />
          <polygon points="32,12 50,32 32,52 14,32" fill="#1c2c2b" stroke={accent} strokeWidth="2" />
          <circle cx="32" cy="32" r="6" fill={accent} />
          <circle cx="32" cy="32" r="2.2" fill="#10201e" />
          <path d="M32 18v-4M32 50v4M18 32h-4M50 32h4" stroke={accent} strokeWidth="1.4" />
        </g>
      );
    case "astra":
      return (
        <g className="sprite-body">
          <ellipse cx="32" cy="54" rx="12" ry="3" fill="#000" opacity="0.28" />
          <rect x="16" y="16" width="32" height="28" rx="3" fill="#243028" stroke={accent} strokeWidth="1.6" />
          <path d="M22 24h12M22 30h16M22 36h10" stroke="#e8d7b0" strokeWidth="1.3" />
          <circle className="astra-orbit" cx="46" cy="18" r="2.4" fill="#8ab4f8" />
          <text x="40" y="40" fontSize="8" fill="#e8d7b0" fontFamily="IBM Plex Mono, monospace">
            ψ
          </text>
        </g>
      );
    case "skydive":
      return (
        <g className="sprite-body">
          <ellipse cx="32" cy="54" rx="12" ry="3" fill="#000" opacity="0.28" />
          <path d="M32 12l16 10v16l-16 12-16-12V22z" fill="#2c2618" stroke={accent} strokeWidth="1.8" />
          <circle cx="32" cy="30" r="5" fill={accent} />
        </g>
      );
    case "t3-thread":
      return (
        <g className="sprite-body">
          <ellipse cx="32" cy="54" rx="12" ry="3" fill="#000" opacity="0.28" />
          {agent.modelFamily === "google" ? (
            <>
              <polygon points="32,12 48,22 48,42 32,52 16,42 16,22" fill="#1b2430" stroke={accent} strokeWidth="2" />
              <circle className="neon-bit" cx="32" cy="22" r="2" fill="#f0c36a" />
              <rect className="neon-bit" x="24" y="34" width="16" height="4" rx="1" fill={accent} />
            </>
          ) : (
            <rect x="16" y="16" width="32" height="32" rx="6" fill="#1b2430" stroke={accent} strokeWidth="2" />
          )}
          <text x="32" y="37" textAnchor="middle" fontSize="13" fontFamily="IBM Plex Sans, sans-serif" fill={accent}>
            {agent.modelFamily === "google" ? "Ne" : "Cx"}
          </text>
        </g>
      );
    case "slack-bridge":
      return (
        <g className="sprite-body">
          <ellipse cx="32" cy="54" rx="12" ry="3" fill="#000" opacity="0.28" />
          <rect x="20" y="18" width="24" height="28" rx="4" fill="#24301c" stroke={accent} strokeWidth="1.8" />
          <rect x="26" y="12" width="4" height="10" fill={accent} />
          <circle cx="32" cy="32" r="5" fill={accent} />
        </g>
      );
  }
}
