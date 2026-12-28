import { IDEA_LIMIT } from "../flow/brief.ts";
import { illustration } from "../office/projects.ts";

interface FilmDraft {
  idea: string;
  /** Only a direct address replaces the ordinary whiteboard. A film assignment can still go to a teammate. */
  addressed: boolean;
  hint?: string;
}

// Offer a shutter for plain speech as well. These are suggestions only.
// A regular message or assignment retains its original send action.
function wantsFilm(text: string) {
  return illustration(text) === "film" ||
    /\b(?:generate|render|film|make|create|shoot|show|give)\b.{0,42}?\b(?:clip|vid|video|animation|short film|movie)\b/i.test(text) ||
    /\b(?:animate (?:an?|the|my|this)|(?:video|clip|movie|short film) (?:of|about|showing|where))\b/i.test(text);
}

/** Prepare a reversible handoff to the projector. Nothing is submitted as the user types. */
export function filmDraft(text: string, enabled = true): FilmDraft | null {
  const words = text.trim();
  const idea = words.replace(/^(?:hey,?\s+)?(?:google\s+)?flow\s*[:,]\s*/i, "");
  const addressed = idea !== words;
  // A bus simulator has Talk but no direct handoff. Never reinterpret a
  // private scene as a command just because its destination is unavailable.
  if (!enabled) return addressed
    ? { idea, addressed, hint: "Open My stack in The Office to use Flow. Your words stay here." }
    : null;
  const extra = idea.length - IDEA_LIMIT;
  if (!addressed && (!idea || extra > 0 || !wantsFilm(words))) return null;
  if (!idea) return { idea, addressed, hint: "Describe a scene for Flow." };
  if (extra > 0) return { idea, addressed, hint: `Trim ${extra} character${extra === 1 ? "" : "s"} to open this scene in Flow.` };
  return { idea, addressed };
}
