import { describe, expect, it } from "vitest";
import { achievements } from "../src/core/achievements";
import { addRun, emptyProgress, longestStreak, score } from "../src/core/game";
import { portrait } from "../src/ui/companions";

describe("achievement collection", () => {
  it("has unique, initially locked rewards with distinct art and attainable goals", () => {
    const all = achievements(emptyProgress());
    expect(all.length).toBe(240);
    for (const property of ["id", "name", "objective"] as const) {
      expect(new Set(all.map(a => a[property])).size).toBe(all.length);
    }
    expect(new Set(all.map(portrait)).size).toBe(all.length);
    expect(all.every(a => !a.earned && a.goal > 0 && !portrait(a).includes("undefined"))).toBe(true);
    expect(all.filter(a => a.id.includes(":")).every(a => a.goal <= 100)).toBe(true);
  });

  it("recognises older records without replay and never removes a previously earned tier", () => {
    const p = emptyProgress();
    p.best["ex:lad1"] = 91;
    p.days = ["2025-12-30", "2025-12-31", "2026-01-01"];
    const previous = achievements(p).filter(a => a.earned);
    expect(previous.filter(a => a.id.startsWith("ex:lad1/"))).toHaveLength(3);
    expect(longestStreak(p.days)).toBe(3);
    for (let i = 0; i < 62; i++) addRun(p, "ex:lad1", score(55), new Date(2026, 2, i * 2 + 1));
    expect(p.days.length).toBe(60);
    const earned = new Set(achievements(p).filter(a => a.earned).map(a => a.id));
    expect(previous.every(a => earned.has(a.id))).toBe(true);
  });

  it("preserves ear combos, counts direct landings, and unlocks all five tiers for a perfect score", () => {
    const p = emptyProgress();
    addRun(p, "ear:note", score(100), new Date(), { combo: 10, answers: 10 });
    addRun(p, "lad:up", score(90), new Date(), { landings: 15 });
    const earned = achievements(p).filter(a => a.earned).map(a => a.id);
    expect(earned.filter(k => k.startsWith("ear:note/"))).toHaveLength(5);
    expect(earned).toEqual(expect.arrayContaining(["combo/10", "answers/10", "direct/10", "perfect/1"]));
    expect(earned).not.toContain("combo/16");
  });
});
