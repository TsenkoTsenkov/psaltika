import { describe, expect, it } from "vitest";
import { PitchEngine, trackBuffer, type PitchFrame } from "../src/core/pitch/engine";
import { CASES, evaluate, ladder, track } from "../tools/bench-pitch";
import { synthVoice } from "../tools/voice";

describe("pitch tracker accuracy (synthetic voice, exact ground truth)", () => {
  for (const c of CASES) {
    it(c.name, () => {
      const { x, f0, sr } = synthVoice(ladder(c.ni), { ...c.opts, seed: 11 });
      const st = evaluate(track(x, sr, c.ni, c.range), f0, sr);
      expect(st.frames).toBeGreaterThan(400);
      expect(st.miss).toBeLessThan(1);
      expect(st.gross).toBeLessThan(0.5);
      expect(st.octave).toBeLessThan(0.5);
      expect(st.med).toBeLessThan(1.5);
      expect(st.p95).toBeLessThan(6);
      expect(st.falseAlarm).toBeLessThan(1);
    });
  }
});

describe("pitch tracker behaviour", () => {
  it("reports silence, noise and mains hum as unvoiced", () => {
    const sr = 48000;
    const { x } = synthVoice([{ hz: 0, dur: 3 }], { sr, noiseDb: -30, hum: 0.003 });
    // noiseDb is relative to a voice that is not there: add plain room noise
    for (let i = 0; i < x.length; i++) x[i] += 0.004 * (Math.random() * 2 - 1);
    const fr = trackBuffer(x, sr, { fmin: 60, fmax: 640 });
    expect(fr.filter((f) => f.hz > 0).length / fr.length).toBeLessThan(0.01);
  });

  it.each([16000, 44100, 48000])("hears a soft note already in progress at %i Hz", (sr) => {
    const { x } = synthVoice([{ hz: 138.59, dur: 1.5 }], { sr, level: 0.006, noiseDb: -25 });
    const frames = trackBuffer(x.slice(Math.round(sr / 4)), sr).filter(f => f.t > 0.08 && f.t < 1.1);
    expect(frames.filter(f => Math.abs(f.hz - 138.59) < 1).length).toBeGreaterThan(0.98 * frames.length);
  });

  it.each([50, 60])("removes %i Hz mains without losing a voice on the second harmonic", (hz) => {
    const sr = 48000;
    const { x, f0 } = synthVoice([
      { hz: 0, dur: 0.6 }, { hz: 2 * hz, dur: 1 }, { hz: 138.59, dur: 1 }, { hz: 0, dur: 0.4 }
    ], { sr, level: 0.05 });
    for (let i = 0; i < x.length; i++) {
      const t = (2 * Math.PI * hz * i) / sr;
      x[i] += 0.02 * Math.sin(t) + 0.01 * Math.sin(2 * t + 1);
    }
    const stats = evaluate(trackBuffer(x, sr, { fmin: 45 }), f0, sr);
    expect(stats.falseAlarm).toBe(0);
    expect(stats.miss).toBeLessThan(1);
    expect(stats.gross).toBe(0);
    expect(stats.p95).toBeLessThan(3);
  });

  it("the live estimate reaches a new note within 70 ms and timestamps are true", () => {
    const sr = 48000;
    const { x } = synthVoice([{ hz: 0, dur: 0.5 }, { hz: 150, dur: 0.6 }, { hz: 0, dur: 0.3 }], { sr, noiseDb: -35 });
    const eng = new PitchEngine(sr, { fmin: 60, fmax: 640 });
    let firstLiveAt = -1;
    const settled: PitchFrame[] = [];
    let pushed = 0;
    eng.onLive = (f) => {
      if (f.hz > 0 && firstLiveAt < 0) firstLiveAt = pushed / sr;
    };
    eng.onSettled = (f) => settled.push(f);
    for (let i = 0; i < x.length; i += 128) {
      pushed = Math.min(x.length, i + 128);
      eng.push(x.subarray(i, pushed));
    }
    eng.flush();
    expect(firstLiveAt - 0.5).toBeLessThan(0.07);
    const voiced = settled.filter((f) => f.hz > 0);
    // onset and release as stamped by the tracker, against the true 0.500 s and 1.100 s
    expect(Math.abs(voiced[0].t - 0.5)).toBeLessThan(0.03);
    expect(Math.abs(voiced[voiced.length - 1].t - 1.1)).toBeLessThan(0.04);
  });

  it("follows a real octave leap in both directions", () => {
    const sr = 48000;
    const { x } = synthVoice([{ hz: 0, dur: 0.3 }, { hz: 140, dur: 0.5 }, { hz: 280, dur: 0.5 }, { hz: 140, dur: 0.5 }, { hz: 0, dur: 0.2 }], { sr, noiseDb: -30, glide: 0.04 });
    const fr = trackBuffer(x, sr, { fmin: 60, fmax: 640 });
    const at = (t: number) => fr.reduce((b, f) => (Math.abs(f.t - t) < Math.abs(b.t - t) ? f : b)).hz;
    expect(Math.abs(1200 * Math.log2(at(0.6) / 140))).toBeLessThan(10);
    expect(Math.abs(1200 * Math.log2(at(1.05) / 280))).toBeLessThan(10);
    expect(Math.abs(1200 * Math.log2(at(1.6) / 140))).toBeLessThan(10);
  });

  it("the known range of the singer settles an ambiguous octave", () => {
    const sr = 48000;
    // weak odd harmonics with a loud second harmonic: by itself this reads an octave high
    const segs = [{ hz: 0, dur: 0.3 }, { hz: 185, dur: 1, vowel: "i" as const }, { hz: 0, dur: 0.2 }];
    const { x } = synthVoice(segs, { sr, noiseDb: -30, oddDb: 8, f1Track: 2 });
    const run = (range: boolean) => {
      const eng = new PitchEngine(sr, { fmin: 60, fmax: 640 });
      if (range) eng.setRange(98, 300);
      const out: PitchFrame[] = [];
      eng.onSettled = (f) => out.push(f);
      eng.push(x);
      eng.flush();
      const v = out.filter((f) => f.hz > 0 && f.t > 0.4 && f.t < 1.2);
      return v.filter((f) => Math.abs(1200 * Math.log2(f.hz / 185)) < 50).length / v.length;
    };
    expect(run(true)).toBeGreaterThan(0.95);
  });
});
