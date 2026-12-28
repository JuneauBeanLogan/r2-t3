import { BOT_IDS, SPOKEN, mentions, type BotId } from "../bots.ts";

/** "Hey Muse, …" brings a bot over. Works on typed text and on a transcript with no punctuation. */

const BOT = `(?:${BOT_IDS.map((id) => SPOKEN[id]).join("|")})`;
/** Regex source for any one of the four, by any name they go by. */
export const BOT_NAME = `@?${BOT}`;
/** The same for "Muse" as well as "Muse and Claude". */
export const BOT_NAMES = String.raw`${BOT_NAME}(?:\s*(?:,\s*(?:and\b|&)|,|\band\b|&)\s*${BOT_NAME})*`;

const CALL = new RegExp(String.raw`\bhey[\s,]+(?:there[\s,]+)?(${BOT_NAMES})\b(?!['’]\w)[\s,.!?:;…–—-]*`, "gi");

export interface Section {
  /** Who was called just before these words. Empty when the user is talking to R2-T3. */
  bots: BotId[];
  text: string;
}

/** Cuts what was said wherever someone new is called over. */
export function sections(said: string): Section[] {
  const found: Section[] = [];
  let bots: BotId[] = [];
  let from = 0;
  const close = (to: number) => {
    const part = said.slice(from, to).trim();
    // A connector introducing the next call is not part of this bot's task.
    const text = to < said.length ? part.replace(/(?:^|[\s,]+)(?:and then|and|then|also|next|&)[,]?$/i, "") : part;
    if (text || bots.length > 0) found.push({ bots, text });
  };
  for (const match of said.matchAll(CALL)) {
    close(match.index);
    const names = match[1]!.split(/,|\band\b|&/i);
    bots = [...new Set(names.flatMap(mentions))];
    from = match.index + match[0].length;
  }
  close(said.length);
  return found;
}

/** Everyone who has been called over so far, in the order it happened. */
export function summoned(said: string): BotId[] {
  return [...new Set(sections(said).flatMap((section) => section.bots))];
}
