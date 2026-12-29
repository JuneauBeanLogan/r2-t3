const surfaces = ["web", "iphone-web"];
const scenarios = ["talk-loaded", "draft-visible", "office-visible"];
const revision = (value) => typeof value === "string" && /^[0-9a-f]{40}$/.test(value);

/** Produce blank trials. Missing times and evidence references deliberately cannot pass analysis. */
export function trials(a, b, surface, scenario, device, build) {
  if (!revision(a) || !revision(b) || a === b || !surfaces.includes(surface) || !scenarios.includes(scenario) ||
      ![device, build].every((field) => typeof field === "string" && field.trim())) throw new Error("Invalid trial plan");
  return Array.from({ length: 20 }, (_, order) => ({
    sha: [a, b, b, a][order % 4], order, surface, scenario, device, build, source: "recorded", ms: null, trace: "",
  }));
}

/** Check a single predeclared sequence of warm local trials. No device, server or network access. */
export function abba(a, b, rows) {
  if (!revision(a) || !revision(b) || a === b ||
      !Array.isArray(rows) || rows.length < 20 || rows.length % 4 !== 0) {
    throw new Error("Use distinct full revisions and at least five complete ABBA blocks");
  }
  const { surface, device, build, scenario, source } = rows[0];
  if (!surfaces.includes(surface) || !["recorded", "synthetic"].includes(source) ||
      !scenarios.includes(scenario) ||
      ![device, build].every((field) => typeof field === "string" && field.trim())) throw new Error("Missing trial context");
  const traces = new Set();
  const deltas = [];
  for (const [i, row] of rows.entries()) {
    if (row.order !== i || row.sha !== [a, b, b, a][i % 4] || row.surface !== surface || row.device !== device ||
        row.build !== build || row.scenario !== scenario || row.source !== source || !Number.isFinite(row.ms) ||
        row.ms <= 0 || typeof row.trace !== "string" || !row.trace.trim() || traces.has(row.trace)) {
      throw new Error("Invalid, repeated or mixed trial at offset " + i);
    }
    traces.add(row.trace);
    if (i % 4 === 3) {
      const diff = (rows[i - 2].ms + rows[i - 1].ms - rows[i - 3].ms - row.ms) / 2;
      if (!Number.isFinite(diff)) throw new Error("Invalid block duration");
      deltas.push(diff);
    }
  }
  const sorted = [...deltas].sort((x, y) => x - y);
  const center = Math.floor(sorted.length / 2);
  const medianDeltaMs = sorted.length % 2 ? sorted[center] : sorted[center - 1] / 2 + sorted[center] / 2;
  return { baseline: a, candidate: b, surface, device, build, scenario, source, trials: rows.length,
    blockDeltasMs: deltas, medianDeltaMs };
}
