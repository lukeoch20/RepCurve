import { benchmarkGate, firstTimer, gentleCardio } from "./care.js";
import type { Equipment, Muscle, Pattern, Profile, Split, TrainingLevel } from "@repcurve/shared";
import { SPLIT_MIN_STRENGTH_DAYS } from "./template.js";
import type { SessionKind } from "./types.js";

const SPLIT_WORD: Record<Split, string> = { full_body: "full-body", push_pull: "push/pull", upper_lower: "upper/lower", ppl: "push/pull/legs" };
const SPLIT_WHY: Record<Split, string> = {
  full_body: "Every strength session is full body, so each muscle is trained every session.",
  push_pull: "Sessions alternate push days (chest, shoulders, triceps, quads) and pull days (back, biceps, hamstrings, glutes), so each day can focus.",
  upper_lower: "Sessions alternate upper-body and lower-body days, so each day can focus.",
  ppl: "Sessions rotate push, pull and leg days, so each day goes deep on a few muscles.",
};

export function explain(
  profile: Profile,
  equipment: Equipment,
  level: TrainingLevel,
  template: SessionKind[],
  volume: Record<Muscle, number>,
  target: [number, number],
  hardSetsPerStrengthSession: number,
  extras: { missingPatterns: Pattern[]; volumeLevel?: TrainingLevel; split?: Split } = { missingPatterns: [] },
): string[] {
  const strength = template.filter((k) => k === "strength").length;
  const cardio = template.length - strength;
  const lines: string[] = [];
  const split = extras.split ?? profile.split ?? "full_body";
  const volumeLevel = extras.volumeLevel ?? level;
  lines.push(
    `You train ${template.length} days a week for about ${profile.minutesPerSession} minutes: ${strength} ${SPLIT_WORD[split]} strength session${strength === 1 ? "" : "s"}` +
      (cardio > 0 ? ` and ${cardio} ${equipment.treadmill ? "treadmill" : "walk/jog"} session${cardio === 1 ? "" : "s"}.` : "."),
  );
  lines.push(
    `${SPLIT_WHY[split]} Exercises are paired so the muscles that work hardest in one mostly rest during the other (some, like the triceps, help in both), which is how ${hardSetsPerStrengthSession} hard sets fit in ${profile.minutesPerSession} minutes.`,
  );
  if (split !== (profile.split ?? "full_body")) {
    lines.push(
      `You chose ${SPLIT_WORD[profile.split ?? "full_body"]}, but with ${strength} lifting day${strength === 1 ? "" : "s"} a week most muscles would go a week or more untrained, so your plan runs full body. With ${SPLIT_MIN_STRENGTH_DAYS[profile.split ?? "full_body"]} or more lifting days it switches to ${SPLIT_WORD[profile.split ?? "full_body"]}.`,
    );
  }
  if (volumeLevel !== level) {
    lines.push(
      `You've trained steadily long enough that your plan now gives each muscle the weekly volume for ${volumeLevel === "advanced" ? "an advanced" : "an intermediate"} lifter${level === "novice" ? ", and sessions can run to four sets of an exercise" : ""}.`,
    );
  }
  const majors: Muscle[] = ["quads", "glutes", "hamstrings", "chest", "back", "shoulders"];
  const under = majors.filter((m) => volume[m] < target[0]);
  const range = `${target[0]}–${target[1]}`;
  let verdict: string;
  if (under.length === 0) verdict = "every major muscle sits in that range";
  else {
    const list = under.map((m) => `${m} ${sets(volume[m])}`).join(", ");
    const small = under.every((m) => volume[m] >= target[0] - 2);
    verdict = small
      ? `a few muscles are a little under (${list}). That's fine: fewer sets still build strength, and a day or five more minutes would close the gap if you want it`
      : `some muscles get less than that (${list} hard sets a week against ${range}). The plan still works, mostly through strength on the lifts you do; more days, longer sessions or a different split would spread more work to them`;
  }
  lines.push(
    `That averages roughly ${sets(volume.quads)} hard sets for quads, ${sets(volume.chest)} for chest and ${sets(volume.back)} for back each week. For ${volumeLevel === "intermediate" || volumeLevel === "advanced" ? "an" : "a"} ${volumeLevel}, about ${range} per muscle is a common planning range, not a threshold; ${verdict}.`,
  );
  if (extras.missingPatterns.length > 0) {
    lines.push(
      `Your week has no ${listOf(extras.missingPatterns.map((p) => PATTERN_NAMES[p]))} work, because of your equipment, injuries or session length. Each superset pairs what is available instead.`,
    );
    // Bodyweight alone can't load a pull; say what cheaply fixes it.
    if (extras.missingPatterns.includes("row") && equipment.dumbbells.kind === "none" && equipment.bands.length === 0 && !equipment.pullupBar) {
      lines.push(
        "Your back muscles are trained by pulling, and bodyweight alone can't do that well at home. A long resistance band (rows sitting down, no anchor needed) or a dumbbell would add rows; a pull-up bar adds pull-ups.",
      );
    }
  }
  const first = firstTimer(profile);
  lines.push(
    `First weights are cautious guesses from your body weight${profile.age >= 65 ? ", age" : ""} and experience, rounded down to what you own. If your lightest weight is still too heavy for an exercise, you start on a lighter one.`,
  );
  if (first) {
    lines.push("The first time you do an exercise it's one set, the next time up to two, so you can learn the movement without being wrecked for the next day. Single-leg exercises start with support and no weight, and move on after two good sessions.");
  }
  const gate = benchmarkGate(profile.age);
  lines.push(
    gate
      ? `After ${gate.sessions} good sessions of an exercise, and at least ${gate.days} days, one set becomes a benchmark: as many clean reps as you can, stopping when you could still do about two more. It fine-tunes your working weight.`
      : "There are no as-many-as-you-can sets under 18: your working weights build from the sets you log.",
  );
  if (cardio > 0 && gentleCardio(profile)) {
    lines.push("Cardio is low impact and starts at a moderate effort. Harder minutes build up slowly, and going past 6 out of 10 is optional, after 12 good interval sessions.");
  }
  lines.push(
    "Progress follows how many good reps you have left after each set. Every set at the top of the rep range moves you up after one session with 3 or more left, or two with 1 or 2 left; a big jump in weight takes one more. Nothing left, short on reps or losing your form brings the next set down straight away.",
  );
  lines.push("Expect the first two weeks to feel awkward and a little sore. Expect weeks three to eight to be where the numbers start moving.");
  return lines;
}

const PATTERN_NAMES: Record<Pattern, string> = {
  squat: "squat",
  hinge: "hip hinge",
  horizontal_push: "push-up or press",
  vertical_push: "overhead press",
  row: "row",
  vertical_pull: "pull-up",
  core: "core",
  isolation: "arm and shoulder",
  cardio: "cardio",
};

/** Weekly sets to the nearest half, since a two-week rotation averages to halves. */
function sets(n: number): string {
  return String(Math.round(n * 2) / 2);
}

function listOf(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} or ${items[items.length - 1]}`;
}
