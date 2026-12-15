/** Local, per-degree review schedule. Hearing and singing are distinct skills.
 * A miss is due immediately. A clean recall schedules a longer interval only
 * when due, so singing a note ten times today cannot skip tomorrow's review. */
import { dayKey, type StepLike } from "./game";

export type Skill = "ear" | "voice";
interface Recall {
  due: string;
  stage: number;
  misses: number;
}
export type Reviews = Partial<Record<Skill, Record<number, Recall>>>;
const INTERVALS = [1, 3, 7, 14, 30];

export function recall(book: Reviews, skill: Skill, degree: number, ok: boolean, now: Date): void {
  if (!Number.isInteger(degree) || degree < 0 || degree > 7) return;
  const group = book[skill] ??= {};
  const old = group[degree];
  const today = dayKey(now);
  if (!ok) {
    group[degree] = { due: today, stage: 0, misses: Math.min(20, (old?.misses ?? 0) + 1) };
    return;
  }
  if (old && old.due > today) return;
  const stage = Math.min(INTERVALS.length, (old?.stage ?? 0) + 1);
  const due = new Date(now);
  due.setDate(due.getDate() + INTERVALS[stage - 1]);
  group[degree] = { due: dayKey(due), stage, misses: Math.max(0, (old?.misses ?? 0) - 1) };
}

export function dueNotes(book: Reviews, skill: Skill, now: Date): number[] {
  const group = book[skill] ?? {};
  const today = dayKey(now);
  return Object.keys(group).map(Number)
    .filter(d => d >= 0 && d <= 7 && group[d]?.due <= today)
    .sort((a, b) => group[a].stage - group[b].stage || group[b].misses - group[a].misses ||
      group[a].due.localeCompare(group[b].due) || a - b);
}

/** Judge each degree once per take. A later correct occurrence within a single
 * phrase should not erase a slip earlier in that same phrase. */
export function reviewTake(book: Reviews, notes: { deg: number; ok: boolean }[], now: Date): void {
  const clean = new Map<number, boolean>();
  for (const { deg, ok } of notes) clean.set(deg, ok && clean.get(deg) !== false);
  for (const [deg, ok] of clean) recall(book, "voice", deg, ok, now);
}

export function stepClean(r: StepLike, tol: number): boolean {
  return r.first != null && !r.octave && Math.abs(r.first) <= tol &&
    Math.abs(r.drift ?? 0) <= 15 && (r.wobble ?? 0) <= 12;
}

/** Approach from both sides, then recall from a more distant reference.
 * At either boundary stay within the octave and avoid asking twice in a row. */
export function reviewDrill(degrees: number[]): number[] {
  const out: number[] = [];
  for (const d of degrees.slice(0, 2)) {
    const near = d === 0 ? 1 : d - 1;
    const other = d === 7 ? 5 : d === 0 ? 2 : d + 1;
    const anchor = d < 3 ? 4 : 0;
    for (const k of [near, d, other, d, anchor, d]) {
      if (out.at(-1) !== k) out.push(k);
    }
  }
  return out;
}

/** Revisit a missed ear question after at least two intervening questions. */
export function reask(queue: number[], index: number, degree: number): void {
  for (let i = index + 3; i < queue.length; i++) {
    if (queue[i - 1] !== degree && queue[i + 1] !== degree) {
      queue[i] = degree;
      return;
    }
  }
}
