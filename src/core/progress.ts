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

/** Saved runs side by side, keyed by what they belong to (an exercise and its mode, a drill). */
export type Slots<T extends { at: number }> = Record<string, T>;

/**
 * Saved runs read back from storage: entries that are not recent are dropped, at most `max`
 * of the newest are kept. An older single saved run (one value, not a map) is read as one
 * entry under the key `keyOf` gives it, so progress saved by an older version is not lost.
 */
export function readSlots<T extends { at: number }>(x: unknown, keyOf: (v: T) => string | null, now = Date.now(), max = 24): Slots<T> {
  if (!x || typeof x !== "object" || Array.isArray(x)) return {};
  const fresh = (v: unknown): v is T => !!v && typeof v === "object" && isInt((v as T).at) && now - (v as T).at < KEEP_MS && (v as T).at <= now + 60_000;
  if (fresh(x)) {
    const k = keyOf(x);
    return k ? { [k]: x } : {};
  }
  const out: Slots<T> = {};
  const list = Object.entries(x as Record<string, unknown>).filter((e): e is [string, T] => fresh(e[1]));
  list.sort((a, b) => b[1].at - a[1].at);
  for (const [k, v] of list.slice(0, max)) out[k] = v;
  return out;
}

/** The newest saved run among the keys that pass `want`. */
export function newest<T extends { at: number }>(slots: Slots<T>, want: (key: string, v: T) => boolean = () => true): [string, T] | null {
  let best: [string, T] | null = null;
  for (const [k, v] of Object.entries(slots)) if (want(k, v) && (!best || v.at > best[1].at)) best = [k, v];
  return best;
}
