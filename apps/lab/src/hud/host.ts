/** One reading of the machine that serves this page. Every other machine is unmeasured. */
export interface HostReading {
  label: string;
  cpus: number;
  /** 1, 5 and 15 minute averages. Null where the platform has none, such as Windows. */
  load: [number, number, number] | null;
  /** Free is null where the platform's figure would mislead: macOS counts only untouched pages. */
  memory: { total: number; free: number | null };
  uptimeSeconds: number;
  sampledAt: string;
}

/** A reading, and when this browser received it. The server's clock may not agree with this one. */
export type HostSample = HostReading & { receivedAt: number };

export const HOST_ROUTE = "/api/hud/host";

const amount = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;

/** A static host may answer any path with its index page. Anything unexpected is no reading at all. */
export function parseHost(value: unknown): HostReading | null {
  const host = value as HostReading | null;
  if (!host || typeof host !== "object" || typeof host.label !== "string" || !host.label || host.label.length > 40 ||
      !amount(host.cpus) || !host.cpus || !amount(host.uptimeSeconds) ||
      !(host.load === null || (Array.isArray(host.load) && host.load.length === 3 && host.load.every(amount))) ||
      !host.memory || !amount(host.memory.total) || !host.memory.total ||
      !(host.memory.free === null || (amount(host.memory.free) && host.memory.free <= host.memory.total)) ||
      typeof host.sampledAt !== "string" || !Number.isFinite(Date.parse(host.sampledAt))) return null;
  const { label, cpus, load, memory: { total, free }, uptimeSeconds, sampledAt } = host;
  return { label, cpus, load, memory: { total, free }, uptimeSeconds, sampledAt };
}
