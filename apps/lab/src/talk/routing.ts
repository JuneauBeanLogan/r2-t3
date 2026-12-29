import type { ServiceCapability } from "@r2-t3/shared";
import { BOT_NAMES } from "./summons.ts";
import { resolveService } from "./capabilities.ts";
export { routeCapability, simulatorOwner } from "./capabilities.ts";

// These names explain a refusal. Recognizing a word cannot add a provider or a permission.
const SERVICE_NAMES: Array<[RegExp, string]> = [
  [/\bspotify\b/i, "Spotify"], [/\bapple music\b/i, "Apple Music"],
  [/\btaco\s*bell\b/i, "Taco Bell"], [/\bmcdonald(?:'s|s)?\b/i, "McDonald’s"],
  [/\bslack\b/i, "Slack"], [/\bnotion\b/i, "Notion"],
];
const SERVICE_ACTIONS: Array<[RegExp, ServiceCapability]> = [
  [/\b(?:delete|erase)\b/i, "item.delete"],
  [/\b(?:account|password|subscription|billing)\b/i, "account.change"],
  [/\b(?:pay|spend|transfer|charge)\b|[$€£]\s*\d/i, "payment.spend"],
  [/\b(?:order|buy|purchase|checkout|reserve|reservation|delivery)\b/i, "food.order"],
  [/\bplaylists?\b/i, "music.playlist"],
  [/\b(?:play\b(?!\s+(?:(?:my|a|the|our|this|that|your)\s+)?(?:films?|movies?|videos?|clip|projector|preview|cut)\b)|queue\s+(?:a\s+)?song\b)/i, "music.play"],
  [/\b(?:my|our|your)\s+(?:calendar|inbox|mailbox)\b/i, "personal.read"],
  [/\b(?:email|message|post|send)\b(?!\s+(?:me|us)\s+(?:an?\s+|the\s+)?(?:quick\s+)?(?:update|status|rundown))/i, "message.send"],
];

const RECIPIENT = new RegExp(String.raw`\b(?:hey[\s,]+(?:there[\s,]+)?|(?:ask|tell|nudge|ping|notify|remind|give|let|have|get|assign)\s+)(?!` + BOT_NAMES + String.raw`\b|everyone\b|all four\b|r2(?:-?t3)?\b|me\b|us\b|it\b|them\b|to\b|you\b|my\b|a question\b|the team\b|the bots\b)\S+`, "i");
const KNOWN_NAME = new RegExp("^(?:(?:ask|tell|hey|nudge|ping|have|get|let)\\s+)?" + BOT_NAMES + "\\b", "i");
const ASKING = /\?|(?:^|[.!;,]\s*|\b(?:and|then)\s+)(?:can|could|will|would|should|may|might|do|did|does|is|are|what|when|why|which|who|how|where)\b|\b(?:can|could|will|would|should)\s+(?:you|we|i)\b/i;

export function serviceHint(text: string) {
  return {
    vendor: SERVICE_NAMES.find(([pattern]) => pattern.test(text))?.[1],
    capability: SERVICE_ACTIONS.find(([pattern]) => pattern.test(text))?.[1],
  };
}

export function question(input: string) {
  return ASKING.test(input.normalize("NFKC").trim());
}

/** Inspect the entire utterance before dropping names, punctuation or clause boundaries. */
export function routingNotice(input: string): string | undefined {
  const text = input.normalize("NFKC").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();
  if (/^(?:don'?t approve(?: it)?|do not approve(?: it)?)[.!]*$/i.test(text)) return;
  if (/(?:\b(?:don'?t|do not|never|not|without|avoid|cancel|undo|example|hypothetically|pretend)\b|["`]|(?:^|\s)'[^']+')/i.test(text)) {
    return "I didn’t send anything. That sounds like a note or a cancellation.";
  }
  const { vendor, capability } = serviceHint(text);
  if (vendor && !capability) return `No connected bot handles ${vendor}. Nothing sent.`;
  if (capability && !vendor) return `No connected bot declares ${capability}. Nothing sent.`;
  if (vendor && capability) {
    // A language hint is never a permission. This studio has no external providers or grants.
    const route = resolveService("[]", [], {
      vendor: vendor.toLowerCase().replace(/[^a-z]/g, ""), capability, environment: "simulator", target: "unselected",
    });
    return route.kind === "unavailable"
      ? `No connected bot handles ${vendor} (${capability}). Nothing sent.`
      : "That needs a separate review. Nothing sent.";
  }
  // An unrecognized service or salutation must not fall through to a verb-based guess.
  const address = /^(?:@[\w-]+|[\p{L}\d.-]+(?: [\p{L}\d.-]+)?(?=,\s))/u.exec(text)?.[0];
  // A named tool is a potential destination, including "through the …" or "using my …".
  const references = text.matchAll(/\b(?:(?:via|using|through)\s+(?:(?:my|our|the|a|an)\s+)?|(?:on|in|with)\s+)([\p{L}\d-]+)/giu);
  const local = /^(?:the|a|an|my|our|your|this|that|these|those|it|them|all|in|at|here|T3|R2-T3|CI|UI|TS|API|CSS|HTML|JS|TypeScript|React|Swift)$/i;
  const unknownService = [...references].some(([, word]) => word && !KNOWN_NAME.test(word) && !local.test(word));
  const delegation = /\b(?:make|use|using|with|via)\s+(?!(?:a|an|the|me|us|it|my|our|this|that)\b)([\p{L}\d-]+(?:\s+[\p{L}\d-]+)?)\s+(?:to\s+)?(?:build|deploy|design|make|order|play|run|review|send|test|host|write|plan|post|launch|publish|update|create)\b/iu.exec(text);
  const serviceTarget = /\b(?:my|our|the|a|an)\s+(?:[\p{L}\d-]+\s+){1,3}(?:assistant|workspace|service|bot|integration|plugin)\b/iu;
  const unrecognized = text.replace(new RegExp("(?:^|[^\\w@])" + BOT_NAMES + "(?![\\w-])", "gi"), " ");
  if (RECIPIENT.test(text) || /@[\p{L}\d-]+/u.test(unrecognized) || serviceTarget.test(unrecognized) || /\b[\p{L}\d-]+bot\b/iu.test(unrecognized) ||
      (delegation && !KNOWN_NAME.test(delegation[1]!)) || (address && !KNOWN_NAME.test(address) &&
      !/^(?:hey|hi|hello|please|first|then|ok|okay|(?:hey )?(?:r2(?:-?t3)?|everyone|all four|the bots))$/i.test(address)) ||
      unknownService) {
    return "I couldn’t identify that assistant. Nothing sent.";
  }
}
