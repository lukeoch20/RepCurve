import type { Equipment, Exercise, LoadType, Muscle, Pattern, Profile, Rir, TrainingLevel } from "@repcurve/shared";
import type { TrainingState } from "./state.js";

export type SessionKind = "strength" | "cardio";

export interface Prescription {
  /** Stable position in the session, e.g. "A.squat" or "B.core". */
  slot: string;
  exerciseId: string;
  name: string;
  pattern: Pattern;
  loadType: LoadType;
  unilateral: boolean;
  /** Sets of this exercise: the superset's rounds, or one fewer when it sits out the last round. */
  sets: number;
  /** Reps, or seconds for time-based exercises. */
  repRange: [number, number];
  /** What each set is pre-filled with: reps, or seconds for time-based exercises. */
  targetReps: number;
  /** kg per dumbbell; null for bodyweight, band and time exercises. */
  loadKg: number | null;
  loadDisplay: string;
  targetRir: Rir;
  /** First set is "as many good reps as you can, stop with 2 left, cap 20". */
  benchmarkSet: boolean;
  /** First time on this exercise from an estimated weight: one step up is allowed within the session. */
  coldStart?: boolean;
  /** Done in place of this planned exercise: an easier version to learn on, or lighter than the lightest weight owned. */
  insteadOf?: { id: string; name: string; why: "entry" | "too_heavy" };
  /** It hurt last time: ask how it feels before starting, and offer to skip or swap. */
  painCheck?: boolean;
  /** The recently painful area this exercise loads (e.g. "Shoulder"), when the check-in is for that. */
  caution?: string;
  /** Sets of this exercise skipped one at a time in the session ("not feeling it"): it's held at its weight. */
  skippedSets?: number;
  /**
   * In an alternate block, the exercise this slot uses in the other blocks. Swaps and ladder moves
   * the person made on that exercise carry over here.
   */
  alternateOf?: string;
  /** Works a muscle group still very sore today: `setOff` when it does one set fewer for it. Held at its weight. */
  sore?: { groups: Muscle[]; setOff: boolean };
  cue?: string;
}

export interface Superset {
  label: string;
  rounds: number;
  items: Prescription[];
  /** Seconds between the exercises within a round. */
  transitionSec: number;
  /** Seconds after each round. */
  restSec: number;
  estimatedSec: number;
}

export interface WarmupItem {
  name: string;
  prescription: string;
}

export type CardioIntent = "warmup" | "easy" | "steady" | "hard" | "cooldown";

export interface CardioSegment {
  minutes: number;
  intent: CardioIntent;
  /** 1–10 perceived effort. */
  effort: number;
  /** The hardest it should get, for people building up slowly. */
  maxEffort?: number;
  note?: string;
}

/** What you do for cardio, separate from how (steady or intervals). Ids match the evidence catalog. */
export type CardioActivity = "walking" | "running" | "cycling" | "elliptical" | "rowing" | "stairs" | "jump_rope" | "marching";

export interface CardioPlan {
  /** Where walking or running happens (a treadmill or outside), or a jump rope. */
  mode: "treadmill" | "outdoor" | "jump_rope";
  /** The activity planned. Missing on plans saved before activities were separate (walking). */
  activity?: CardioActivity;
  /** Activities the user's equipment allows in this format, to switch to. */
  options?: CardioActivity[];
  style: "steady" | "incline_walk" | "intervals";
  segments: CardioSegment[];
  totalMinutes: number;
  /** The first cardio after two weeks or more without any: steady and easy. */
  easeBack?: boolean;
}

export interface SessionPlan {
  id: string;
  /** 0-based position in the open-ended sequence of sessions. */
  index: number;
  week: number;
  /** 0-based index within the week. */
  dayIndex: number;
  kind: SessionKind;
  /** Strength variant key ("A", "B", "C") or "cardio". */
  variant: string;
  name: string;
  budgetMinutes: number;
  estimatedMinutes: number;
  warmupMinutes: number;
  warmup: WarmupItem[];
  supersets: Superset[];
  finisher: Prescription | null;
  cardio: CardioPlan | null;
  /** Lighter session: part of a deload, or the first session back after a break. */
  deload: boolean;
  /** Why a deload session is lighter: recent grinds, or a planned light week. Set only when `deload` is. */
  deloadReason?: "strain" | "scheduled";
  comeback: boolean;
  /** Coming back after a break. Set only when `comeback` is. */
  easeBack?: {
    /** The first session back, when weights come down once. */
    first: boolean;
    /** Days away, on the first session back. */
    days?: number;
    /** The break was for illness, injury or surgery. On the first session back. */
    medical?: boolean;
    /** Share taken off working weights. */
    cut: number;
    /** Most good sessions any of today's exercises still needs at reduced sets, this one included. */
    left: number;
  };
  /** Plain-language notes about compromises in this session, e.g. settings that leave little room. */
  notes?: string[];
  /** Movements the user's equipment can't train, and the smallest step that would cover them. */
  coverage?: string[];
}

export interface Program {
  createdAt: string;
  level: TrainingLevel;
  weeks: number;
  template: SessionKind[];
  sessions: SessionPlan[];
  /** Hard sets per muscle group in a full week (primary = 1, secondary = 0.5). */
  weeklyVolume: Record<Muscle, number>;
  volumeTarget: [number, number];
  explanation: string[];
}

export interface GenerateOptions {
  weeks?: number;
  /** Known e1RM per exercise id (kg per dumbbell), e.g. from a benchmark. */
  e1rmByExercise?: Record<string, number>;
  /** Rest after each superset round, seconds. Defaults by time budget. */
  restSec?: number;
  /** Seconds between exercises within a round. */
  transitionSec?: number;
  /**
   * The user's training state. When given, the weekly volume and explanation describe the
   * sessions the user actually gets now (their exercises, rep targets and fitted rounds).
   */
  state?: TrainingState;
  /**
   * Position of the user's next session. The weekly volume and explanation then describe the week
   * they're in (from week 2: week 1 is the lighter benchmark week), alternate exercises included.
   */
  position?: number;
  createdAt?: string;
}

export interface GenerateInput {
  profile: Profile;
  equipment: Equipment;
}

/** How an exercise is loaded, for choosing between machines, free weights, bands and bodyweight. */
export type LoadClass = "machine" | "cable" | "barbell" | "dumbbell" | "band" | "bodyweight";

export interface Pool {
  /** Everything the user can do, including optional and advanced exercises (for swaps). */
  exercises: Exercise[];
  /** Exercises the planner may pick, by ladder, easiest first. */
  byLadder: Map<string, Exercise[]>;
  /** Kinds of loading to try first, most preferred first. */
  classOrder: LoadClass[];
}
