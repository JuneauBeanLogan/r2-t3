let enabled = false;
let context: AudioContext | null = null;

export function isAudioOn(): boolean {
  return enabled;
}

export function setAudioOn(next: boolean): void {
  enabled = next;
  if (next) chirp("click");
}

function ctx(): AudioContext | null {
  if (!enabled) return null;
  const Ctor = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  context ??= new Ctor();
  return context;
}

export function chirp(kind: "click" | "handoff" | "dispatch" | "approve"): void {
  const audio = ctx();
  if (!audio) return;
  const now = audio.currentTime;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = kind === "click" ? "square" : "sine";
  const start = kind === "approve" ? 880 : kind === "dispatch" ? 620 : kind === "handoff" ? 740 : 420;
  osc.frequency.setValueAtTime(start, now);
  osc.frequency.exponentialRampToValueAtTime(start * (kind === "click" ? 0.7 : 1.35), now + 0.09);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.045, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
  osc.connect(gain);
  gain.connect(audio.destination);
  osc.start(now);
  osc.stop(now + 0.13);
}
