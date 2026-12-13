/**
 * Progress of a note-by-note run (a ladder drill, or an exercise sung note by note), kept
 * between visits so that a closed laptop or a reloaded page goes on where it stopped.
 */

/** Saved progress older than this is not offered any more. */
export const KEEP_MS = 7 * 24 * 3600 * 1000;

/** One finished note: its index in the run and its degree; the rest is the result itself. */
export interface DoneNote {
  i: number;
  deg: number;
}

export interface StepSave<R extends DoneNote = DoneNote> {
  /** All the notes of the run, in order. */
  degs: number[];
  /** Results of the notes sung so far: done[j] belongs to degs[j]. */
  done: R[];
  at: number;
}

const isInt = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x);

/**
 * Whether a value read back from storage is progress that can be continued: recent, not
 * finished, and every result matches its note. `degs`, when given, must be the run's notes.
 */
export function validStepSave(x: unknown, degs?: number[], now = Date.now()): x is StepSave {
  if (!x || typeof x !== "object") return false;
  const s = x as Partial<StepSave>;
  if (!isInt(s.at) || !(now - s.at < KEEP_MS) || s.at > now + 60_000) return false;
  if (!Array.isArray(s.degs) || !s.degs.length || !s.degs.every((d) => isInt(d) && d > -15 && d < 22)) return false;
  if (degs && (degs.length !== s.degs.length || degs.some((d, j) => d !== s.degs![j]))) return false;
  if (!Array.isArray(s.done) || s.done.length >= s.degs.length) return false;
  return s.done.every((r, j) => !!r && typeof r === "object" && r.i === j && r.deg === s.degs![j]);
}
