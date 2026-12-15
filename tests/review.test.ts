import { describe, expect, it } from "vitest";
import { stableNi } from "../src/core/range";
import { noteQuestions } from "../src/core/ear";
import { addRun, DAY_BONUS, emptyProgress, score } from "../src/core/game";
import { dueNotes, recall, reask, reviewDrill, reviewTake, stepClean, type Reviews } from "../src/core/review";

const day = (n: number) => new Date(2026, 11, 30 + n, 18);

describe("personal practice", () => {
  it("uses local days, crossing the year boundary without inflating a day's repetitions", () => {
    const reviews: Reviews = {};
    for (let i = 0; i < 10; i++) recall(reviews, "voice", 2, true, day(0));
    expect(dueNotes(reviews, "voice", day(0))).toEqual([]);
    expect(dueNotes(reviews, "voice", day(1))).toEqual([2]);
    recall(reviews, "voice", 2, true, day(1));
    expect(dueNotes(reviews, "voice", day(3))).toEqual([]);
    expect(dueNotes(reviews, "voice", day(4))).toEqual([2]);
    recall(reviews, "voice", 2, false, day(4));
    expect(reviews.voice?.[2].stage).toBe(0);
  });

  it("prioritises a slip over older reviews and keeps hearing, singing and octaves distinct", () => {
    const reviews: Reviews = {};
    recall(reviews, "ear", 2, false, day(0));
    recall(reviews, "voice", 6, true, day(0));
    reviewTake(reviews, [
      { deg: 7, ok: false }, { deg: 7, ok: true }, { deg: 0, ok: true }, { deg: -1, ok: false },
    ], day(1));
    expect(dueNotes(reviews, "voice", day(1))).toEqual([7, 6]);
    expect(dueNotes(reviews, "ear", day(1))).toEqual([2]);
    expect(stepClean({ first: 3, octave: 0, skipped: false, drift: -21 }, 17)).toBe(false);
    expect(stepClean({ first: -5, octave: -1, skipped: false }, 17)).toBe(false);
  });

  it("approaches every note without leaving the octave or repeating adjacent degrees", () => {
    for (let d = 0; d < 8; d++) {
      const drill = reviewDrill([d, (d + 1) % 8]);
      expect(drill.filter(n => n === d).length).toBeGreaterThanOrEqual(3);
      expect(drill.every((n, i) => n >= 0 && n <= 7 && n !== drill[i - 1])).toBe(true);
    }
  });

  it("mixes due notes into the ear game, including a delayed retry after a mistake", () => {
    const queue = noteQuestions(10, () => 0, [6, 7]);
    expect(queue[0]).toBe(7);
    expect(queue[4]).toBe(6);
    reask(queue, 4, 6);
    expect(queue[7]).toBe(6);
    expect(queue.every((d, i) => d !== queue[i - 1])).toBe(true);
    reask(queue, 9, 2);
    expect(queue.length).toBe(10);
  });
});

describe("daily mission", () => {
  it("rewards one star in each category once, then starts fresh on the next local day", () => {
    const p = emptyProgress();
    addRun(p, "ex:hold", score(49), day(0));
    expect(p.daily?.done).toEqual([]);
    addRun(p, "ear:note", score(50), day(0));
    addRun(p, "ear:pitch", score(50), day(0));
    addRun(p, "lad:up", score(50), day(0));
    expect(p.daily?.done).toEqual(["ear", "lad"]);
    const final = addRun(p, "ex:lad1", score(60), day(0));
    expect(final.bonus).toBe(DAY_BONUS);
    expect(final.levelUp).toBe(true);
    expect(p.total).toBe(259 + DAY_BONUS);
    expect(addRun(p, "lad:up", score(70), day(0)).bonus).toBe(0);
    expect(addRun(p, "ex:lad1", score(75), day(1)).bonus).toBe(0);
    expect(p.daily?.done).toEqual(["ex"]);
  });
});

describe("voice calibration", () => {
  const note = Array.from({ length: 180 }, (_, i) => ({ t: i / 100, hz: 140 + Math.sin(i / 3), conf: 0.96 }));
  it("uses the centre of a held note even with dropouts and octave glitches", () => {
    expect(stableNi(note.map((f, i) => i % 30 ? f : { ...f, hz: i === 60 ? 280 : 0 }))).toBeCloseTo(140, 0);
  });
  it("does not calibrate on disconnected fragments, shifting, unreliable or out-of-range pitches", () => {
    expect(stableNi(note.filter(f => f.t < 0.7 || f.t > 1))).toBeNull();
    expect(stableNi(note.map((f, i) => ({ ...f, hz: 100 + i })))).toBeNull();
    expect(stableNi(note.map(f => ({ ...f, conf: 0.4 })))).toBeNull();
    expect(stableNi(note.map(f => ({ ...f, hz: 600 })))).toBeNull();
  });
});
