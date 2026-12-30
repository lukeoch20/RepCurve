import { prescriptionsOf, type Prescription } from "@repcurve/engine";
import { displayLoad, kgToLb, lbToKg } from "@repcurve/shared";
import type { Units } from "@repcurve/shared";
import { lifetimeMovedKg } from "./gamify";
import { loadText, plural } from "./format";
import { localWeek } from "./plan";
import { prescriptionAt, setsForSlot, skippedPlannedSets } from "./session";
import type { ActiveSession, LoggedSet, SessionRecord } from "./types";

/**
 * What to say after a set. Three sets in four get a plain, friendly word; one in four gets
 * something more: what the weight compares to, the day's total, you against last time, a
 * milestone, or a line of training science. The kinds take turns, and nothing is said twice in a
 * workout. It's all worked out from the session, so the same set always gets the same words.
 */
export type ExtraKind = "object" | "total" | "you" | "milestone" | "science";

export interface Extra {
  kind: ExtraKind;
  title: string;
  text: string;
}

const KINDS: ExtraKind[] = ["object", "total", "you", "milestone", "science"];
const TITLE: Record<ExtraKind, string> = {
  object: "Put another way",
  total: "Today so far",
  you: "You against you",
  milestone: "Milestone",
  science: "Did you know?",
};

/** One set in this many gets something extra. */
export const EXTRA_EVERY = 4;

/** A small, stable number for a piece of text, so the same set in the same session gets the same words. */
export function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  // Mixed once more: the low bits of FNV alone barely change between similar texts.
  h ^= h >>> 15;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  return h >>> 0;
}
export const pick = <T>(xs: readonly T[], seed: number): T => xs[seed % xs.length]!;

// ---------------------------------------------------------------- the plain ones

const GOOD = ["Nice set!", "Good set.", "Solid set.", "Strong set.", "Well done."];
/** For a set with no answer about reps in reserve: it's logged, and nothing is claimed about how it went. */
const NEUTRAL = ["Logged.", "Got it.", "Saved.", "That's in the book."];

/** The coach's note after a set, with its opening word varied. The advice itself stays as it is. */
export function varyOpener(message: string, seed: number): string {
  if (message.startsWith("Good set. ")) return `${pick(GOOD, seed)} ${message.slice(10)}`;
  if (message.startsWith("Logged. ")) return `${pick(NEUTRAL, seed)} ${message.slice(8)}`;
  return message;
}

// ---------------------------------------------------------------- weight in things

/**
 * Typical weights, lb, looked up December 2026: the middle of the usual adult range for animals
 * (males where it says so by the figure), a common model for machines.
 */
export const THINGS: { lb: number; one: string; many: string }[] = [
  { lb: 45, one: "an Olympic barbell", many: "Olympic barbells" },
  { lb: 70, one: "a golden retriever", many: "golden retrievers" },
  { lb: 94, one: "a sack of cement", many: "sacks of cement" },
  { lb: 160, one: "a full beer keg", many: "full beer kegs" },
  { lb: 200, one: "a washing machine", many: "washing machines" },
  { lb: 230, one: "a newborn elephant", many: "newborn elephants" },
  { lb: 250, one: "an ostrich", many: "ostriches" },
  { lb: 250, one: "a giant panda", many: "giant pandas" }, // male, 200–300
  { lb: 280, one: "a big fridge", many: "big fridges" },
  { lb: 390, one: "a lion", many: "lions" }, // male, 375–420
  { lb: 400, one: "a silverback gorilla", many: "silverback gorillas" },
  { lb: 450, one: "a Galápagos tortoise", many: "Galápagos tortoises" }, // male, 400–500
  { lb: 460, one: "the Apollo Moon buggy", many: "Apollo Moon buggies" },
  { lb: 500, one: "an upright piano", many: "upright pianos" },
  { lb: 600, one: "a grizzly bear", many: "grizzly bears" }, // male, 400–790
  { lb: 650, one: "a vending machine", many: "vending machines" }, // 500–800 empty
  { lb: 811, one: "a touring motorcycle", many: "touring motorcycles" },
  { lb: 980, one: "a polar bear", many: "polar bears" }, // male, 775–1,200
  { lb: 990, one: "a concert grand piano", many: "concert grand pianos" },
  { lb: 1_100, one: "a horse", many: "horses" },
  { lb: 1_190, one: "a moose", many: "moose" }, // 840–1,540
  { lb: 1_500, one: "a dairy cow", many: "dairy cows" },
  { lb: 1_680, one: "a four-seat plane", many: "four-seat planes" }, // Cessna 172
  { lb: 2_050, one: "a bison", many: "bison" }, // bull, 1,800–2,400
  { lb: 2_080, one: "the Liberty Bell", many: "Liberty Bells" },
  { lb: 2_260, one: "NASA's Perseverance Mars rover", many: "Mars rovers" },
  { lb: 2_350, one: "a two-seat sports car", many: "two-seat sports cars" }, // Mazda MX-5
  { lb: 2_750, one: "a walrus", many: "walruses" }, // male
  { lb: 2_800, one: "a giraffe", many: "giraffes" }, // male, 2,600–3,000
  { lb: 2_900, one: "a small car", many: "small cars" }, // Honda Civic
  { lb: 3_400, one: "a hippo", many: "hippos" }, // male average
  { lb: 4_700, one: "a pickup truck", many: "pickup trucks" }, // Ford F-150
  { lb: 5_000, one: "a white rhino", many: "white rhinos" }, // male, 4,000–6,000
  { lb: 13_000, one: "an African elephant", many: "African elephants" },
  { lb: 18_000, one: "a T. rex", many: "T. rexes" }, // Sue, at least 9 tons
  { lb: 24_000, one: "the Hubble Space Telescope", many: "Hubble Space Telescopes" }, // at launch
];

const COUNT_WORDS = ["", "", "two", "three", "four", "five"];
/** How far off a thing's weight may be and still be "about" it. */
const CLOSE = 0.1;

/** Something that weighs about this much and hasn't been mentioned yet: "a grizzly bear", else "three washing machines". */
export function thingFor(kg: number, seed: number, used: Set<string>): string | null {
  const lb = kgToLb(kg);
  const fits = (n: number) => THINGS.filter((t) => !used.has(t.one) && Math.abs(lb / (t.lb * n) - 1) <= CLOSE).map((t) => ({ t, n }));
  let options = fits(1);
  if (options.length === 0) options = [2, 3, 4, 5].flatMap(fits);
  if (options.length === 0) return null;
  const { t, n } = pick(options, seed);
  used.add(t.one);
  return n === 1 ? t.one : `${COUNT_WORDS[n]} ${t.many}`;
}

// ---------------------------------------------------------------- one-line science

/** Each from a review or trial, checked December 2026. "Linked to" where the studies only observed people. */
export const SCIENCE = [
  // Robinson et al. 2024, Sports Medicine: strength gains similar across a wide range of reps in reserve.
  "Stopping a rep or two short of your limit builds strength about as well as going all out.",
  // Singer et al. 2024, PMID 39205815: small benefit above 60 s.
  "Resting for more than a minute between sets looks slightly better for building muscle than rushing.",
  // Zhang et al. 2025, PMC12011898.
  "Alternating two exercises saves time, with strength and muscle gains much like doing them one by one.",
  // Network meta-analysis 2021, PMID 33433148: sets taken to fatigue.
  "Lighter weights can build as much muscle as heavy ones when the sets are hard. Heavy ones build more strength.",
  // Muscle-strengthening and mortality 2022, PMC9209691: 16 cohort studies.
  "Just 30 to 60 minutes of strength work a week is linked to a 10 to 20% lower risk of dying early.",
  // Halonen et al. 2024, Scand J Med Sci Sports.
  "Muscles bounce back. In one study, what 10 weeks off took away came back in about 5 weeks of training.",
  // Del Vecchio et al. 2019, PMC6441901: motor units after 4 weeks.
  "Some of your first strength gains come from your nerves learning to drive the muscle harder.",
  // Schoenfeld et al. 2015, PMID 25601394: 0.5 to 8 s.
  "Quicker or slower reps build about the same muscle, up to around 8 seconds a rep.",
  // 2023 meta-analysis, 21 studies, 1,610 people aged 60 and over.
  "It's never too late: a review of 21 studies found strength training makes people over 60 stronger.",
  // PMC9209691 again.
  "Doing both strength work and cardio is linked to a longer life than doing neither.",
];

// ---------------------------------------------------------------- the numbers

/** Weight moved in an exercise's sets: each dumbbell of a pair and each side of a one-sided move counts. */
export function movedInSets(p: Prescription, sets: Pick<LoggedSet, "loadKg" | "reps">[]): number {
  const hands = p.loadType === "dumbbell_pair" ? 2 : 1;
  const sides = p.unilateral ? 2 : 1;
  return sets.reduce((kg, s) => kg + (s.loadKg ?? 0) * s.reps * hands * sides, 0);
}

const amount = (kg: number, units: Units): string => `${Math.round(units === "lb" ? kgToLb(kg) : kg).toLocaleString("en-US")} ${units}`;

function movedToday(active: ActiveSession): number {
  return prescriptionsOf(active.plan).reduce((kg, p) => kg + movedInSets(p, setsForSlot(active, p.slot)), 0);
}

/** Weight still to come if the rest of the plan is done as written. */
function movedToCome(active: ActiveSession): number {
  return prescriptionsOf(active.plan).reduce((kg, p) => {
    if (active.skippedSlots.includes(p.slot)) return kg;
    const logged = setsForSlot(active, p.slot).filter((s) => s.setIndex < p.sets).length;
    const left = Math.max(0, p.sets - logged - skippedPlannedSets(active, p));
    return kg + left * movedInSets(p, [{ loadKg: p.loadKg, reps: p.targetReps }]);
  }, 0);
}

/** Everything one message is built from: the session as it stood when the set was logged. */
interface Moment {
  /** The session with only the sets up to this one. */
  active: ActiveSession;
  set: LoggedSet;
  p: Prescription;
  /** Earlier sessions, finished ones only, oldest first. */
  earlier: SessionRecord[];
  units: Units;
  seed: number;
  used: Set<string>;
}

function objectText(m: Moment): string | null {
  const kg = movedInSets(m.p, setsForSlot(m.active, m.p.slot));
  const thing = kg > 0 ? thingFor(kg, m.seed, m.used) : null;
  return thing ? `${amount(kg, m.units)} on ${m.p.name} so far. That's about the weight of ${thing}.` : null;
}

function totalText(m: Moment): string | null {
  // Early on it would only repeat the set just done.
  if (m.active.sets.length < 3) return null;
  const kg = movedToday(m.active);
  if (kg > 0) {
    const thing = thingFor(kg, m.seed, m.used);
    return `${amount(kg, m.units)} lifted today.${thing ? ` That's about the weight of ${thing}.` : ""}`;
  }
  const reps = m.active.sets.reduce((n, s) => n + (prescriptionAt(m.active.plan, s.slot ?? "")?.loadType === "time" ? 0 : s.reps), 0);
  return reps > 0 ? `${reps} reps done today.` : null;
}

const ORDINAL = ["", "", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh"];

function youText(m: Moment): string | null {
  const { set, p } = m;
  const facts: string[] = [];
  const past = m.earlier
    .map((r) => r.sets.filter((s) => s.exerciseId === set.exerciseId && !s.painFlag && s.reps > 0))
    .filter((sets) => sets.length > 0);
  const unit = p.loadType === "time" ? "second" : "rep";
  const same = (s: LoggedSet) => (s.loadKg === null) === (set.loadKg === null) && Math.abs((s.loadKg ?? 0) - (set.loadKg ?? 0)) < 0.01;
  const at = set.loadKg !== null ? ` at ${loadText(set.loadKg, p.loadType, m.units)}` : "";
  const last = past.at(-1);
  if (last) {
    const before = [...past.flat(), ...setsForSlot(m.active, p.slot).filter((s) => s !== set)].filter(same);
    const everAtLoad = past.flat().some(same);
    if (everAtLoad && set.reps > Math.max(...before.map((s) => s.reps))) {
      facts.push(p.loadType === "time" ? `The longest you've ever held ${p.name}${at}.` : `The most reps you've ever done on ${p.name}${at}.`);
    }
    const lastTop = Math.max(...last.map((s) => s.loadKg ?? 0));
    if (set.loadKg !== null && lastTop > 0 && set.loadKg > lastTop + 0.01) {
      const more = displayLoad(set.loadKg - lastTop, m.units);
      if (more > 0) facts.push(`${more} ${m.units} more than last time on ${p.name}.`);
    }
    const lastSame = last.filter(same);
    const moreReps = lastSame.length > 0 ? set.reps - Math.max(...lastSame.map((s) => s.reps)) : 0;
    if (moreReps > 0) facts.push(`${plural(moreReps, `more ${unit}`)} than last time on ${p.name}${at}.`);
  }
  const week = localWeek(m.active.startedAt);
  const nth = ORDINAL[m.earlier.filter((r) => localWeek(r.finishedAt) === week).length + 1];
  if (nth) facts.push(`${nth} workout this week.`);
  if (past.length >= 2) facts.push(`You've now done ${p.name} in ${past.length + 1} workouts.`);
  return facts.find((f) => !m.used.has(f)) ?? null;
}

const LIFETIME: Record<Units, number[]> = {
  lb: [5_000, 10_000, 25_000, 50_000, 100_000, 250_000, 500_000, 1_000_000, 2_000_000],
  kg: [2_500, 5_000, 10_000, 25_000, 50_000, 100_000, 250_000, 500_000, 1_000_000],
};
const SET_COUNTS = [25, 50, 100, 250, 500, 1_000, 2_000, 3_000, 5_000];
const WORKOUTS = new Set([5, 10, 25, 50, 75, 100, 150, 200, 250, 300, 365, 500]);

function milestoneText(m: Moment): string | null {
  const { units } = m;
  const facts: string[] = [];
  const shown = (kg: number) => (units === "lb" ? kgToLb(kg) : kg);
  const today = movedToday(m.active);
  const before = lifetimeMovedKg(m.earlier);
  const crossed = (from: number, to: number, marks: number[]) => marks.filter((x) => from < x && to >= x).at(-1);

  const weight = crossed(shown(before), shown(before + today), LIFETIME[units]);
  if (weight) facts.push(`You've now lifted over ${weight.toLocaleString("en-US")} ${units} since you started.`);
  const setsBefore = m.earlier.reduce((n, r) => n + r.sets.length, 0);
  const sets = crossed(setsBefore, setsBefore + m.active.sets.length, SET_COUNTS);
  if (sets) facts.push(`That's ${sets.toLocaleString("en-US")} sets logged since you started.`);
  const workout = m.earlier.length + 1;
  if (WORKOUTS.has(workout)) facts.push(`This is workout number ${workout}.`);

  const ton = units === "lb" ? lbToKg(2_000) : 1_000;
  const tonWord = units === "lb" ? "ton" : "tonne";
  if (today >= ton) facts.push(`You've lifted more than a ${tonWord} today.`);
  // Only when the plan gets there by itself: it's never a reason to do more than planned.
  else if (today >= ton / 2 && today + movedToCome(m.active) >= ton) facts.push(`${amount(ton - today, units)} to go to a full ${tonWord} today.`);
  return facts.find((f) => !m.used.has(f)) ?? null;
}

/** A different line each session, in turn; a second one in the same session comes from well further on. */
function scienceText(m: Moment): string | null {
  for (let i = 0; i < SCIENCE.length; i++) {
    const line = SCIENCE[(m.active.index + i * 7) % SCIENCE.length]!;
    if (!m.used.has(line)) return line;
  }
  return null;
}

const TEXT: Record<ExtraKind, (m: Moment) => string | null> = {
  object: objectText,
  total: totalText,
  you: youText,
  milestone: milestoneText,
  science: scienceText,
};

/** Which set of each four gets something extra; never two sets in a row. */
export function isExtraTurn(sessionId: string, n: number): boolean {
  const spot = (block: number) => hash(`${sessionId}|turn|${block}`) % EXTRA_EVERY;
  const block = Math.floor(n / EXTRA_EVERY);
  let at = spot(block);
  if (at === 0 && block > 0 && spot(block - 1) === EXTRA_EVERY - 1) at = 1;
  return n % EXTRA_EVERY === at;
}

/** The set logged last. */
export function latestSet(active: ActiveSession): LoggedSet | null {
  return active.sets.length > 0 ? active.sets.reduce((a, b) => (b.at >= a.at ? b : a)) : null;
}

/**
 * Something extra to say about the set just logged, or null for a plain one. Always null for an
 * exercise that hurt.
 */
export function extraFor(active: ActiveSession, history: SessionRecord[], units: Units): Extra | null {
  const order = active.sets.map((s, i) => ({ s, i })).sort((a, b) => a.s.at - b.s.at || a.i - b.i).map((x) => x.s);
  if (order.length === 0 || !isExtraTurn(active.id, order.length - 1)) return null;
  const earlier = history.filter((r) => !r.skipped && r.id !== active.id).sort((a, b) => a.finishedAt - b.finishedAt);
  const kinds = [...KINDS].sort((a, b) => hash(`${active.id}|${a}`) - hash(`${active.id}|${b}`));
  const used = new Set<string>();
  let turn = 0;
  let out: Extra | null = null;
  // Said over again from the first set, so what was already said is known without storing it.
  for (let n = 0; n < order.length; n++) {
    if (!isExtraTurn(active.id, n)) continue;
    out = null;
    const set = order[n]!;
    const p = prescriptionAt(active.plan, set.slot ?? "");
    const sofar = { ...active, sets: order.slice(0, n + 1) };
    if (!p || setsForSlot(sofar, p.slot).some((s) => s.painFlag)) continue;
    const m: Moment = { active: sofar, set, p, earlier, units, seed: hash(`${active.id}|${n}`), used };
    for (let k = 0; k < kinds.length && !out; k++) {
      const kind = kinds[(turn + k) % kinds.length]!;
      const text = TEXT[kind](m);
      if (!text) continue;
      used.add(text);
      out = { kind, title: TITLE[kind], text };
      turn += k + 1;
    }
  }
  return out;
}
