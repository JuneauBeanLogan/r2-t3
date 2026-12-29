import type { LabState } from "@r2-t3/shared";

export function sourceName(state: LabState, id: string | undefined, name?: string) {
  const host = id && state.environments?.find(item => item.environmentId === id);
  if (!host) return name;
  const label = host.status === "live" ? host.label : host.label + " (" + host.status + ")";
  return name ? label + " · " + name : label;
}
