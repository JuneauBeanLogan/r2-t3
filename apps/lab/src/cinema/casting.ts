import type { Animal } from "./animals.ts";
import type { Place } from "./landscape.ts";

export type Actor = Animal | "balloon" | "kite" | "bird" | "robot" | "car" | "train" | "whale" | "astronaut";

const actors: Record<Actor, RegExp> = {
  fox: /\b(?:fox(?:es)?|vixen|fox cub)\b/,
  dog: /\b(?:dogs?|dogg(?:y|ies)|pups?|pupp(?:y|ies)|husk(?:y|ies)|retrievers?|corgis?|dachshunds?|beagles?)\b/,
  rabbit: /\b(?:rabbits?|bunn(?:y|ies)|hares?)\b/,
  wolf: /\b(?:wolf|wolves)\b/,
  cat: /\b(?:cats?|kittens?|tabby|kitt(?:y|ies))\b/,
  whale: /\b(?:whales?|humpbacks?|orcas?)\b/,
  robot: /\b(?:robots?|bots?|droids?|automatons?)\b/,
  astronaut: /\b(?:astronauts?|cosmonauts?|spaceman)\b/,
  car: /\b(?:cars?|taxis?|cabs?|roadsters?|convertibles?|racecars?|coupes?|automobiles?)\b/,
  train: /\b(?:trains?|locomotives?|express train|railroad)\b/,
  bird: /\b(?:birds?|gulls?|seagulls?|swallows?|origami cranes?|paper (?:planes?|airplanes?))\b/,
  balloon: /\bballoons?\b/,
  kite: /\bkites?\b/,
};
const settings: Record<Place, RegExp> = {
  space: /\b(?:outer space|in space|through space|orbit\w*|planets?|saturn|galax\w*|cosmos|cosmic|interstellar|nebula)\b/,
  city: /\b(?:cit(?:y|ies)|downtown|tokyo|nyc|york|paris|london|urban|skylines?|rooftops?|towns?|skyscrapers?|neon|streets?|buildings?)\b/,
  coast: /\b(?:coasts?|seaside|oceans?|sea|beach\w*|shores?|surfs?|waves?|bay)\b/,
  desert: /\b(?:deserts?|dunes?|canyons?|mars|sahara|arizona)\b/,
  forest: /\b(?:forests?|woods?|woodland\w*|trees?|pines?|meadows?|valleys?|wooded)\b/,
  mountains: /\b(?:mountain\w*|alps|hills?|alpine|cliffs?|peaks?)\b/,
};

function match<T extends string>(words: string, terms: Record<T, RegExp>) {
  return (Object.keys(terms) as T[]).find(key => terms[key].test(words));
}

// Only a color attached to a noun changes it. "A dog chasing a red
// ball under a blue sky" must leave the dog's natural coat alone.
const colors = {
  orange: "#f38f41", ginger: "#f39251", red: "#e44d42", crimson: "#cd324b", pink: "#fa8fad",
  yellow: "#ffcf49", golden: "#ffbf46", green: "#53b889", teal: "#26b5ac", turquoise: "#5bdccc",
  blue: "#4796e3", indigo: "#5362c3", purple: "#996fd2", violet: "#ac76ed", black: "#354051",
  white: "#fef4dc", grey: "#95a0ad", gray: "#95a0ad", brown: "#aa673f",
};
function color(word: string) {
  if (Object.hasOwn(colors, word)) return colors[word as keyof typeof colors];
}
export function firstColor(words: string) {
  return words.split(/[^a-z]+/).map(color).find(Boolean);
}

function tint(words: string, noun: RegExp) {
  const subject = noun.exec(words);
  if (!subject) return;
  const before = words.slice(0, subject.index).trim().replace(/(?:[ -](?:fluffy|little|tiny|giant|big|small|baby|hot|air|paper|steam|tennis|vintage|sports|toy))+$/, "");
  const after = words.slice(subject.index + subject[0].length).match(/^ (?:is |painted )([a-z]+)/)?.[1];
  return color(before.split(/[^a-z]+/).at(-1) ?? "") ?? color(after ?? "");
}

function setting(actor?: Actor): Place {
  if (actor === "kite" || actor === "whale" || actor === "bird") return "coast";
  if (actor === "car" || actor === "robot") return "city";
  if (actor === "astronaut") return "space";
  if (actor === "balloon" || actor === "train" || !actor) return "mountains";
  return "forest";
}

// The sketch, shutter caption and renderer agree about which parts can be
// illustrated. A writer may direct the camera, never replace the subject.
export function cast(words: string) {
  const actor = match(words, actors);
  const place = match(words, settings);
  const snow = /\b(?:snow\w*|winter|blizzard|flakes|frozen)\b/.test(words);
  const rain = !snow && /\b(?:rain|rains|raining|rainy|raindrops?|drizzl\w*|showers?|storm\w*|downpour)\b/.test(words);
  const sunset = /\b(?:sunset|sunrise|dawn|dusk|twilight|evening|golden hour|sun(?: | is )set\w*)\b/.test(words);
  const fireflies = /\b(?:firefl(?:y|ies)|lightning bugs?)\b/.test(words);
  const sky = /\b(?:auroras?|northern lights|southern lights|starry sky|shooting stars?|meteor\w*|milky way)\b/.test(words);
  return {
    actor, tint: actor && tint(words, actors[actor]),
    ballColor: tint(words, /\bballs?\b/), kiteColor: tint(words, actors.kite),
    place: place ?? setting(actor), snow, rain, sunset, fireflies,
    scenery: !!(sky || fireflies || place && (snow || rain || sunset)),
    journey: !!place || snow || rain || sunset || /\b(?:runs?|running|jumps?|leap\w*|walk\w*|sprint\w*|chases?|chasing|skate\w*|fly\w*)\b/.test(words),
    kite: actor !== "kite" && actors.kite.test(words),
    ball: /\b(?:balls?|tennis ball)\b/.test(words),
    skate: /\b(?:skate\w*|skating|sk8\w*)\b/.test(words),
    jump: /\b(?:jump\w*|leap\w*|hops?|hopping|bounc\w*)\b/.test(words),
    still: /\b(?:standing still|stays? still|stands?|sitting|sits?|waiting|watches|watching|parked|stationary|stops? moving)\b/.test(words),
    slow: /\b(?:slow\w*|stroll\w*|walk\w*|quietly|creeps?|creeping)\b/.test(words),
    reverse: /\b(?:right to left|to the left|leftward\w*|heading left|facing left)\b/.test(words),
  };
}
export type Cast = ReturnType<typeof cast>;
