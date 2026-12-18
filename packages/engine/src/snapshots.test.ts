import { describe, expect, it } from "vitest";
import { makeContext } from "./context.js";
import { loadFixtures } from "./fixtures.js";
import { generateProgram } from "./generate.js";
import { simulateTraining } from "./simulate.js";
import type { SessionPlan } from "./types.js";

/**
 * Safety net: a compact record of what the engine plans and how it progresses for every
 * fixture. Any change to plans or progression shows up here as a snapshot diff to review;
 * update with `pnpm vitest -u` only when the change is intended.
 */
const kg = (n: number | null) => (n === null ? null : Math.round(n * 100) / 100);
function summary(s: SessionPlan): string {
  const items = s.supersets.flatMap((ss) => ss.items.map((p) => `${p.exerciseId} ${p.sets}x${p.targetReps}${p.loadKg === null ? "" : `@${kg(p.loadKg)}`}`));
  const fin = s.finisher ? [`+ ${s.finisher.exerciseId} ${s.finisher.sets}`] : [];
  return `w${s.week} ${s.kind} ${s.name}${s.kind === "strength" ? `: ${[...items, ...fin].join(", ")}` : ""}`;
}

describe.each(loadFixtures())("snapshot: $name", (fx) => {
  it("plans the first two weeks the same way", () => {
    const program = generateProgram({ profile: fx.profile, equipment: fx.equipment }, { weeks: 2, createdAt: "snapshot" });
    expect({ template: program.template, sessions: program.sessions.map(summary), weeklyVolume: program.weeklyVolume }).toMatchSnapshot();
  });

  it("progresses the same way over 16 simulated weeks", () => {
    const { changes, state } = simulateTraining(makeContext(fx.profile, fx.equipment), 16);
    const actions: Record<string, number> = {};
    for (const c of changes) actions[c.action] = (actions[c.action] ?? 0) + 1;
    const finalLoads = Object.fromEntries(
      Object.values(state.exercises)
        .map((p) => [p.exerciseId, `${p.targetReps}${p.loadKg === null ? "" : `@${kg(p.loadKg)}`}`] as const)
        .sort(([a], [b]) => a.localeCompare(b)),
    );
    expect({ actions, finalLoads }).toMatchSnapshot();
  });
});
