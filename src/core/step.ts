/**
 * Judging one note at a time, without a beat: has the singer found the note, where did
 * the voice first land, and (long-tone drills) how steadily was it held.
 *
 * Fed with pitch frames on the heard timeline, whatever their rate: every duration is
 * measured from the frames' own timestamps, so a busy main thread, a late message batch
 * or a dropped animation frame cannot stretch or shrink a hold.
 *
 * The judge keeps listening across notes. A singer going up a scale does not stop
 * between notes: the voice is still on the old note when the next one is asked for,
 * and then slides. The first landing is therefore taken from the first steady stretch
 * that is new (after a pause, or away from the pitch that was carried over), never from
 * the tail of the previous note.
 *
 * No DOM, no audio: unit-tested with the synthetic voice through the real pitch engine.
 */

export interface JudgeOpts {
  /** Tolerance, cents. */
  tol: number;
  /** Seconds in tune (accumulated) to accept a note. */
  holdSec: number;
  /** After the note is found, measure it for this many seconds (long-tone drill). */
  sustain?: number;
}

export interface Landing {
  /** Error of the first landing, cents (a whole octave removed when `octave` is set). */
  err: number;
  /** -1 / +1: the right note in the wrong octave. */
  octave: number;
  /** Where the voice landed, cents above Ни. */
  cents: number;
}

export interface HeldStats {
  /** Median error over the held part, cents. */
  held: number;
  /** Last third against first third, cents (negative = sagging). */
  drift: number;
  /** Robust spread once the slow slide is taken out, cents. */
  wobble: number;
}

export type JudgeEvent = "found" | "done" | null;

/** Frames of smoothing (median): takes out tracker jitter, keeps a 50 ms response. */
const SMOOTH = 5;
/** Steady: this long, all within SPREAD cents of each other (after smoothing). */
const STEADY_SEC = 0.1;
/** The landing is the median of this much of the first steady stretch (about a vibrato cycle). */
const LAND_SEC = 0.2;
/** The centre of the voice is its mean over this long (one vibrato cycle at 5 Hz)… */
const CENTRE_SEC = 0.2;
/** …and is known once this much of it is there. */
const CENTRE_MIN = 0.12;
const SPREAD = 70;
/** A stretch counts as new when it is this far from the pitch carried over. */
const MOVED = 50;
/** Holding on to the carried-over pitch this long after the cue still counts as the answer. */
const CARRY_SEC = 1.5;
/** Voice gaps shorter than this (a breath, a consonant, a tracker dropout) are bridged. */
const GAP_SEC = 0.2;
/** The longest step one frame may count for. */
const MAX_DT = 0.03;

function median(a: number[]): number {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function heldStats(c: number[], target: number): HeldStats {
  const n = c.length;
  const third = Math.max(1, Math.floor(n / 3));
  const drift = median(c.slice(-third)) - median(c.slice(0, third));
  const mx = (n - 1) / 2;
  const my = c.reduce((a, b) => a + b, 0) / n;
  let nu = 0;
  let de = 0;
  for (let j = 0; j < n; j++) {
    nu += (j - mx) * (c[j] - my);
    de += (j - mx) ** 2;
  }
  const slope = de ? nu / de : 0;
  const res = c.map((x, j) => x - (my + slope * (j - mx)));
  const mr = median(res);
  return { held: median(c) - target, drift, wobble: 1.4826 * median(res.map((x) => Math.abs(x - mr))) };
}

export class StepJudge {
  // continuous across notes
  private lastT = -1;
  private lastVoiced = -Infinity;
  private win: number[] = [];
  /** Smoothed frames of the last CENTRE_SEC, without a gap longer than GAP_SEC. */
  private hist: { t: number; c: number }[] = [];

  // per note
  private target = 0;
  private startAt = 0;
  private carry: number | null = null;
  private carryKnown = false;
  private broke = false;
  private landing: Landing | null = null;
  private landFrom: number | null = null;
  private landVals: number[] = [];
  private holdT = 0;
  private foundT: number | null = null;
  private sus: number[] = [];
  private susSilent = 0;
  private finished = false;
  /** Smoothed pitch of the latest frame, cents above Ни (null = no voice). */
  cents: number | null = null;

  constructor(private readonly o: JudgeOpts) {}

  /** A new note: `target` in cents above Ни; frames before `startAt` only set the context. */
  next(target: number, startAt: number): void {
    this.target = target;
    this.startAt = startAt;
    this.carry = null;
    this.carryKnown = false;
    this.broke = false;
    this.landing = null;
    this.landFrom = null;
    this.landVals = [];
    this.holdT = 0;
    this.foundT = null;
    this.sus = [];
    this.susSilent = 0;
    this.finished = false;
  }

  get first(): Landing | null {
    return this.landing;
  }

  /** 0..1: progress of the hold, or of the sustain once the note is found. */
  progress(): number {
    if (this.foundT != null) return this.o.sustain ? Math.min(1, (this.lastT - this.foundT) / this.o.sustain) : 1;
    return Math.min(1, this.holdT / this.o.holdSec);
  }

  get sustaining(): boolean {
    return this.foundT != null && !!this.o.sustain && !this.finished;
  }

  /** Heard time at which the note was found (null: not yet). */
  get found(): number | null {
    return this.foundT;
  }

  /** The held part of a long tone, once at least 0.3 s of it was measured. */
  held(): HeldStats | null {
    return this.sus.length >= 30 ? heldStats(this.sus, this.target) : null;
  }

  /**
   * Where the voice is centred now: the mean over about one vibrato cycle, as the ear
   * hears a note with vibrato. Null while the voice moves (a slide) or has just started.
   */
  centre(): number | null {
    const h = this.hist;
    if (h.length < 2 || h[h.length - 1].t - h[0].t < CENTRE_MIN) return null;
    let lo = Infinity;
    let hi = -Infinity;
    let sum = 0;
    for (const x of h) {
      lo = Math.min(lo, x.c);
      hi = Math.max(hi, x.c);
      sum += x.c;
    }
    return hi - lo > 2 * SPREAD ? null : sum / h.length;
  }

  /** One pitch frame: heard time `t`, the voice in cents above Ни (null = no voice). */
  push(t: number, raw: number | null): JudgeEvent {
    const dt = this.lastT < 0 ? 0.01 : Math.max(0, Math.min(MAX_DT, t - this.lastT));
    this.lastT = t;
    // the pitch carried over the cue: the one the voice was on when the note was asked for
    if (!this.carryKnown && t >= this.startAt) {
      this.carryKnown = true;
      this.carry = t - this.lastVoiced <= GAP_SEC && this.hist.length ? median(this.hist.map((x) => x.c)) : null;
    }
    // smoothing and the recent history survive short gaps only
    let c: number | null = null;
    if (raw != null) {
      if (t - this.lastVoiced > GAP_SEC) {
        this.win = [];
        this.hist = [];
      }
      this.lastVoiced = t;
      this.win.push(raw);
      if (this.win.length > SMOOTH) this.win.shift();
      c = median(this.win);
      this.hist.push({ t, c });
      while (this.hist.length && this.hist[0].t < t - CENTRE_SEC) this.hist.shift();
    }
    this.cents = c;
    if (this.finished || t < this.startAt) return null;
    const gap = raw == null && t - this.lastVoiced > GAP_SEC;
    if (gap) this.broke = true;

    if (this.foundT != null) return this.sustainFrame(t, raw, dt);

    this.landingFrame(t, c, gap);
    const m = c == null ? null : this.centre();
    if (m != null && Math.abs(m - this.target) <= this.o.tol) this.holdT += dt;
    else if (c != null || gap) this.holdT = Math.max(0, this.holdT - dt);

    if (this.holdT >= this.o.holdSec) {
      if (!this.landing) this.land(this.landVals.length ? median(this.landVals) : (m ?? c ?? this.target));
      this.foundT = t;
      if (!this.o.sustain) {
        this.finished = true;
        return "done";
      }
      return "found";
    }
    return null;
  }

  /** The first new steady stretch after the cue: its first fifth of a second is the landing. */
  private landingFrame(t: number, c: number | null, gap: boolean): void {
    if (this.landing) return;
    if (this.landFrom != null) {
      // collecting: until LAND_SEC have passed, the voice leaves, or it stops
      const m = median(this.landVals);
      if (c == null) {
        if (gap) this.land(m);
        return;
      }
      if (Math.abs(c - m) > SPREAD) {
        this.land(m);
        return;
      }
      this.landVals.push(c);
      if (t - this.landFrom >= LAND_SEC) this.land(median(this.landVals));
      return;
    }
    if (c == null) return;
    const w = this.hist.filter((x) => x.t >= t - STEADY_SEC - 0.005);
    if (w.length < 2 || w[w.length - 1].t - w[0].t < STEADY_SEC - 0.015) return;
    let lo = Infinity;
    let hi = -Infinity;
    for (const x of w) {
      lo = Math.min(lo, x.c);
      hi = Math.max(hi, x.c);
    }
    if (hi - lo > SPREAD) return;
    const m = median(w.map((x) => x.c));
    const fresh =
      this.carry == null ||
      this.broke ||
      Math.abs(m - this.carry) > MOVED ||
      // asked for the note it is already on
      Math.abs(this.carry - this.target) <= MOVED ||
      t - this.startAt >= CARRY_SEC;
    if (!fresh) return;
    this.landFrom = w[0].t;
    this.landVals = w.map((x) => x.c);
  }

  private land(m: number): void {
    let e = m - this.target;
    let octave = 0;
    const oct = Math.round(e / 1200);
    if (oct !== 0 && Math.abs(e - oct * 1200) < 150) {
      octave = oct < 0 ? -1 : 1;
      e -= oct * 1200;
    }
    this.landing = { err: e, octave, cents: m };
  }

  private sustainFrame(t: number, raw: number | null, dt: number): JudgeEvent {
    // measuring a held note: it ends after `sustain` seconds, or when the voice stops
    if (raw != null && Math.abs(raw - this.target) < 150) {
      this.sus.push(raw);
      this.susSilent = 0;
    } else this.susSilent += dt;
    if (t - (this.foundT as number) >= (this.o.sustain || 0) || this.susSilent > 0.5) {
      this.finished = true;
      return "done";
    }
    return null;
  }
}
