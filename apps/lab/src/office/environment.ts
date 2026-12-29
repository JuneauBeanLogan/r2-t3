import type { EnvironmentHealth, LabState } from "@r2-t3/shared";

// Labels are public, but never turn a pasted URL or authorization header into UI.
export function hostLabel(host: EnvironmentHealth, hosts: EnvironmentHealth[]) {
  const label = host.label.trim();
  return /^[\p{L}\p{N}_. -]{1,64}$/u.test(label) && !/\b(?:bearer|token|secret|password)\b/i.test(label)
    ? label : "Host " + (hosts.indexOf(host) + 1);
}

export function sourceName(state: LabState, id: string | undefined, name?: string) {
  const hosts = state.environments ?? [];
  const host = id && hosts.find(item => item.environmentId === id);
  if (!host) return name;
  const label = hostLabel(host, hosts) + (host.status === "live" ? "" : " (" + host.status + ")");
  return name ? label + " · " + name : label;
}
