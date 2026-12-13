import { describe, expect, it } from "vitest";
import { PitchEngine } from "../src/core/pitch/engine";
import { degCents, DIATONIC, hzOfDeg } from "../src/core/scale";
import { StepJudge, type JudgeOpts } from "../src/core/step";

const SR = 48000;
const NI = 138.6; // C♯3, a low male voice
const UPDOWN = [0, 1, 2, 3, 4, 5, 6, 7, 6, 5, 4, 3, 2, 1, 0];

interface Note {
  i: number;
  deg: number;
  first: number | null;
  octave: number;
  time: number;
  drift?: number;
  wobble?: number;
}

interface Singer {
  /** Seconds after the cue before the voice leaves the old note. */
  react: number;
  /** Error of the first landing for note i, cents; it is corrected after `fix` seconds. */
  miss?: (i: number) => number;
  fix?: number;
  /** Cents of slow sag per second on a held note. */
  sag?: number;
  vibrato?: number;
  /** Silent between notes (otherwise legato: the voice never stops). */
  breaths?: boolean;
  /** Voice already sounding (on Ни) when the microphone opens. */
  early?: boolean;
}

/**
 * A closed loop: the app asks for a note, the singer reacts, the sound goes through the
 * real pitch engine and the judge decides. Returns what the runner would record.
 */
function simulate(degs: number[], s: Singer, o: JudgeOpts & { guide: boolean }, maxSec = 90): { notes: Note[]; end: number } {
  const eng = new PitchEngine(SR, { fmin: NI * 0.42, fmax: NI * 4.6 });
  const judge = new StepJudge(o);
  const notes: Note[] = [];
  let i = -1;
  let cueAt = 0;
  let from = 0;
  let prevHz = s.early ? NI : 0;
  let curHz = prevHz;
  const next = (now: number): void => {
    i++;
    if (i >= degs.length) return;
    cueAt = now;
    from = now + (o.guide ? 0.95 : 0.15);
    judge.next(degCents(degs[i], DIATONIC), from);
  };
  eng.onSettled = (f) => {
    if (i >= degs.length) return;
    const ev = judge.push(f.t, f.hz > 0 ? 1200 * Math.log2(f.hz / NI) : null);
    if (ev === "done") {
      const first = judge.first;
      const h = judge.held();
      notes.push({ i, deg: degs[i], first: first ? first.err : null, octave: first ? first.octave : 0, time: (judge.found as number) - from, drift: h?.drift, wobble: h?.wobble });
      next(f.t);
    }
  };
  const block = 128;
  const buf = new Float32Array(block);
  let phase = 0;
  let t = 0;
  let rnd = 7;
  const noise = (): number => {
    rnd = (rnd * 1103515245 + 12345) >>> 0;
    return (rnd / 4294967296) * 2 - 1;
  };
  // the microphone opens at 0, the first note is asked for half a second later
  const startAt = 0.5;
  let started = false;
  while (t < maxSec && i < degs.length) {
    for (let n = 0; n < block; n++, t += 1 / SR) {
      if (!started && t >= startAt) {
        started = true;
        next(t);
      }
      let hz = 0;
      if (started && i < degs.length) {
        const target = hzOfDeg(degs[i], NI, DIATONIC);
        // listening to the guide: stays on the old note (or silent with breaths)
        const sing = t >= (o.guide ? from : cueAt) + s.react;
        if (!sing) hz = s.breaths ? 0 : prevHz;
        else {
          const since = t - ((o.guide ? from : cueAt) + s.react);
          let c = s.miss && since < (s.fix ?? 0.4) ? s.miss(i) : 0;
          if (s.sag && judge.found != null) c -= s.sag * Math.max(0, t - (judge.found as number));
          const goal = target * 2 ** (c / 1200);
          // an 80 ms glide from the old note
          const g = prevHz > 0 ? Math.min(1, since / 0.08) : 1;
          hz = prevHz > 0 ? prevHz * (goal / prevHz) ** g : goal;
          curHz = goal;
        }
      } else if (!started) hz = prevHz;
      let x = 0;
      if (hz > 0) {
        const v = hz * 2 ** (((s.vibrato ?? 20) * Math.sin(2 * Math.PI * 5.3 * t)) / 1200);
        phase += (2 * Math.PI * v) / SR;
        // a voice-like spectrum: falling harmonics, a little breath
        for (let h = 1; h <= 12; h++) x += Math.sin(h * phase) / h ** 1.1;
        x *= 0.12;
      }
      buf[n] = x + 0.003 * noise();
    }
    eng.push(buf);
    // the note in progress is now the one the voice holds
    if (i >= 0 && i < degs.length && curHz > 0 && notes.length === i) prevHz = curHz;
    else if (notes.length > i - 1 && i > 0 && curHz > 0) prevHz = curHz;
  }
  return { notes, end: t };
}

const OPTS = { tol: 17, holdSec: 0.6 };

describe("note by note: continuous singing", () => {
  it("a legato scale without a guide: every note found, every landing clean", () => {
    const { notes } = simulate(UPDOWN, { react: 0.25 }, { ...OPTS, guide: false });
    expect(notes.length).toBe(UPDOWN.length);
    for (const n of notes) {
      expect(n.octave, `note ${n.i}`).toBe(0);
      expect(Math.abs(n.first as number), `note ${n.i} first ${n.first}`).toBeLessThan(10);
      expect(n.time, `note ${n.i}`).toBeLessThan(1.3);
    }
  });

  it("a legato scale with the guide: the old note held through the cue is not taken for the landing", () => {
    const { notes } = simulate(UPDOWN, { react: 0.35 }, { ...OPTS, guide: true });
    expect(notes.length).toBe(UPDOWN.length);
    for (const n of notes) expect(Math.abs(n.first as number), `note ${n.i} first ${n.first}`).toBeLessThan(10);
  });

  it("landing misses are measured, then corrected notes are accepted", () => {
    const miss = (i: number): number => (i % 3 === 1 ? -45 : i % 3 === 2 ? 35 : 0);
    const { notes } = simulate(UPDOWN, { react: 0.25, miss, fix: 0.45 }, { ...OPTS, guide: false });
    expect(notes.length).toBe(UPDOWN.length);
    for (const n of notes) expect(Math.abs((n.first as number) - miss(n.i)), `note ${n.i}: ${n.first}`).toBeLessThan(12);
  });

  it("with breaths between notes it works the same", () => {
    const { notes } = simulate(UPDOWN, { react: 0.3, breaths: true }, { ...OPTS, guide: true });
    expect(notes.length).toBe(UPDOWN.length);
    for (const n of notes) expect(Math.abs(n.first as number)).toBeLessThan(10);
  });

  it("a wobbly beginner (±30 cents vibrato) still gets through the scale", () => {
    const { notes } = simulate(UPDOWN, { react: 0.25, vibrato: 30 }, { ...OPTS, guide: false });
    expect(notes.length).toBe(UPDOWN.length);
    for (const n of notes) expect(n.time).toBeLessThan(2.5);
  });

  it("long tones: the sag is measured", () => {
    const { notes } = simulate([0, 3, 4], { react: 0.25, sag: 12, vibrato: 6 }, { ...OPTS, sustain: 4, guide: true });
    expect(notes.length).toBe(3);
    for (const n of notes) {
      expect(n.drift as number).toBeLessThan(-25);
      expect(n.drift as number).toBeGreaterThan(-45);
      expect(n.wobble as number).toBeLessThan(12);
    }
  });

  it("singing already when the microphone opens: the voice is not gated out", () => {
    const { notes } = simulate([0, 1, 2], { react: 0.2, early: true }, { ...OPTS, guide: false });
    expect(notes.length).toBe(3);
    expect(notes[0].time).toBeLessThan(1);
  });
});

describe("step judge timing", () => {
  it("measures holds by frame timestamps, whatever the frame rate", () => {
    for (const hop of [0.005, 0.01, 0.02]) {
      const j = new StepJudge(OPTS);
      j.next(0, 0);
      let doneAt = -1;
      for (let t = 0; t < 3 && doneAt < 0; t += hop) if (j.push(t, 3) === "done") doneAt = t;
      expect(doneAt, `hop ${hop}`).toBeGreaterThan(0.55);
      expect(doneAt, `hop ${hop}`).toBeLessThan(0.75);
    }
  });

  it("a short dropout does not throw away the hold", () => {
    const j = new StepJudge(OPTS);
    j.next(0, 0);
    let doneAt = -1;
    for (let t = 0; t < 3 && doneAt < 0; t += 0.01) {
      const gap = t > 0.3 && t < 0.42;
      if (j.push(t, gap ? null : 0) === "done") doneAt = t;
    }
    // without the gap it takes ~0.72 s; a reset would cost the whole hold again (> 1.2 s)
    expect(doneAt).toBeLessThan(1);
  });

  it("the right note in the wrong octave is reported as such", () => {
    const j = new StepJudge(OPTS);
    j.next(degCents(4, DIATONIC), 0);
    for (let t = 0; t < 0.3; t += 0.01) j.push(t, degCents(4, DIATONIC) - 1200 + 8);
    expect(j.first?.octave).toBe(-1);
    expect(j.first?.err).toBeCloseTo(8, 0);
  });
});
