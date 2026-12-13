/**
 * Note by note, without time: the singer has to find each note and hold it.
 * Used by the exercise tab ("Нота по нота") and by the ladder drills.
 * It records where the voice first lands (before the singer corrects), which is the
 * honest measure of whether the note is known, and whether it landed in the wrong octave.
 */
import { mic, type MicFrame } from "../audio/mic";
import { ctx, drone, hush, now, tone } from "../audio/synth";
import { centsOf, degCents, hzOfDeg, nearestDeg } from "../core/scale";
import { median } from "./dom";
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
  private hold = 0;
  private seen = 0;
  private landing: number[] = [];
  private first: number | null = null;
  private firstOct = 0;
  private firstDeg: number | null = null;
  private sus: { t: number; c: number }[] | null = null;
  private susStart = 0;
  private silent = 0;
  private raf = 0;
  private alive = false;
  private last: MicFrame | null = null;
  readonly done: StepResult[] = [];
  get degs(): readonly number[] {
    return this.o.degs;
  }

  constructor(private readonly o: StepOpts) {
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
    mic.onLive = (f) => this.frame(f);
    this.next();
    const loop = () => {
      if (!this.alive) return;
      const f = this.last;
      const listening = now() < this.from;
      const need = this.sus ? this.o.sustain || 1 : this.o.holdSec ?? 0.6;
      this.o.onTick({
        i: this.i,
        deg: this.o.degs[this.i],
        listening,
        cents: !listening && f && f.hz > 0 ? centsOf(f.hz, S.ni) : null,
        hold: Math.min(1, (this.sus ? now() - this.susStart : this.hold) / need),
        sustaining: !!this.sus,
        level: f ? f.rms : 0,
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
    this.hold = 0;
    this.seen = 0;
    this.landing = [];
    this.first = null;
    this.firstOct = 0;
    this.firstDeg = null;
    this.sus = null;
    this.silent = 0;
    if (this.o.guide) tone(hzOfDeg(deg, S.ni, S.steps), a.currentTime + 0.05, 0.7, 0.11);
    this.from = a.currentTime + (this.o.guide ? 0.95 : 0.25);
    this.t0 = this.from;
    this.o.onNote(this.i, deg);
  }

  private finishNote(skipped: boolean): void {
    const deg = this.o.degs[this.i];
    const found = this.sus ? this.susStart : now();
    const r: StepResult = { i: this.i, deg, first: this.first, octave: this.firstOct, sungDeg: this.firstDeg, time: found - this.t0, skipped };
    if (this.sus && this.sus.length >= 30) {
      const c = this.sus.map((x) => x.c);
      const m = median(c);
      const third = Math.floor(c.length / 3);
      r.held = m - degCents(deg, S.steps);
      r.drift = median(c.slice(-third)) - median(c.slice(0, third));
      // unsteadiness is what is left once the slow slide is taken out
      const n = c.length;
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
      r.wobble = 1.4826 * median(res.map((x) => Math.abs(x - mr)));
    }
    this.done.push(r);
    this.o.onResult?.(r);
    this.next();
  }

  private frame(f: MicFrame): void {
    if (!this.alive) return;
    this.last = f;
    if (now() < this.from) return;
    const deg = this.o.degs[this.i];
    const tc = degCents(deg, S.steps);
    const c = f.hz > 0 ? centsOf(f.hz, S.ni) : null;
    const dt = 0.01;
    if (this.sus) {
      // measuring a held note: it ends after `sustain` seconds, or when the voice stops
      if (c != null && Math.abs(c - tc) < 150) {
        this.sus.push({ t: f.t, c });
        this.silent = 0;
      } else this.silent += dt;
      if (now() - this.susStart >= (this.o.sustain || 0) || this.silent > 0.5) this.finishNote(false);
      return;
    }
    if (c == null) {
      this.hold = Math.max(0, this.hold - dt);
      return;
    }
    // the first landing: skip the attack, then take the median of the next tenth of a second
    this.seen++;
    if (this.first == null && this.seen > 4) {
      this.landing.push(c);
      if (this.landing.length >= 10) {
        const m = median(this.landing);
        let e = m - tc;
        const oct = Math.round(e / 1200);
        if (oct !== 0 && Math.abs(e - oct * 1200) < 150) {
          this.firstOct = oct < 0 ? -1 : 1;
          e -= oct * 1200;
        }
        this.first = e;
        this.firstDeg = nearestDeg(m, S.steps).deg;
      }
    }
    if (Math.abs(c - tc) <= S.ptol) this.hold += dt;
    else this.hold = Math.max(0, this.hold - 2 * dt);
    if (this.hold >= (this.o.holdSec ?? 0.6)) {
      if (this.first == null) {
        this.first = median(this.landing.length ? this.landing : [c]) - tc;
        this.firstDeg = deg;
      }
      if (this.o.sustain) {
        this.sus = [];
        this.susStart = now();
      } else this.finishNote(false);
    }
  }
}
