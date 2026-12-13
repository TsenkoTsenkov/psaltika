import { describe, expect, it } from "vitest";
import { degreeStats, degVerdict, framesCSV, fromJSON, noteDetail, notesCSV, rescore, summaryText, toJSON, type TakeRec } from "../src/core/analysis";
import { EXERCISES } from "../src/core/exercises";
import { parse } from "../src/core/notation";
import { phrases } from "../src/core/phrases";
import { DIATONIC, degCents } from "../src/core/scale";
import { judge, type Frame } from "../src/core/scoring";

const SPB = 0.8;
const hold = EXERCISES.find((e) => e.id === "hold")!;

/** A synthetic take of an exercise: every note on pitch, except what `off` says (cents, by note and position 0..1). */
function take(src: string, off: (k: number, x: number, deg: number) => number | null = () => 0): TakeRec {
  const P = parse(src);
  const frames: Frame[] = [];
  const end = P.total * SPB;
  for (let t = -0.5; t < end + 0.3; t += 0.01) {
    const b = t / SPB;
    let k = -1;
    for (let i = 0; i < P.notes.length; i++) if (P.notes[i].t <= b && b < P.notes[i].t + P.notes[i].beats) k = i;
    if (k < 0) {
      frames.push({ t, c: null, r: 0 });
      continue;
    }
    const n = P.notes[k];
    const o = off(k, (b - n.t) / n.beats, n.deg);
    // a small vibrato, as a voice has
    frames.push({ t, c: o == null ? null : degCents(n.deg, DIATONIC) + o + 3 * Math.sin(2 * Math.PI * 5 * t), r: 0.1 });
  }
  const tk: TakeRec = { id: "x", name: "Проба", mode: "в такт", at: Date.UTC(2026, 11, 13, 10), bpm: 75, spb: SPB, ni: 138.59, steps: [...DIATONIC], ptol: 17, ttol: 120, k0: 0, k1: P.notes.length, notes: P.notes, frames, res: [], pct: 90 };
  rescore(tk);
  return tk;
}

describe("the new exercises", () => {
  it("long tone: every long note is a line of its own", () => {
    const P = parse(hold.s);
    expect(P.errs).toEqual([]);
    expect(P.notes.map((n) => n.beats)).toEqual([4, 6, 6, 6, 6, 6, 6]);
    expect(phrases(P).map((p) => p.k1 - p.k0)).toEqual([1, 1, 1, 1, 1, 1, 1]);
  });

  it("Ву и Зо: holds Ву and Зо, one line per tetrachord pattern", () => {
    const P = parse(EXERCISES.find((e) => e.id === "vuzo")!.s);
    expect(P.errs).toEqual([]);
    const held = P.notes.filter((n) => n.beats >= 2).map((n) => n.deg % 7);
    expect(held.filter((d) => d === 2).length).toBeGreaterThanOrEqual(3);
    expect(held.filter((d) => d === 6).length).toBeGreaterThanOrEqual(3);
    expect(phrases(P).length).toBe(6);
  });
});

describe("long notes that sag", () => {
  // Ву (note 3) falls by 40 cents from start to end
  const tk = take(hold.s, (k, x) => (k === 2 ? -40 * x : 0));

  it("fail the line in the long-tone exercise, and say why", () => {
    const v = judge(tk.res, { ptol: 17, strict: false, hold: 15 });
    expect(v.pass).toBe(false);
    expect(v.bad).toEqual([2]);
    expect(v.say.join(" ")).toMatch(/Ву\).*пада с \d+ цента.*под 15/);
  });

  it("pass elsewhere, where only the middle of the note counts", () => {
    expect(judge(tk.res, { ptol: 17, strict: false }).pass).toBe(true);
  });

  it("show in the note's shape: on pitch at the start, low at the end", () => {
    const d = noteDetail(tk, 2);
    expect(Math.abs(d.start as number)).toBeLessThan(10);
    expect(d.end as number).toBeLessThan(-30);
    expect(d.inTol as number).toBeLessThan(0.6);
    expect(d.settle as number).toBeLessThan(0.1);
    const ok = noteDetail(tk, 1);
    expect(ok.inTol).toBe(1);
  });

  it("show in the statistics per degree", () => {
    // both Ву notes sag here
    const both = take(hold.s, (_k, x, deg) => (deg === 2 ? -40 * x : 0));
    const vu = degreeStats([both]).find((s) => s.deg === 2)!;
    expect(vu.nDrift).toBe(2);
    expect(vu.drift as number).toBeLessThan(-15);
    expect(degVerdict(vu, 17).text).toMatch(/пада/);
    const pa = degreeStats([both]).find((s) => s.deg === 1)!;
    expect(degVerdict(pa, 17)).toEqual({ text: "точно и постоянно", cls: "g" });
  });
});

describe("statistics over many takes", () => {
  it("count another note sung instead, and the spread between takes", () => {
    const src = EXERCISES[0].s;
    const a = take(src, (_k, _x, deg) => (deg === 2 ? 30 : 0));
    const b = take(src, (k) => (k === 2 ? 130 : 0)); // the first Ву sung as Га
    const vu = degreeStats([a, b]).find((s) => s.deg === 2)!;
    expect(vu.n).toBe(4); // Ву twice in the ladder, two takes
    expect(vu.wrong).toBe(1);
    expect(vu.instead).toEqual([{ deg: 3, n: 1 }]);
    expect(vu.median as number).toBeGreaterThan(17); // 30, 30 and 0
    expect(vu.sd as number).toBeGreaterThan(15);
    expect(degVerdict(vu, 17).cls).toBe("r");
  });
});

describe("export", () => {
  const tk = take(hold.s, (k, x) => (k === 2 ? -40 * x : k === 4 ? null : 0));

  it("JSON goes out and comes back scored the same", () => {
    const back = fromJSON(toJSON([tk]));
    expect(back.length).toBe(1);
    expect(back[0].frames.length).toBe(tk.frames.length);
    expect(back[0].res.map((r) => r.status)).toEqual(tk.res.map((r) => r.status));
    expect(back[0].res[2].drift as number).toBeCloseTo(tk.res[2].drift as number, 0);
    expect(back[0].at).toBe(tk.at);
  });

  it("JSON carries the per-degree statistics for other tools", () => {
    const o = JSON.parse(toJSON([tk]));
    expect(o.format).toBe("psaltika-takes");
    expect(o.stats.find((s: { name: string }) => s.name === "Ву").nDrift).toBe(1);
  });

  it("refuses a file that is not an export", () => {
    expect(() => fromJSON('{"a":1}')).toThrow();
    expect(() => fromJSON("nonsense")).toThrow();
  });

  it("CSV: one row per note, one row per frame", () => {
    const notes = notesCSV([tk]).trim().split("\n");
    expect(notes.length).toBe(1 + tk.res.length);
    expect(notes[0].replace("﻿", "")).toMatch(/^take,time,exercise/);
    expect(notes[5]).toMatch(/,missing,/);
    const fr = framesCSV([tk]).trim().split("\n");
    expect(fr.length).toBe(1 + tk.frames.length);
  });

  it("the summary names every note and the problems", () => {
    const s = summaryText([tk]);
    expect(s).toMatch(/^Ву: .*пада/m);
    expect(s).toMatch(/^Ву: .*1× не се чу/m);
    expect(s).not.toMatch(/−0 ц/);
    expect(s).toMatch(/1\. 2026-12-13/);
  });
});
