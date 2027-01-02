import type { CardioActivity, ExerciseChange, ProfileOverrides, SessionPlan, Soreness, SoreLevel, SwapEvent, TrainingState } from "@repcurve/engine";
import type { Equipment, Profile, SetLog } from "@repcurve/shared";

import type { Reminders } from "./calendar";
import type { MobilityState } from "./mobility";

export interface Settings {
  /** Rest after each superset round, seconds. */
  restSec: number;
  /** Rest between the exercises inside a round, seconds. */
  transitionSec: number;
  sound: boolean;
  keepAwake: boolean;
  /** A buzz on each logged set and a bigger one at the end, where the phone allows it. */
  haptics: boolean;
  /** The cardio activity the user picked last; used whenever the day's equipment and format allow. */
  cardioActivity?: CardioActivity;
  /** Training days and time last added to the phone's calendar as reminders. */
  reminders?: Reminders;
}

/**
 * Version of the stored data's shape. 2: fields this version doesn't know are kept on load, and the
 * number tells an older app that newer data is in front of it. 3: an exercise in a superset may
 * do one set fewer than the superset's rounds (older apps would wait for a set they never show).
 * 4: sets can be added to an exercise mid-session (older apps would hide them and count them
 * toward progression). 5: sets keep how they felt, which may be nothing said (older apps would read
 * those as right and move weights up).
 */
export const DATA_VERSION = 5;

export const DEFAULT_SETTINGS: Settings = { restSec: 60, transitionSec: 20, sound: true, keepAwake: true, haptics: true };

export const REST_CHOICES = [30, 45, 60, 75, 90, 120, 150, 180];
export const TRANSITION_CHOICES = [10, 15, 20, 30, 45];

/** Activity done outside RepCurve (a walk, a match, a swim), counted toward the weekly target. */
export interface ExtraActivity {
  /** Epoch ms when it was logged; also its id. */
  at: number;
  name: string;
  minutes: number;
  /** Breathing hard, few words at a time: counts double. */
  vigorous: boolean;
}

export type Location = "home" | "gym";

/** Equipment for each place the user trains, and where today's training happens. */
export interface Locations {
  home?: Equipment;
  gym?: Equipment;
  at: Location;
}

/** A body weight from a moment on. */
export interface WeightEntry {
  /** Epoch ms. */
  at: number;
  kg: number;
}

/** Everything about the user and their training that isn't a session log. */
export interface Core {
  /** The data's shape version (DATA_VERSION when this app saved it; higher if a newer app did). */
  version: number;
  profile: Profile;
  /** The age typed and when (epoch ms); `profile.age` goes up from it each year (age.ts). Missing on setups from before it was kept. */
  ageEntered?: { age: number; at: number };
  /** Equipment where the user is training now: what plans are built from. */
  equipment: Equipment;
  /** Places the user trains. Missing on setups from before locations existed. */
  locations?: Locations;
  /** `profile.bodyweightKg` was read from Apple Health; `typedKg` is what the person entered. Never saved with the rest. */
  healthWeight?: {
    typedKg: number;
    /** Weights read from Apple Health over time, oldest first. Missing on ones read before it was kept. */
    log?: WeightEntry[];
  };
  /** Body weights the person typed, oldest first. Missing until the first change (see weightLog.ts). */
  weights?: WeightEntry[];
  /** Activity logged outside RepCurve. Missing means none. */
  activities?: ExtraActivity[];
  settings: Settings;
  state: TrainingState;
  /** ISO timestamp of the first day. */
  startedAt: string;
  /** Position of the next session in the sequence. */
  nextIndex: number;
  /**
   * Programme position minus session count. Changes when days per week change, so the
   * user stays in the same week of the programme. Missing means 0.
   */
  positionOffset?: number;
  /** Corrections made on the "What RepCurve knows" screen. Missing means none. */
  profileOverrides?: ProfileOverrides;
  /** The "still sore" check-in answered for the next session. Missing means not asked yet. */
  soreCheck?: SoreCheck;
  /** The health questions, for people starting out at 65 or over. Missing means not asked yet. */
  health?: HealthCheck;
  /** Why they were away, asked after two weeks or more. Applies until the next strength session. */
  away?: AwayAnswer;
  /** The next session regenerated with other exercises ("not feeling it"). Missing means as planned. */
  regenerated?: Regenerated;
  /** Mobility: the block in progress, finished sessions and choices. Missing means none yet. */
  mobility?: MobilityState;
  /**
   * Days per week planned over time, so a schedule change doesn't rewrite past adherence.
   * Missing on setups from before changes were recorded (see scheduleOf).
   */
  schedule?: { from: number; daysPerWeek: number }[];
}

/** Yes to any of these means checking with a doctor before training. */
export interface HealthAnswers {
  /** A doctor has named a heart, kidney or metabolic condition. */
  condition: boolean;
  /** Chest pain, dizziness, fainting or unusual breathlessness. */
  symptoms: boolean;
  /** A doctor has said to limit exercise, or to do it only with supervision. */
  limited: boolean;
}

/** The health questions for people starting out at 65 or over. Without answers they were put off. */
export interface HealthCheck {
  at: number;
  answers?: HealthAnswers;
  /** Epoch ms when they said a doctor has cleared them. */
  clearedAt?: number;
}

/** What kept someone away for two weeks or more. */
export interface AwayAnswer {
  /** Epoch ms when answered, or when they said they'd been cleared. */
  at: number;
  reason: "busy" | "medical";
  /** Cleared to exercise by a doctor or physical therapist. Only for "medical". */
  cleared?: boolean;
}

/** A regenerated session: the plan for one upcoming session, leaving out these exercises. */
export interface Regenerated {
  /** The session (its position in the sequence) it's for; it lapses once that one is done or skipped. */
  index: number;
  exclude: string[];
}

/** Answers to "Still sore from last time?" for one upcoming session. */
export interface SoreCheck {
  /** The session (its position in the sequence) the answers are for. */
  index: number;
  /** Epoch ms when answered; answers go stale after a while, since soreness changes by the hour. */
  at: number;
  /** The overall answer. */
  level: SoreLevel;
  /** Every group asked about: the ones picked at `level`, the rest "none". */
  answers: Soreness[];
}

/** A weight someone says they've used lately, asked at setup. */
export interface RecentWeight {
  exerciseId: string;
  loadKg: number;
  reps: number;
}

export interface LoggedSet extends SetLog {
  /** Epoch ms when the set was logged. */
  at: number;
  /** Active workout time (pauses left out) when the set was logged. Missing on sets saved before it was kept. */
  activeMs?: number;
}

export type TimerKind = "rest" | "transition";

export interface TimerState {
  kind: TimerKind;
  /** Epoch ms when the countdown reaches zero. */
  endsAt: number;
  durationSec: number;
  /** What comes next, shown under the clock. */
  next: string;
}

export interface CardioProgress {
  segmentIndex: number;
  /** Epoch ms when the current segment ends while running; null while paused or not started. */
  segmentEndsAt: number | null;
  /** Milliseconds left in the current segment while paused. */
  remainingMs: number;
  started: boolean;
  finished: boolean;
  /** Milliseconds actually spent in segments already left behind (a skipped segment counts only its elapsed part). */
  doneMs?: number;
}

export type Tone = "good" | "adjust" | "stop";

export interface ActiveSession {
  id: string;
  index: number;
  /** The personalised plan, including any swaps made today. */
  plan: SessionPlan;
  startedAt: number;
  /** Total milliseconds spent paused so far. */
  pausedMs: number;
  pausedAt: number | null;
  minutesOverride: number | null;
  sets: LoggedSet[];
  warmupDone: string[];
  timer: TimerState | null;
  cardio: CardioProgress | null;
  /** Latest coaching per slot. */
  advice: Record<string, { message: string; tone: Tone }>;
  /** What the next set of each slot should be pre-filled with. */
  nextSet: Record<string, { loadKg: number | null; reps: number }>;
  /** Slots the user chose to skip for the rest of this session. */
  skippedSlots: string[];
  /** Single sets the user chose to skip ("not feeling it"), as "slot#setIndex". Missing means none. */
  skippedSets?: string[];
  /** Swaps made in this session, and why: the training profile learns from them. Missing means none. */
  swaps?: SwapEvent[];
  /** Sets added per slot beyond the plan. Missing means none. */
  extraSets?: Record<string, number>;
  /** The "still sore" check-in's answers before starting. Missing means not asked. */
  soreness?: Soreness[];
}

export interface CardioResult {
  minutes: number;
  /** 1-10 */
  effort: number;
  notes: string;
  /** Chest pain, faintness, dizziness or unusual breathlessness. Asked of people starting out at 65 or over. */
  symptoms?: boolean;
}

export interface SessionRecord {
  id: string;
  index: number;
  kind: "strength" | "cardio";
  name: string;
  week: number;
  startedAt: number;
  finishedAt: number;
  /** Minutes from start to finish, minus pauses. */
  activeMinutes: number;
  plan: SessionPlan;
  sets: LoggedSet[];
  changes: ExerciseChange[];
  cardio: CardioResult | null;
  deload: boolean;
  comeback: boolean;
  skipped: boolean;
  /** Swaps made in the session, and why. Missing on older records. */
  swaps?: SwapEvent[];
  /** The "still sore" check-in's answers before the session. Missing when not asked. */
  soreness?: Soreness[];
}

export interface AppData {
  core: Core | null;
  active: ActiveSession | null;
  history: SessionRecord[];
}

export const EMPTY_DATA: AppData = { core: null, active: null, history: [] };
