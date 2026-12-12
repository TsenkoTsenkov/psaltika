import { describe, expect, it } from "vitest";
import { noteQuestions, Staircase } from "../src/core/ear";
import { accuracy, addRun, emptyProgress, level, scoreLesson, scoreSteps, scoreTake, scoreThreshold, starsOf, streak, trend } from "../src/core/game";
import { degCents, SCALES } from "../src/core/scale";
import { lowDrill, lowGoal } from "../src/core/range";

describe("scales", () => {
  it("every preset is a full octave of 72 moria", () => {
    for (const s of SCALES) expect(s.steps.reduce((a, b) => a + b, 0), s.n).toBe(72);
  });
  it("enharmonic: Ву–Га and Ке–Зо are the small steps, Зо is a whole tone under Ни′", () => {
    const e = SCALES.find((s) => s.id === "enh")!.steps;
    expect(degCents(7, e) - degCents(6, e)).toBeCloseTo(200);
    expect(degCents(3, e) - degCents(2, e)).toBeCloseTo(100);
  });
  it("hard chromatic: the wide step of 20 moria is Ву–Га", () => {
    const h = SCALES.find((s) => s.id === "hard")!.steps;
    expect(h[2]).toBe(20);
    expect(h[1] + h[2] + h[3]).toBe(30);
  });
});

describe("points and stars", () => {
  it("stars at 50 / 75 / 90", () => {
    expect([starsOf(49), starsOf(50), starsOf(75), starsOf(90), starsOf(100)]).toEqual([0, 1, 2, 3, 3]);
  });
  it("note by note: direct hits score full, octave and skipped almost nothing", () => {
    const hit = { first: 3, octave: 0, skipped: false };
    expect(scoreSteps([hit, hit, hit], 17).points).toBe(100);
    expect(scoreSteps([hit, { first: 0, octave: 1, skipped: false }], 17).points).toBe(55);
    expect(scoreSteps([hit, { first: null, octave: 0, skipped: true }], 17).stars).toBe(1);
  });
  it("a wobbling, sagging long tone loses points", () => {
    const steady = scoreSteps([{ first: 0, octave: 0, skipped: false, wobble: 8, drift: -5 }], 17);
    const bad = scoreSteps([{ first: 0, octave: 0, skipped: false, wobble: 30, drift: -50 }], 17);
    expect(steady.points).toBe(100);
    expect(bad.points).toBeLessThan(75);
    expect(bad.points).toBeGreaterThanOrEqual(66);
  });
  it("takes, lessons, hearing", () => {
    expect(scoreTake(80, 40).points).toBe(70);
    expect(scoreTake(80, null).points).toBe(80);
    expect(scoreLesson([1, 2, 5, 9], 2, new Set([3])).points).toBe(65);
    expect(scoreThreshold(10).points).toBe(100);
    expect(scoreThreshold(200).points).toBe(0);
  });
});

describe("progress", () => {
  it("records, bonus for beating the record, level", () => {
    const p = emptyProgress();
    const now = new Date(2026, 11, 12);
    const a = addRun(p, "x", { points: 60, stars: 1 }, now);
    expect(a.record && a.prev === null && a.gained === 60).toBe(true);
    const b = addRun(p, "x", { points: 50, stars: 1 }, now);
    expect(b.record).toBe(false);
    expect(b.gained).toBe(50);
    const c = addRun(p, "x", { points: 90, stars: 3 }, now);
    expect(c.record && c.prev === 60 && c.gained === 120).toBe(true);
    expect(p.best.x).toBe(90);
    expect(p.total).toBe(230);
    expect(p.days).toEqual(["2026-12-12"]);
    expect(level(0).n).toBe(1);
    expect(level(300).n).toBe(2);
    expect(level(699).n).toBe(2);
    expect(level(700).n).toBe(3);
  });
  it("streak counts days in a row, today or up to yesterday", () => {
    const days = ["2026-12-11", "2026-12-10", "2026-12-08"];
    expect(streak(days, new Date(2026, 11, 12))).toBe(2);
    expect(streak(["2026-12-12", ...days], new Date(2026, 11, 12))).toBe(3);
    expect(streak(days, new Date(2026, 11, 14))).toBe(0);
    expect(streak(["2026-12-01", "2026-11-30"], new Date(2026, 11, 1))).toBe(2);
  });
});

describe("ear games", () => {
  it("the staircase settles near the listener's limit", () => {
    // a listener who hears anything above 20 cents and guesses below it
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const st = new Staircase();
    for (let i = 0; i < 40; i++) st.answer(st.cents > 20 || rnd() < 0.5);
    expect(st.threshold()).toBeGreaterThan(8);
    expect(st.threshold()).toBeLessThan(40);
  });
  it("note questions start with the pillars and never repeat a note", () => {
    let seed = 11;
    const q = noteQuestions(10, () => ((seed = (seed * 16807) % 2147483647) / 2147483647));
    for (const d of q.slice(0, 4)) expect([0, 3, 4, 7]).toContain(d);
    for (let i = 1; i < q.length; i++) expect(q[i]).not.toBe(q[i - 1]);
  });
});

describe("low-voice drill", () => {
  it("aims one below the record, starting at Ке₋, never below Ни₋", () => {
    expect(lowGoal(null)).toBe(-2);
    expect(lowGoal(-2)).toBe(-3);
    expect(lowGoal(-7)).toBe(-7);
    expect(lowGoal(0)).toBe(-1);
  });
  it("steps down three notes at a time and comes back to Ни", () => {
    expect(lowDrill(-2)).toEqual([2, 1, 0, 1, 0, -1, 0, -1, -2, -1, 0]);
  });
});

describe("accuracy in percent", () => {
  const n = (status: "ok" | "near" | "off" | "wrong" | "octave" | "missing", perr: number | null, wobble: number | null = null, drift: number | null = null) => ({ status, perr, wobble, drift });
  it("dead on is 100, at the tolerance 90, four tolerances 0", () => {
    expect(accuracy([n("ok", 0)], 17).pct).toBe(100);
    expect(accuracy([n("ok", 17)], 17).pct).toBe(90);
    expect(accuracy([n("off", -68)], 17).pct).toBe(0);
    expect(accuracy([n("near", 34)], 17).pct).toBe(60);
  });
  it("tells takes apart that are all inside the tolerance", () => {
    const a = accuracy([n("ok", 3), n("ok", -4)], 17).pct;
    const b = accuracy([n("ok", 14), n("ok", -15)], 17).pct;
    expect(a).toBeGreaterThan(b);
    expect(a).toBeGreaterThan(97);
  });
  it("octave, wrong and missing notes; mean error over the notes in the right octave", () => {
    const r = accuracy([n("ok", 0), n("octave", 3), n("wrong", 190), n("missing", null)], 17);
    expect(r.pct).toBe(30);
    expect(r.cents).toBe(0);
  });
  it("a sagging long note loses credit", () => {
    expect(accuracy([n("ok", 0, 8, -50)], 17).pct).toBeLessThan(85);
    expect(accuracy([n("ok", 0, 8, -10)], 17).pct).toBe(100);
  });
  it("trend compares the last three takes with the three before", () => {
    expect(trend([50, 60, 70])).toBeNull();
    expect(trend([60, 60, 60, 80, 80, 80])).toBe(20);
  });
});
