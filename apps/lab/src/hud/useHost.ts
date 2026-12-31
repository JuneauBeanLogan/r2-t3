import { useEffect, useState } from "react";
import { HOST_ROUTE, parseHost, type HostSample } from "./host.ts";

const EVERY_MS = 10_000;
/** A static copy of the lab has no endpoint. Ask it rarely. */
const RETRY_MS = 60_000;
/** Two missed reads. Anything older is no longer what the machine is doing. */
const OLD_MS = 2 * EVERY_MS;

export function fresh(sample: HostSample | null, now: number): HostSample | null {
  return sample && now - sample.receivedAt <= OLD_MS ? sample : null;
}

/** Read the serving host while The Office is on screen. A failed read clears the old one. */
export function useHost(active: boolean): HostSample | null {
  const [sample, setSample] = useState<HostSample | null>(null);
  useEffect(() => {
    if (!active) return;
    let timer: number | undefined;
    let request: AbortController | undefined;
    let answered = false;
    const read = async () => {
      window.clearTimeout(timer);
      request?.abort();
      request = undefined;
      if (document.visibilityState === "hidden") return;
      // Back from elsewhere, an old reading goes before a new one is asked for.
      setSample((held) => fresh(held, Date.now()));
      const current = request = new AbortController();
      const limit = window.setTimeout(() => current.abort(), 5_000);
      const next = await fetch(HOST_ROUTE, { signal: current.signal, cache: "no-store", redirect: "error" })
        .then(async (response) => response.ok ? parseHost(await response.json()) : null)
        .catch(() => null);
      window.clearTimeout(limit);
      // A newer read or an unmounted office owns the state now.
      if (request !== current) return;
      answered ||= !!next;
      setSample(next && { ...next, receivedAt: Date.now() });
      timer = window.setTimeout(read, answered ? EVERY_MS : RETRY_MS);
    };
    void read();
    document.addEventListener("visibilitychange", read);
    return () => {
      document.removeEventListener("visibilitychange", read);
      window.clearTimeout(timer);
      request?.abort();
      request = undefined;
    };
  }, [active]);
  // The render that brings The Office back runs before the effect above.
  return fresh(sample, Date.now());
}
