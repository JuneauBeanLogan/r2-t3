import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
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
export function readCheckpoint(path: string, suffix = ""): Checkpoint {
  const file = path + suffix + ".cursors";
  const missing = { cursors: {}, historyGapAt: new Date().toISOString() };
  const size = journalSize(path);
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

export function writeCheckpoint(path: string, progress: Checkpoint, suffix = ""): void {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const temp = path + "." + randomUUID() + ".tmp";
  const data = JSON.stringify({ bytes: journalSize(path), ...progress });
  writeFileSync(temp, data, { flag: "wx", mode: 0o600 });
  renameSync(temp, path + suffix + ".cursors");
}
