/** Settings and everything remembered between visits (localStorage). */
import type { MicOpts } from "../audio/mic";
import { dueNotes, recall, reviewTake, type Reviews } from "../core/review";
import type { Exercise } from "../core/exercises";
import { DIATONIC, hzOfDeg, type Steps } from "../core/scale";

export interface Settings {
  /** Base pitch Ни, Hz. */
  ni: number;
  steps: Steps;
  /** Pitch tolerance, cents. */
  ptol: number;
  /** Onset tolerance, ms. */
  ttol: number;
  bpm: number;
  guide: boolean;
  /** Automatically sound the opening note when selecting an exercise. */
  cue: boolean;
  /** Unscored tuner on the exercise screen if mic access is already granted. */
  warmup: boolean;
  ison: boolean;
  names: boolean;
  /** Latency correction, ms. */
  lat: number;
  /** Headphones. */
  hp: boolean;
  met: "all" | "fade" | "none";
  /** Metronome clicks heard at all (off: the count-in is only shown). */
  metOn: boolean;
  mode: "coach" | "time" | "step" | "loop";
  /** Lesson: every note must be within the tolerance (otherwise twice the tolerance passes). */
  strict: boolean;
  /** Lesson: clean takes in a row needed to move on. */
  passes: number;
  /** Lesson: play the phrase after a failed take. */
  demo: boolean;
  /** Full-screen singing view: on phones only, always, or never. */
  focus: "auto" | "always" | "never";
  /** Send anonymous usage events (src/ui/telemetry.ts). */
  stats: boolean;
}

export const DEF: Settings = {
  ni: 138.59,
  steps: [...DIATONIC],
  ptol: 17,
  ttol: 120,
  bpm: 60,
  guide: true,
  cue: true,
  warmup: true,
  ison: true,
  names: true,
  lat: 0,
  hp: false,
  met: "all",
  metOn: true,
  mode: "coach",
  strict: false,
  passes: 2,
  demo: true,
  focus: "auto",
  stats: true,
};

const PRE = "psaltika3";
export const LS = {
  get<T>(k: string, d: T): T {
    try {
      const v = JSON.parse(localStorage.getItem(PRE + ":" + k) || "null");
      return v == null ? d : (v as T);
    } catch {
      return d;
    }
  },
  set(k: string, v: unknown): void {
    try {
      localStorage.setItem(PRE + ":" + k, JSON.stringify(v));
    } catch {
      /* storage full or blocked */
    }
  },
};

const reviews = LS.get<Reviews>("review", {});
export const due = (skill: "ear" | "voice"): number[] => dueNotes(reviews, skill, new Date());
export function rememberVoice(notes: { deg: number; ok: boolean }[]): void {
  reviewTake(reviews, notes, new Date());
  LS.set("review", reviews);
}
export function rememberEar(d: number, ok: boolean): void {
  recall(reviews, "ear", d, ok, new Date());
  LS.set("review", reviews);
}

export const S: Settings = { ...DEF, ...LS.get<Partial<Settings>>("settings", {}) };
if (!Array.isArray(S.steps) || S.steps.length !== 7) S.steps = [...DEF.steps];
export const save = (): void => LS.set("settings", S);
export function resetSettings(): void {
  Object.assign(S, DEF, { steps: [...DEF.steps] });
  save();
}

export interface HistRow {
  d: number;
  mode: string;
  bpm: number;
  /** % exact notes, mean pitch error (cents), % on time, mean onset (ms); null when not measured. */
  p: number | null;
  pm: number | null;
  t: number | null;
  tm: number | null;
}
export const HIST: Record<string, HistRow[]> = LS.get("hist", {});
export function addHist(id: string, row: HistRow): void {
  (HIST[id] = HIST[id] || []).unshift(row);
  HIST[id] = HIST[id].slice(0, 30);
  LS.set("hist", HIST);
}

export const CUSTOM: Exercise[] = LS.get("custom", []);
export const saveCustom = (): void => LS.set("custom", CUSTOM);

/** The measured range of the singer's voice. */
export interface Profile {
  lowHz: number;
  highHz: number;
  at: number;
}
export let profile: Profile | null = LS.get<Profile | null>("profile", null);
export function setProfile(p: Profile | null): void {
  profile = p;
  LS.set("profile", p);
}

/** Per scale degree (0 = Ни … 7 = Ни′): where the voice first lands, and octave mistakes. */
export interface DegStat {
  first: number[];
  oct: number;
  n: number;
}
export const LADDER: Record<string, DegStat> = LS.get("ladder", {});
export function addLadder(deg: number, first: number | null, octave: boolean): void {
  const s = (LADDER[deg] = LADDER[deg] || { first: [], oct: 0, n: 0 });
  s.n++;
  if (octave) s.oct++;
  else if (first != null) s.first = [first, ...s.first].slice(0, 30);
  LS.set("ladder", LADDER);
}

/** Microphone settings for notes between two scale degrees. */
export function micOpts(minDeg = -3, maxDeg = 9): MicOpts {
  let lo = hzOfDeg(minDeg, S.ni, S.steps) * 0.75;
  let hi = hzOfDeg(maxDeg, S.ni, S.steps) * 1.33;
  if (profile) {
    lo = Math.min(lo, profile.lowHz * 0.9);
    hi = Math.max(hi, profile.highHz * 1.1);
  }
  return { headphones: S.hp, fmin: Math.max(45, S.ni * 0.42), fmax: Math.min(1400, S.ni * 4.6), range: [lo, hi], latencyMs: S.lat };
}
