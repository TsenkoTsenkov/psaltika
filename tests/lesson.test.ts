import { describe, expect, it } from "vitest";
import { Coach } from "../src/core/coach";
import { EXERCISES } from "../src/core/exercises";
import { parse } from "../src/core/notation";
import { phrases } from "../src/core/phrases";
import { PitchEngine } from "../src/core/pitch/engine";
import { adviseNi, measureRange } from "../src/core/range";
import { degCents, DIATONIC, hzOfDeg } from "../src/core/scale";
import { judge, scoreNotes, type Frame } from "../src/core/scoring";
import { synthVoice, type Seg } from "../tools/voice";

const NI = 138.59;
const BPM = 60;
const spb = 60 / BPM;

/** Sing an exercise with the synthetic voice; `err(k)` gives the error in cents for note k. */
function sing(src: string, err: (k: number) => number, lead = 1): { frames: Frame[] } {
  const P = parse(src);
  const segs: Seg[] = [{ hz: 0, dur: lead }];
  let t = 0;
  P.notes.forEach((n, k) => {
    if (n.t > t + 1e-6) segs.push({ hz: 0, dur: (n.t - t) * spb });
    const e = err(k);
    segs.push({ hz: Number.isNaN(e) ? 0 : hzOfDeg(n.deg, NI, DIATONIC) * 2 ** (e / 1200), dur: n.beats * spb, vowel: (["a", "o", "e", "i", "u"] as const)[k % 5] });
    t = n.t + n.beats;
  });
  segs.push({ hz: 0, dur: 0.5 });
  const { x, sr } = synthVoice(segs, { noiseDb: -25, seed: 3, glide: 0.06 });
  const eng = new PitchEngine(sr, { fmin: NI * 0.45, fmax: NI * 4.6 });
  eng.setRange(NI * 0.7, NI * 2.4);
  const frames: Frame[] = [];
  eng.onSettled = (f) => frames.push({ t: f.t - lead, c: f.hz > 0 ? 1200 * Math.log2(f.hz / NI) : null, r: f.rms });
  eng.push(x);
  eng.flush();
  return { frames };
}

const cfg = { spb, steps: DIATONIC, ptol: 17, ttol: 120 };

describe("scoring a sung take (audio → pitch → verdict)", () => {
  const src = EXERCISES[0].s; // the ladder Ни…Ни′…Ни
  const P = parse(src);

  it("a clean take passes, every note within 3 cents and on time", () => {
    const res = scoreNotes(sing(src, () => 0).frames, P.notes, cfg);
    for (const r of res) {
      expect(r.status).toBe("ok");
      expect(Math.abs(r.perr as number)).toBeLessThan(3);
      expect(Math.abs(r.on as number)).toBeLessThan(0.06);
    }
    expect(judge(res, { ptol: 17, strict: true }).pass).toBe(true);
  });

  it("finds the one sharp note and measures it", () => {
    const res = scoreNotes(sing(src, (k) => (k === 2 ? 45 : 0)).frames, P.notes, cfg);
    expect(res[2].status).toBe("off");
    expect(res[2].perr as number).toBeGreaterThan(40);
    expect(res[2].perr as number).toBeLessThan(50);
    const v = judge(res, { ptol: 17, strict: true });
    expect(v.pass).toBe(false);
    expect(v.bad).toEqual([2]);
    expect(v.say[0]).toContain("Ву");
    expect(v.say[0]).toContain("по-високо");
  });

  it("says which note was sung instead of the written one", () => {
    // note 4 (Ди) sung as Га
    const wrong = degCents(3, DIATONIC) - degCents(4, DIATONIC);
    const res = scoreNotes(sing(src, (k) => (k === 4 ? wrong : 0)).frames, P.notes, cfg);
    expect(res[4].status).toBe("wrong");
    expect(res[4].sungDeg).toBe(3);
    expect(judge(res, { ptol: 17, strict: false }).say[0]).toMatch(/изпя Га, една стъпка по-ниско/);
  });

  it("recognises the right notes in the wrong octave", () => {
    const res = scoreNotes(sing(src, (k) => (k >= 8 ? -1200 : 0)).frames, P.notes, cfg);
    for (const r of res.slice(8)) {
      expect(r.status).toBe("octave");
      expect(r.octave).toBe(-1);
      expect(Math.abs(r.perr as number)).toBeLessThan(5);
    }
    const second = judge(res.slice(8), { ptol: 17, strict: false });
    expect(second.pass).toBe(false);
    expect(second.say[0]).toContain("октава по-ниско");
    expect(judge(res.slice(0, 8), { ptol: 17, strict: true }).pass).toBe(true);
  });

  it("notices that the whole phrase has slid away from Ни", () => {
    const res = scoreNotes(sing(src, () => -40).frames, P.notes, cfg);
    const v = judge(res, { ptol: 17, strict: false });
    expect(v.pass).toBe(false);
    expect(v.shift as number).toBeLessThan(-35);
    expect(v.say[0]).toContain("изгубил си основата");
  });

  it("reports a missing note, and 'near' passes only when not strict", () => {
    const res = scoreNotes(sing(src, (k) => (k === 5 ? NaN : k === 1 ? 26 : 0)).frames, P.notes, cfg);
    expect(res[5].status).toBe("missing");
    expect(res[1].status).toBe("near");
    expect(judge(res, { ptol: 17, strict: false }).bad).toEqual([5]);
    expect(judge(res, { ptol: 17, strict: true }).bad).toEqual([1, 5]);
  });
});

describe("the lesson", () => {
  it("repeats a phrase until it is clean twice, slows down after three misses, then drills the final run", () => {
    const c = new Coach(2);
    expect(c.task()).toMatchObject({ kind: "phrase", phrase: 0, tempo: 1 });
    expect(c.report(false).action).toBe("repeat");
    expect(c.report(false).action).toBe("repeat");
    expect(c.report(false).action).toBe("slower");
    expect(c.task()).toMatchObject({ phrase: 0, tempo: 0.8, guide: true });
    expect(c.report(true).action).toBe("faster");
    expect(c.task()).toMatchObject({ phrase: 0, tempo: 1, guide: false });
    expect(c.report(true).action).toBe("repeat");
    expect(c.report(true).action).toBe("next");
    expect(c.task().phrase).toBe(1);
    c.report(true);
    expect(c.report(true).action).toBe("final");
    expect(c.task().kind).toBe("final");
    expect(c.report(false, [1]).action).toBe("drill");
    expect(c.task()).toMatchObject({ kind: "phrase", phrase: 1 });
    c.report(true);
    expect(c.report(true).action).toBe("final");
    expect(c.report(true).action).toBe("done");
    expect(c.finished).toBe(true);
    expect(c.attempts).toEqual([6, 4]);
  });

  it("gives up on a phrase after seven misses and remembers it as a weak spot", () => {
    const c = new Coach(3);
    let a = "";
    for (let i = 0; i < 7; i++) a = c.report(false).action;
    expect(a).toBe("skip");
    expect([...c.weak]).toEqual([0]);
    expect(c.task().phrase).toBe(1);
  });

  it("splits the ladder into the way up and the way down", () => {
    expect(phrases(parse(EXERCISES[0].s)).length).toBe(2);
  });
});

describe("voice range → Ни", () => {
  const glide = (lo: number, hi: number) => {
    const fr: { hz: number; conf: number }[] = [];
    for (let i = 0; i <= 600; i++) fr.push({ hz: lo * (hi / lo) ** (i / 600), conf: 0.95 });
    return fr;
  };

  it("a baritone range puts Ни around C3 and fits everything", () => {
    const r = measureRange(glide(98, 330))!; // G2–E4
    expect(r.span).toBeGreaterThan(19);
    const a = adviseNi(r);
    expect(a.fitsAll).toBe(true);
    expect(a.niHz).toBeGreaterThan(120);
    expect(a.niHz).toBeLessThan(140);
    expect(["бас", "баритон"]).toContain(a.voice);
  });

  it("a soprano gets Ни an octave higher", () => {
    const a = adviseNi(measureRange(glide(220, 880))!);
    expect(a.niHz).toBeGreaterThan(255);
    expect(a.niHz).toBeLessThan(320);
  });

  it("a narrow range is said plainly", () => {
    const a = adviseNi(measureRange(glide(110, 175))!); // 8 semitones
    expect(a.fitsOctave).toBe(false);
    expect(a.notes.join(" ")).toContain("под една октава");
  });

  it("ignores cracks and too little singing", () => {
    expect(measureRange(glide(110, 220).slice(0, 30))).toBeNull();
  });
});
