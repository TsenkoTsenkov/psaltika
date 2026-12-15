/**
 * Real-time monophonic pitch tracker for the singing voice.
 *
 * Per 10 ms frame:
 *   1. high-pass, then low-pass + decimate to ~16 kHz;
 *   2. YIN cumulative-mean-normalised difference over the newest samples;
 *   3. every dip becomes a candidate with a probability (the pYIN threshold prior),
 *      and each candidate's period is refined on the full-rate signal;
 *   4. a fixed-lag Viterbi pass over {unvoiced, candidates} picks the path, so a
 *      single-frame octave slip costs more than staying on the true pitch.
 *
 * Two outputs per frame: `live` (no look-ahead, for the needle) and `settled`
 * (decided `lag` frames later, for scoring and the drawn trace).
 *
 * Pure TypeScript with no DOM or Web Audio dependency: it runs in the AudioWorklet,
 * on the main thread for uploaded recordings, and in Node for tests.
 */

import { MainsFilter } from "./mains";

export interface PitchConfig {
  /** Lowest pitch to look for, Hz. */
  fmin?: number;
  /** Highest pitch to look for, Hz. */
  fmax?: number;
  /** Frame hop in seconds. */
  hopSec?: number;
  /** Look-ahead of the settled output, in frames. */
  lag?: number;
}

export interface PitchFrame {
  /** Centre of the analysed span, seconds since the first sample pushed. */
  t: number;
  /** 0 when unvoiced. */
  hz: number;
  /** Periodicity 0..1 (1 = perfectly periodic). */
  conf: number;
  rms: number;
}

const MAXK = 4;
const NSTATE = MAXK + 1;

function designLowpass(taps: number, cutoff: number): Float32Array {
  // windowed sinc (Blackman), cutoff as a fraction of the sample rate
  const h = new Float32Array(taps);
  const m = (taps - 1) / 2;
  let sum = 0;
  for (let i = 0; i < taps; i++) {
    const x = i - m;
    const s = x === 0 ? 2 * cutoff : Math.sin(2 * Math.PI * cutoff * x) / (Math.PI * x);
    const w = 0.42 - 0.5 * Math.cos((2 * Math.PI * i) / (taps - 1)) + 0.08 * Math.cos((4 * Math.PI * i) / (taps - 1));
    h[i] = s * w;
    sum += h[i];
  }
  for (let i = 0; i < taps; i++) h[i] /= sum;
  return h;
}

interface Trellis {
  t: number;
  rms: number;
  n: number;
  hz: Float32Array;
  conf: Float32Array;
  bp: Int8Array;
}

export class PitchEngine {
  readonly sr: number;
  readonly hop: number;
  readonly lag: number;
  readonly fmin: number;
  readonly fmax: number;

  /** Called for every frame with the look-ahead-free estimate. */
  onLive: ((f: PitchFrame) => void) | null = null;
  /** Called for every frame, `lag` frames late, with the final estimate. */
  onSettled: ((f: PitchFrame) => void) | null = null;

  private readonly mains: MainsFilter;
  private readonly D: number;
  private readonly rate: number;
  private readonly W: number;
  private readonly tauMin: number;
  private readonly tauMax: number;
  private readonly Wf: number;
  private readonly fir: Float32Array;

  // full-rate history (high-passed) and decimated history, linear buffers that slide
  private readonly full: Float32Array;
  private nFull = 0;
  private total = 0;
  private readonly dec: Float32Array;
  private nDec = 0;
  private decNext = 0; // absolute full-rate index of the next decimated sample
  private sinceHop = 0;
  private readonly needFull: number;
  private readonly needDec: number;

  // high-pass state
  private readonly hpA: number;
  private hpX = 0;
  private hpY = 0;
  private hp2X = 0;
  private hp2Y = 0;
  private readonly lpA: number;
  private lp1 = 0;
  private lp2 = 0;

  private readonly cm: Float32Array;
  private rangeLo = 0;
  private rangeHi = 0;
  private noise = 0;
  private noiseInit = 0;

  // candidates of the current frame
  private readonly cHz = new Float32Array(MAXK);
  private readonly cP = new Float32Array(MAXK);
  private readonly cV = new Float32Array(MAXK);

  // Viterbi
  private readonly trellis: Trellis[] = [];
  private head = -1;
  private count = 0;
  private delta = new Float64Array(NSTATE);
  private deltaNext = new Float64Array(NSTATE);
  private emitted = 0;
  private frames = 0;

  constructor(sampleRate: number, cfg: PitchConfig = {}) {
    this.sr = sampleRate;
    this.mains = new MainsFilter(sampleRate);
    this.fmin = Math.max(40, cfg.fmin ?? 55);
    this.fmax = Math.min(1500, cfg.fmax ?? 800);
    this.hop = Math.max(1, Math.round(sampleRate * (cfg.hopSec ?? 0.01)));
    this.lag = Math.max(0, cfg.lag ?? 5);
    this.D = Math.max(1, Math.round(sampleRate / 16000));
    this.rate = sampleRate / this.D;
    // integration window: long enough for the lowest pitch, short enough to follow a step
    const wSec = Math.min(0.04, Math.max(0.024, 1.6 / this.fmin));
    this.W = Math.round(this.rate * wSec);
    this.tauMin = Math.max(2, Math.floor(this.rate / this.fmax));
    this.tauMax = Math.ceil(this.rate / this.fmin);
    this.Wf = this.W * this.D;
    const taps = 12 * this.D + 1;
    this.fir = designLowpass(taps, Math.min(0.45 / this.D, 2000 / sampleRate));
    this.needDec = this.W + this.tauMax + 2;
    this.needFull = Math.max(this.Wf + (this.tauMax + 2) * this.D + 2, taps + this.hop);
    this.full = new Float32Array(this.needFull * 2 + this.hop);
    this.dec = new Float32Array(this.needDec * 2 + Math.ceil(this.hop / this.D) + 2);
    this.cm = new Float32Array(this.tauMax + 2);
    this.hpA = Math.exp((-2 * Math.PI * 45) / sampleRate);
    this.lpA = 1 - Math.exp((-2 * Math.PI * 3500) / sampleRate);
    for (let i = 0; i <= this.lag; i++) {
      this.trellis.push({ t: 0, rms: 0, n: 1, hz: new Float32Array(NSTATE), conf: new Float32Array(NSTATE), bp: new Int8Array(NSTATE) });
    }
  }

  /** The singer's usual range in Hz (0, 0 = unknown). Pitches outside it are still tracked. */
  setRange(lo: number, hi: number): void {
    this.rangeLo = lo > 0 && hi > lo ? lo : 0;
    this.rangeHi = hi;
  }

  /** Delay between a sound and the frame that reports it, for a pitch of `hz` (seconds). */
  latencyFor(hz: number): number {
    return (this.Wf + this.sr / hz) / 2 / this.sr + (this.fir.length - 1) / 2 / this.sr;
  }

  push(x: Float32Array | number[]): void {
    const a = this.hpA;
    for (let i = 0; i < x.length; i++) {
      // two cascaded one-pole high-passes (~45 Hz): remove DC and rumble
      const s = this.mains.process(x[i]);
      const y1 = a * (this.hpY + s - this.hpX);
      this.hpX = s;
      this.hpY = y1;
      const y2 = a * (this.hp2Y + y1 - this.hp2X);
      this.hp2X = y1;
      this.hp2Y = y2;
      // gentle low-pass (~3.5 kHz): hiss above the voice only blurs the period estimate
      this.lp1 += this.lpA * (y2 - this.lp1);
      this.lp2 += this.lpA * (this.lp1 - this.lp2);
      if (this.nFull === this.full.length) this.slideFull();
      this.full[this.nFull++] = this.lp2;
      this.total++;
      if (++this.sinceHop === this.hop) {
        this.sinceHop = 0;
        this.analyse();
      }
    }
  }

  /** Emit the frames still held back by the look-ahead (end of a recording). */
  flush(): void {
    while (this.emitted < this.frames) this.emitSettled(this.frames - 1 - this.emitted);
  }

  private slideFull(): void {
    const keep = this.needFull;
    this.full.copyWithin(0, this.nFull - keep, this.nFull);
    this.nFull = keep;
  }

  private decimate(): void {
    const D = this.D;
    const h = this.fir;
    const T = h.length;
    const base = this.total - this.nFull; // absolute index of full[0]
    while (this.decNext < this.total) {
      const e = this.decNext - base;
      if (e - T + 1 < 0) {
        this.decNext += D;
        continue;
      }
      let acc = 0;
      for (let k = 0; k < T; k++) acc += h[k] * this.full[e - k];
      if (this.nDec === this.dec.length) {
        this.dec.copyWithin(0, this.nDec - this.needDec, this.nDec);
        this.nDec = this.needDec;
      }
      this.dec[this.nDec++] = acc;
      this.decNext += D;
    }
  }

  private analyse(): void {
    this.decimate();
    const now = this.total;
    let K = 0;
    // level of the band the voice lives in (the decimated signal is low-passed at 2 kHz)
    let rms = 0;
    const nr = Math.min(this.nDec, this.W);
    for (let i = this.nDec - nr; i < this.nDec; i++) rms += this.dec[i] * this.dec[i];
    rms = Math.sqrt(rms / Math.max(1, nr));

    // noise floor: falls at once, rises very slowly
    if (this.noiseInit < 8) {
      this.noise = this.noiseInit === 0 ? rms : Math.min(this.noise, rms);
      this.noiseInit++;
    } else this.noise = Math.min(this.noise * 1.0002, rms);
    // capped: a floor learnt while the singer was already singing (the microphone opened
    // mid-note) must not gate the voice out until the next pause
    const gate = Math.min(PitchEngine.GATE_MAX, this.noise * 2);

    let tSpan = this.Wf;
    if (this.nDec >= this.needDec && rms > 0.00045) {
      K = this.candidates();
      // A quiet note present at startup can itself set the noise floor.
      // Let it through only with strong evidence of periodicity.
      if (K && rms <= gate && this.cV[0] > 0.1) K = 0;
      // Do not announce a mains tone during the first background estimate.
      if (K && now <= this.sr * 0.13 && this.cV[0] < 0.02 &&
          Math.min(Math.abs(this.cHz[0] - 50), Math.abs(this.cHz[0] - 60)) < 0.4) K = 0;
      if (K > 0) tSpan = this.Wf + this.sr / this.cHz[0];
    }
    const t = (now - tSpan / 2 - (this.fir.length - 1) / 2) / this.sr;
    this.step(t, rms, K);
  }

  /** Fills cHz/cP/cV with up to MAXK pitch candidates; returns how many. */
  private candidates(): number {
    const y = this.dec;
    const e = this.nDec - 1;
    const W = this.W;
    const tmax = this.tauMax;
    const tmin = this.tauMin;
    const cm = this.cm;
    cm[0] = 1;
    let run = 0;
    for (let tau = 1; tau <= tmax + 1; tau++) {
      let s = 0;
      for (let j = 0, i = e; j < W; j++, i--) {
        const d = y[i] - y[i - tau];
        s += d * d;
      }
      run += s;
      cm[tau] = run > 0 ? (s * tau) / run : 1;
    }
    // Every dip is a candidate. Which one is the pitch? The first dip that is nearly as
    // deep as the deepest one: "nearly" is a margin s with an exponential prior, so each
    // dip gets the share of margins for which it would be chosen. This keeps the true
    // period ahead of its multiples (2T, 3T dip just as deep) and ahead of the half
    // period that a strong second harmonic digs (shallower than the true one).
    let vMin = Infinity;
    for (let tau = tmin; tau <= tmax; tau++) {
      const v = cm[tau];
      if (v < vMin && v < cm[tau - 1] && v <= cm[tau + 1]) vMin = v;
    }
    if (vMin > 0.8) return 0;
    // how voiced the frame is, from the depth of the deepest dip
    const pVoiced = 1 / (1 + Math.exp((vMin - PitchEngine.V_MID) / PitchEngine.V_SLOPE));
    let K = 0;
    let runF = 1;
    for (let tau = tmin; tau <= tmax; tau++) {
      const v = cm[tau];
      if (!(v < cm[tau - 1] && v <= cm[tau + 1])) continue;
      const f = 1 - Math.exp(-(v - vMin) / PitchEngine.MARGIN);
      if (f >= runF) continue;
      const mass = (runF - f) * pVoiced;
      runF = f;
      if (mass < 0.004) continue;
      const a = cm[tau - 1];
      const c = cm[tau + 1];
      const den = a - 2 * v + c;
      const sh = den > 0 ? (0.5 * (a - c)) / den : 0;
      let slot = K;
      if (K === MAXK) {
        slot = 0;
        for (let k = 1; k < MAXK; k++) if (this.cP[k] < this.cP[slot]) slot = k;
        if (this.cP[slot] >= mass) continue;
      } else K++;
      this.cHz[slot] = tau + sh; // period for now, converted below
      this.cP[slot] = mass;
      this.cV[slot] = v;
    }
    // A singer's range is known once measured: a candidate outside it is less likely
    // (this settles the ambiguous octave cases), but a lone candidate is still believed.
    if (this.rangeLo > 0 && K > 1) {
      let before = 0;
      let after = 0;
      for (let k = 0; k < K; k++) {
        const hz = this.rate / this.cHz[k];
        const out = hz < this.rangeLo ? Math.log2(this.rangeLo / hz) : hz > this.rangeHi ? Math.log2(hz / this.rangeHi) : 0;
        before += this.cP[k];
        this.cP[k] *= Math.exp(-out * 3);
        after += this.cP[k];
      }
      for (let k = 0; k < K; k++) this.cP[k] *= before / after;
    }
    // strongest first, then refine each period at the full sample rate
    for (let i = 1; i < K; i++) {
      for (let j = i; j > 0 && this.cP[j] > this.cP[j - 1]; j--) {
        this.swap(this.cHz, j);
        this.swap(this.cP, j);
        this.swap(this.cV, j);
      }
    }
    for (let k = 0; k < K; k++) this.cHz[k] = this.sr / this.refine(this.cHz[k] * this.D);
    return K;
  }

  private swap(a: Float32Array, j: number): void {
    const t = a[j];
    a[j] = a[j - 1];
    a[j - 1] = t;
  }

  /** Period in full-rate samples, to a fraction of a sample, near a coarse estimate. */
  private refine(tauC: number): number {
    const x = this.full;
    const e = this.nFull - 1;
    const Wf = this.Wf;
    const span = this.D + 1;
    const lo = Math.max(2, Math.round(tauC) - span);
    const hi = Math.min(Math.round(tauC) + span, e - Wf);
    if (hi - lo < 2) return tauC;
    let best = -1;
    let bestV = Infinity;
    let prev = 0;
    let cur = 0;
    let bestPrev = 0;
    let bestNext = 0;
    let pendingNext = false;
    for (let tau = lo; tau <= hi; tau++) {
      let s = 0;
      for (let j = 0, i = e; j < Wf; j++, i--) {
        const d = x[i] - x[i - tau];
        s += d * d;
      }
      prev = cur;
      cur = s;
      if (pendingNext) {
        bestNext = s;
        pendingNext = false;
      }
      if (tau > lo && tau < hi && s < bestV) {
        bestV = s;
        best = tau;
        bestPrev = prev;
        pendingNext = true;
      }
    }
    if (best < 0) return tauC;
    const den = bestPrev - 2 * bestV + bestNext;
    const sh = den > 0 ? (0.5 * (bestPrev - bestNext)) / den : 0;
    return best + Math.max(-1, Math.min(1, sh));
  }

  /** Highest level gate (band rms): a quiet voice a metre from a laptop is about 0.01. */
  private static readonly GATE_MAX = 0.005;

  /** Dip depth at which a frame is as likely voiced as not, and how sharp that boundary is. */
  private static readonly V_MID = 0.25;
  private static readonly V_SLOPE = 0.05;
  /** Mean of the margin prior (see candidates()). */
  private static readonly MARGIN = 0.06;

  /* ---------- fixed-lag Viterbi over {unvoiced, candidates} ---------- */
  private static readonly L_UU = Math.log(0.98);
  private static readonly L_UV = Math.log(0.02);
  private static readonly L_VV = Math.log(0.99);
  private static readonly L_VU = Math.log(0.01);
  /** Cents of pitch movement per frame that cost one nat. */
  private static readonly SIGMA = 70;
  /** Cap on the cost of a leap of any size (a new note may start anywhere). */
  private static readonly LEAP = 4.2;

  private step(t: number, rms: number, K: number): void {
    const L = this.trellis.length;
    const prevRow = this.head >= 0 ? this.trellis[this.head] : null;
    this.head = (this.head + 1) % L;
    const row = this.trellis[this.head];
    row.t = t;
    row.rms = rms;
    row.n = K + 1;
    row.hz[0] = 0;
    row.conf[0] = 0;
    let sum = 0;
    for (let k = 0; k < K; k++) {
      row.hz[k + 1] = this.cHz[k];
      row.conf[k + 1] = 1 - this.cV[k];
      sum += this.cP[k];
    }
    const d = this.delta;
    const dn = this.deltaNext;
    const eU = Math.log(Math.max(1e-3, 1 - sum));
    if (!prevRow) {
      dn[0] = eU;
      row.bp[0] = 0;
      for (let k = 1; k <= K; k++) {
        dn[k] = Math.log(Math.max(1e-3, this.cP[k - 1])) + PitchEngine.L_UV;
        row.bp[k] = 0;
      }
    } else {
      // unvoiced
      let best = d[0] + PitchEngine.L_UU;
      let bi = 0;
      for (let i = 1; i < prevRow.n; i++) {
        const v = d[i] + PitchEngine.L_VU;
        if (v > best) {
          best = v;
          bi = i;
        }
      }
      dn[0] = best + eU;
      row.bp[0] = bi;
      for (let k = 1; k <= K; k++) {
        const hz = row.hz[k];
        best = d[0] + PitchEngine.L_UV;
        bi = 0;
        for (let i = 1; i < prevRow.n; i++) {
          const dc = Math.abs(1200 * Math.log2(hz / prevRow.hz[i]));
          const v = d[i] + PitchEngine.L_VV - Math.min(dc / PitchEngine.SIGMA, PitchEngine.LEAP);
          if (v > best) {
            best = v;
            bi = i;
          }
        }
        dn[k] = best + Math.log(Math.max(1e-3, this.cP[k - 1]));
        row.bp[k] = bi;
      }
    }
    let top = 0;
    for (let k = 1; k <= K; k++) if (dn[k] > dn[top]) top = k;
    const m = dn[top];
    for (let k = 0; k <= K; k++) dn[k] -= m;
    this.delta = dn;
    this.deltaNext = d;
    this.frames++;
    this.count = Math.min(L, this.count + 1);
    if (this.onLive) this.onLive({ t, hz: row.hz[top], conf: row.conf[top], rms });
    if (this.frames - this.emitted > this.lag) this.emitSettled(this.lag);
  }

  /** Emit the frame `back` steps behind the newest, on the currently best path. */
  private emitSettled(back: number): void {
    const L = this.trellis.length;
    const row0 = this.trellis[this.head];
    let s = 0;
    for (let k = 1; k < row0.n; k++) if (this.delta[k] > this.delta[s]) s = k;
    let idx = this.head;
    for (let b = 0; b < back; b++) {
      s = this.trellis[idx].bp[s];
      idx = (idx - 1 + L) % L;
    }
    const row = this.trellis[idx];
    this.emitted++;
    if (this.onSettled) this.onSettled({ t: row.t, hz: row.hz[s], conf: row.conf[s], rms: row.rms });
  }
}

/** Track a whole recording at once (uploaded files, tests). */
export function trackBuffer(x: Float32Array, sr: number, cfg: PitchConfig = {}): PitchFrame[] {
  const eng = new PitchEngine(sr, cfg);
  const out: PitchFrame[] = [];
  eng.onSettled = (f) => out.push(f);
  eng.push(x);
  eng.flush();
  return out;
}
