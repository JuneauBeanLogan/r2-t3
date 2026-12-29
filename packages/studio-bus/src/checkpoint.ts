import { atomicWrite } from "./journal.ts";
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, statSync } from "node:fs";
import { dirname } from "node:path";
import { T3_MILESTONE_TYPES, type AdapterCursors } from "@r2-t3/t3-adapter";

interface Checkpoint {
  cursors: AdapterCursors;
  historyGapAt?: string;
}

function journalSize(path: string) {
  return statSync(path, { throwIfNoEntry: false })?.size ?? 0;
}

/** A cursor beyond the recovered journal could silently skip work. In that
 * case start from T3's current watermark and tell the reader about the gap. */
export function readCheckpoint(path: string, suffix = "", position = journalSize(path)): Checkpoint {
  const file = path + suffix + ".cursors";
  const missing = { cursors: {}, historyGapAt: new Date().toISOString() };
  const size = position;
  if (!existsSync(file)) return size ? missing : { cursors: {} };
  try {
    const stored = JSON.parse(readFileSync(file, "utf8"));
    if (!Number.isSafeInteger(stored.bytes) || stored.bytes < 0 || stored.bytes > size) return missing;
    const cursors: AdapterCursors = {};
    for (const name of T3_MILESTONE_TYPES) {
      const cursor = stored.cursors[name];
      if (cursor === undefined) continue;
      if (typeof cursor !== "string" || !cursor.trim()) return missing;
      cursors[name] = cursor;
    }
    if (stored.historyGapAt !== undefined &&
        (typeof stored.historyGapAt !== "string" || !Number.isFinite(Date.parse(stored.historyGapAt)))) return missing;
    return { cursors, historyGapAt: stored.historyGapAt };
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) return missing;
    throw error;
  }
}

export function writeCheckpoint(path: string, progress: Checkpoint, suffix = "", position = journalSize(path)): void {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  // A durable cursor must never precede the data it acknowledges.
  if (position) {
    const fd = openSync(path, "r+");
    try { fsyncSync(fd); } finally { closeSync(fd); }
  }
  if (!atomicWrite(path + suffix + ".cursors", JSON.stringify({ bytes: position, ...progress }))) {
    throw new Error("Could not sync checkpoint directory");
  }
}
