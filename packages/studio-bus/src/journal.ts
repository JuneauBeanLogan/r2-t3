import type { BoardCard, ResearchDigest } from "@r2-t3/shared";
import { createHash, randomUUID } from "node:crypto";
import { closeSync, fsyncSync, openSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { LabStore } from "./store.ts";

export interface RetentionEnv {
  STUDIO_BUS_MAX_JOURNAL_EVENTS?: string;
  STUDIO_BUS_MAX_JOURNAL_BYTES?: string;
  STUDIO_BUS_RETENTION_MS?: string;
}

export function retentionPolicy(env: RetentionEnv = {}) {
  function limit(key: keyof RetentionEnv, fallback: number) {
    const raw = env[key];
    if (raw === undefined) return fallback;
    if (!/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(Number(raw))) {
      throw new Error("Invalid positive integer for " + key);
    }
    return Number(raw);
  }
  return {
    maxEvents: limit("STUDIO_BUS_MAX_JOURNAL_EVENTS", 10_000),
    maxBytes: limit("STUDIO_BUS_MAX_JOURNAL_BYTES", 16 * 1024 * 1024),
    retentionMs: limit("STUDIO_BUS_RETENTION_MS", 7 * 24 * 60 * 60 * 1000),
  };
}

export type Retention = ReturnType<typeof retentionPolicy>;

export interface JournalImage {
  retention: Retention;
  simulator: boolean;
  logicalBytes: number;
  compactions: number;
  recoveredTails: number;
  compactedAt: string;
  seen: string[];
  board?: BoardCard[];
  research?: ResearchDigest[];
  store: ReturnType<LabStore["image"]>;
}

function checksum(data: JournalImage) {
  return createHash("sha256").update(JSON.stringify(data)).digest("hex");
}

export function encodeImage(data: JournalImage) {
  return JSON.stringify({ type: "studio.snapshot", version: 1, checksum: checksum(data), data }) + "\n";
}

export function decodeImage(record: { version?: unknown; checksum?: unknown; data?: unknown }, simulator: boolean) {
  const data = record.data as JournalImage;
  if (record.version !== 1 || !data || data.simulator !== simulator || record.checksum !== checksum(data)) {
    throw new Error("Invalid Studio Bus snapshot");
  }
  return data;
}

// Same-directory replacement has one commit point. A pre-rename crash leaves
// the previous file intact. A post-rename failure must not roll back memory.
export function atomicWrite(path: string, contents: string) {
  const temp = path + "." + randomUUID() + ".tmp";
  const fd = openSync(temp, "wx", 0o600);
  try {
    try {
      writeFileSync(fd, contents);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(temp, path);
  } catch (error) {
    rmSync(temp, { force: true });
    throw error;
  }
  if (process.platform === "win32") return true;
  try {
    const dir = openSync(dirname(path), "r");
    try { fsyncSync(dir); } finally { closeSync(dir); }
    return true;
  } catch {
    return false;
  }
}
