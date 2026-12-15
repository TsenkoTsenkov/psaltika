/**
 * Points, stars, records and the daily streak. Pure: the UI keeps the progress in storage.
 *
 * Every finished run gives 0–100 points; 50 / 75 / 90 points are one / two / three stars.
 * Points add up into a level. The best result per exercise is kept, so a run can show
 * "new record" and the lists can show the stars already earned.
 */
export type Stars = 0 | 1 | 2 | 3;
export interface Score {
  points: number;
  stars: Stars;
}

export function starsOf(points: number): Stars {
  return points >= 90 ? 3 : points >= 75 ? 2 : points >= 50 ? 1 : 0;
}

const clamp = (x: number, lo = 0, hi = 100): number => Math.max(lo, Math.min(hi, x));
export const score = (points: number): Score => {
  const p = Math.round(clamp(points));
  return { points: p, stars: starsOf(p) };
};

/** The notes of a note-by-note run (ladder drills, "нота по нота"). */
export interface StepLike {
  first: number | null;
  octave: number;
  skipped: boolean;
  wobble?: number;
  drift?: number;
}

/**
 * A note found at once and in tune is worth 1; near (two tolerances) 0.6; found only after
 * correcting 0.3; a wrong octave 0.1; skipped 0. A held note loses up to a third for
 * wobble and drift above the goals (12 and 15 cents).
 */
export function scoreSteps(res: StepLike[], tol: number): Score {
  if (!res.length) return score(0);
  let sum = 0;
  for (const r of res) {
    let v: number;
    if (r.skipped || r.first == null) v = 0;
    else if (r.octave) v = 0.1;
    else if (Math.abs(r.first) <= tol) v = 1;
    else if (Math.abs(r.first) <= 2 * tol) v = 0.6;
    else v = 0.3;
    if (v > 0 && r.wobble != null) {
      const over = Math.max(0, r.wobble - 12) / 24 + Math.max(0, Math.abs(r.drift ?? 0) - 15) / 45;
      v *= 1 - Math.min(1, over) / 3;
    }
    sum += v;
  }
  return score((100 * sum) / res.length);
}

/** What accuracy() needs of a scored note (a NoteResult fits). */
export interface NoteLike {
  status: "ok" | "near" | "off" | "wrong" | "octave" | "missing";
  perr: number | null;
  wobble: number | null;
  drift: number | null;
}

export interface Accuracy {
  /** 0–100, one decimal: how close the take was, note by note. */
  pct: number;
  /** Mean absolute error of the notes sung in the right octave, cents; null when none. */
  cents: number | null;
}

/**
 * A finer measure than "in tolerance or not": every note earns credit by how close it was.
 * Dead on = 1, at the tolerance 0.9, then down in a straight line to 0 at four tolerances.
 * The right note in the wrong octave 0.2, another note or nothing 0. A long note loses up
 * to a quarter of its credit for wobble above 12 cents and drift above 15 cents.
 */
export function accuracy(res: NoteLike[], tol: number): Accuracy {
  if (!res.length) return { pct: 0, cents: null };
  let sum = 0;
  const errs: number[] = [];
  for (const r of res) {
    if (r.perr == null || r.status === "missing" || r.status === "wrong") continue;
    if (r.status === "octave") {
      sum += 0.2;
      continue;
    }
    const e = Math.abs(r.perr);
    errs.push(e);
    let v = e <= tol ? 1 - (0.1 * e) / tol : Math.max(0, 0.9 * (1 - (e - tol) / (3 * tol)));
    if (r.wobble != null && r.drift != null) {
      const over = Math.max(0, r.wobble - 12) / 24 + Math.max(0, Math.abs(r.drift) - 15) / 45;
      v *= 1 - Math.min(1, over) / 4;
    }
    sum += v;
  }
  return {
    pct: Math.round((1000 * sum) / res.length) / 10,
    cents: errs.length ? Math.round((10 * errs.reduce((a, b) => a + b, 0)) / errs.length) / 10 : null,
  };
}

/** Where a list of scores is going: the mean of the last three against the three before. */
export function trend(pcts: number[]): number | null {
  if (pcts.length < 4) return null;
  const m = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  const n = Math.min(3, Math.floor(pcts.length / 2));
  return Math.round(10 * (m(pcts.slice(-n)) - m(pcts.slice(-2 * n, -n)))) / 10;
}

/** A timed take: exact pitch counts most, being on time the rest. */
export function scoreTake(pitchPct: number, timePct: number | null): Score {
  return score(timePct == null ? pitchPct : 0.75 * pitchPct + 0.25 * timePct);
}

/** A lesson: a phrase clean straight away is worth 1, mastered with repeats 0.6, a weak spot 0. */
export function scoreLesson(attempts: number[], passes: number, weak: Set<number>): Score {
  if (!attempts.length) return score(0);
  let sum = 0;
  attempts.forEach((a, i) => {
    if (weak.has(i)) return;
    sum += a <= passes ? 1 : a <= passes + 2 ? 0.75 : 0.6;
  });
  return score((100 * sum) / attempts.length);
}

/** Hearing test: the smallest difference heard, in cents, to points (10 c or less = 100). */
export function scoreThreshold(cents: number): Score {
  return score((100 * (120 - cents)) / 110);
}

/* ---------- progress ---------- */

export const MISSIONS = ["ear", "lad", "ex"] as const;
export type Mission = typeof MISSIONS[number];
export const DAY_BONUS = 50;

export interface Feats {
  sessions: number;
  missions: number;
  perfect: number;
  improved: number;
  combo: number;
  answers: number;
  landings: number;
  longest: number;
}

export interface Progress {
  feats?: Feats;
  avatar?: string;
  daily?: { day: string; done: Mission[] };
  /** Best points per exercise or drill id. */
  best: Record<string, number>;
  /** All points ever earned. */
  total: number;
  /** Days with practice, "YYYY-MM-DD", newest first, at most 60. */
  days: string[];
  /** Lowest scale degree reached in the low-voice drill (0 = Ни, -1 = Зо₋ …). */
  low: number | null;
}
export const emptyProgress = (): Progress => ({ best: {}, total: 0, days: [], low: null });

export const dayKey = (d: Date): string => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");

/** Days in a row up to today (or up to yesterday, if today has no practice yet). */
export function streak(days: string[], today: Date): number {
  const set = new Set(days);
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (!set.has(dayKey(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (set.has(dayKey(d))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

// A streak from an earlier version still counts even after a day off.
export function longestStreak(days: string[]): number {
  let prev = -Infinity, run = 0, longest = 0;
  for (const day of [...new Set(days)].sort()) {
    const n = Date.parse(day) / 86400000;
    run = n === prev + 1 ? run + 1 : 1;
    prev = n;
    longest = Math.max(longest, run);
  }
  return longest;
}

export interface Award {
  score: Score;
  /** Previous best, or null for a first run. */
  prev: number | null;
  record: boolean;
  /** Points added to the total. */
  gained: number;
  levelUp: boolean;
  bonus: number;
}

/**
 * Add a finished run. The total grows by the points of the run; a better result than ever
 * on this exercise earns a bonus of the improvement, so going back to old exercises pays.
 */
export type RunDetails = Partial<Pick<Feats, "combo" | "answers" | "landings">>;

export function addRun(p: Progress, id: string, s: Score, now: Date, details: RunDetails = {}): Award {
  const prev = p.best[id] ?? null;
  const record = prev == null ? s.points > 0 : s.points > prev;
  const k = dayKey(now);
  if (p.daily?.day !== k) p.daily = { day: k, done: [] };
  const task = MISSIONS.find(m => id.startsWith(m + ":"));
  let bonus = 0;
  if (task && s.stars && !p.daily.done.includes(task)) {
    p.daily.done.push(task);
    if (p.daily.done.length === MISSIONS.length) bonus = DAY_BONUS;
  }
  const gained = s.points + (prev != null && record ? s.points - prev : 0) + bonus;
  const before = level(p.total).n;
  p.total += gained;
  if (record) p.best[id] = s.points;
  const f = p.feats ??= { sessions: 0, missions: 0, perfect: 0, improved: 0, combo: 0, answers: 0, landings: 0, longest: longestStreak(p.days) };
  if (p.days[0] !== k) p.days = [k, ...p.days.filter((x) => x !== k)].slice(0, 60);
  f.sessions++;
  if (bonus) f.missions++;
  if (s.points === 100) f.perfect++;
  if (prev != null && record) f.improved++;
  f.combo = Math.max(f.combo, details.combo ?? 0);
  f.answers += details.answers ?? 0;
  f.landings += details.landings ?? 0;
  f.longest = Math.max(f.longest, streak(p.days, now));
  return { score: s, prev, record, gained, bonus, levelUp: level(p.total).n > before };
}

const LEVELS = ["Начинаещ", "Слушател", "Ученик", "Певец", "Певец на клироса", "Канонарх", "Псалт", "Първи певец", "Протопсалт"];

/** Levels get longer as they go: 300, 400, 500 … points. */
export function level(total: number): { n: number; name: string; into: number; need: number } {
  let n = 1;
  let need = 300;
  let left = total;
  while (left >= need) {
    left -= need;
    n++;
    need += 100;
  }
  return { n, name: LEVELS[Math.min(n, LEVELS.length) - 1], into: left, need };
}

export const starText = (s: number): string => "★".repeat(s) + "☆".repeat(3 - s);
