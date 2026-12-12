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

export interface Progress {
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

export interface Award {
  score: Score;
  /** Previous best, or null for a first run. */
  prev: number | null;
  record: boolean;
  /** Points added to the total. */
  gained: number;
  levelUp: boolean;
}

/**
 * Add a finished run. The total grows by the points of the run; a better result than ever
 * on this exercise earns a bonus of the improvement, so going back to old exercises pays.
 */
export function addRun(p: Progress, id: string, s: Score, now: Date): Award {
  const prev = p.best[id] ?? null;
  const record = prev == null ? s.points > 0 : s.points > prev;
  const gained = s.points + (prev != null && record ? s.points - prev : 0);
  const before = level(p.total).n;
  p.total += gained;
  if (record) p.best[id] = s.points;
  const k = dayKey(now);
  if (p.days[0] !== k) p.days = [k, ...p.days.filter((x) => x !== k)].slice(0, 60);
  return { score: s, prev, record, gained, levelUp: level(p.total).n > before };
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
