import { useEffect, useState } from "react";
import type { LabState } from "@r2-t3/shared";
import { fetchState, subscribeLab } from "./api.ts";

export function useLab() {
  const [state, setState] = useState<LabState | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchState()
      .then((snapshot) => {
        if (!cancelled) setState(snapshot);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "failed to load");
      });

    const stop = subscribeLab(
      (snapshot) => {
        setState(snapshot);
        setError(null);
      },
      (_event, snapshot) => {
        setState(snapshot);
        setError(null);
      },
    );

    return () => {
      cancelled = true;
      stop();
    };
  }, []);

  return { state, error };
}
