/**
 * Note by note, without time: the singer has to find each note and hold it.
 * Used by the exercise tab ("Нота по нота") and by the ladder drills.
 * It records where the voice first lands (before the singer corrects), which is the
 * honest measure of whether the note is known, and whether it landed in the wrong octave.
 */
import { mic, type MicFrame } from "../audio/mic";
import { ctx, drone, hush, now, tone } from "../audio/synth";
import { centsOf, degCents, hzOfDeg, nearestDeg } from "../core/scale";
import { StepJudge } from "../core/step";
import { S } from "./state";

export interface StepResult {
  i: number;
  deg: number;
  /** First landing, cents from the note (a whole octave removed when `octave` is set). */
  first: number | null;
  /** The first landing was an octave below (-1) or above (+1). */
  octave: number;
  /** The scale degree of the first landing. */
  sungDeg: number | null;
  /** Seconds until the note was held in tune. */
  time: number;
  skipped: boolean;
  /** Sustain drills: spread and drift of the held note, cents; and its median error. */
  wobble?: number;
  drift?: number;
  held?: number;
}

export interface StepTick {
  i: number;
  deg: number;
  /** The singer should listen (guide tone sounding). */
  listening: boolean;
  /** Voice in cents above Ни, or null. */
  cents: number | null;
  /** 0..1 progress of the hold (or of the sustain when sustaining). */
  hold: number;
  sustaining: boolean;
  level: number;
  /** No sound has come from the microphone for a while (the system paused the audio). */
  stalled: boolean;
}

export interface StepOpts {
  degs: number[];
  /** Play each note before it is sung. */
  guide: boolean;
  /** Seconds in tune needed to accept a note. */
  holdSec?: number;
  /** After the note is found, measure it for this many seconds (hold drill). */
  sustain?: number;
  onNote: (i: number, deg: number) => void;
  onTick: (t: StepTick) => void;
  onResult?: (r: StepResult) => void;
  onDone: (res: StepResult[], aborted: boolean) => void;
  /** Go on from saved progress: the results of the notes already sung, in order. */
  prior?: StepResult[];
}

export class StepRunner {
  private i = -1;
  private from = 0;
  private t0 = 0;
  private raf = 0;
  private alive = false;
  private last: MicFrame | null = null;
  private readonly judge: StepJudge;
  readonly done: StepResult[] = [];
  get degs(): readonly number[] {
    return this.o.degs;
  }

  constructor(private readonly o: StepOpts) {
    this.judge = new StepJudge({ tol: S.ptol, holdSec: o.holdSec ?? 0.6, sustain: o.sustain });
    if (o.prior) {
      this.done.push(...o.prior);
      this.i = o.prior.length - 1;
    }
  }

  /** The microphone must already be running. */
  start(): void {
    const a = ctx();
    this.alive = true;
    // heard only while the ison is switched on, so it can be toggled during the drill
    drone(S.ni, a.currentTime + 0.05, 1800, 0.04);
    // the needle follows the look-ahead-free estimate; the judging uses the settled frames
    // (50 ms later, with octave slips already corrected), every one of them, in order
    mic.onLive = (f) => {
      this.last = f;
    };
    mic.onSettled = (f) => this.frame(f);
    this.next();
    const loop = () => {
      if (!this.alive) return;
      const f = this.last;
      const listening = now() < this.from;
      const stalled = mic.stalled();
      // the context was suspended by the system (a call, a route change): ask it to go on
      if (stalled) ctx();
      const voiced = !stalled && f && f.hz > 0;
      this.o.onTick({
        i: this.i,
        deg: this.o.degs[this.i],
        listening,
        cents: voiced ? centsOf((f as MicFrame).hz, S.ni) : null,
        hold: this.judge.progress(),
        sustaining: this.judge.sustaining,
        level: f && !stalled ? f.rms : 0,
        stalled,
      });
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  /** What should be sounding now: the note to sing, or null while the guide plays. */
  target(): { deg: number; i: number } | null {
    if (!this.alive || this.i < 0 || this.i >= this.o.degs.length || now() < this.from) return null;
    return { deg: this.o.degs[this.i], i: this.i };
  }

  skip(): void {
    if (!this.alive) return;
    this.finishNote(true);
  }

  stop(aborted = true): void {
    if (!this.alive) return;
    this.alive = false;
    cancelAnimationFrame(this.raf);
    hush();
    mic.stop();
    this.o.onDone(this.done, aborted);
  }

  private next(): void {
    this.i++;
    if (this.i >= this.o.degs.length) {
      this.stop(false);
      return;
    }
    const a = ctx();
    const deg = this.o.degs[this.i];
    if (this.o.guide) tone(hzOfDeg(deg, S.ni, S.steps), a.currentTime + 0.05, 0.7, 0.11);
    // without a guide the next note is asked for at once: the singer simply moves on
    this.from = a.currentTime + (this.o.guide ? 0.95 : 0.15);
    this.t0 = this.from;
    this.judge.next(degCents(deg, S.steps), this.from);
    this.o.onNote(this.i, deg);
  }

  private finishNote(skipped: boolean): void {
    const deg = this.o.degs[this.i];
    const j = this.judge;
    const first = j.first;
    const found = j.found ?? now();
    const r: StepResult = {
      i: this.i,
      deg,
      first: first ? first.err : null,
      octave: first ? first.octave : 0,
      sungDeg: first ? nearestDeg(first.cents, S.steps).deg : null,
      time: Math.max(0, found - this.t0),
      skipped,
    };
    const h = j.held();
    if (h) {
      r.held = h.held;
      r.drift = h.drift;
      r.wobble = h.wobble;
    }
    this.done.push(r);
    this.o.onResult?.(r);
    this.next();
  }

  private frame(f: MicFrame): void {
    if (!this.alive) return;
    const ev = this.judge.push(f.t, f.hz > 0 ? centsOf(f.hz, S.ni) : null);
    if (ev === "done") this.finishNote(false);
  }
}
