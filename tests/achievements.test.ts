import { describe, expect, it } from "vitest";
import { achievements } from "../src/core/achievements";
import { addRun, emptyProgress, longestStreak, score } from "../src/core/game";
import { portrait } from "../src/ui/companions";

describe("achievement collection", () => {
  it("conceals each hero and story until the goal is met", () => {
    const all = achievements(emptyProgress());
    expect(all.length).toBe(240);
    for (const property of ["id", "objective"] as const) {
      expect(new Set(all.map(a => a[property])).size).toBe(all.length);
    }
    expect(new Set(all.map(portrait)).size).toBe(1);
    expect(all.every(a => a.name === "Скрито отличие" && !a.hero)).toBe(true);
    expect(portrait(all[0])).toContain("sealed");
    expect(all.every(a => !a.earned && a.goal > 0 && !portrait(a).includes("undefined"))).toBe(true);
    expect(all.filter(a => a.id.includes(":")).every(a => a.goal <= 100)).toBe(true);
  });

  it("reveals 48 companions with five auras each and a different hero at each goal", () => {
    const p = emptyProgress();
    p.total = 10000;
    p.feats = { sessions: 100, missions: 30, perfect: 50, improved: 40, combo: 16, answers: 250, landings: 500, longest: 30 };
    for (const a of achievements(p)) if (a.id.includes(":")) p.best[a.id.split("/")[0]] = 100;
    const all = achievements(p);
    expect(all.every(a => a.earned && a.hero && !portrait(a).includes("undefined"))).toBe(true);
    expect(new Set(all.map(a => a.name)).size).toBe(240);
    const art = all.map(portrait);
    expect(new Set(art).size).toBe(240);
    expect(art.every(html => !html.includes("sealed") && html.includes("painting panel-"))).toBe(true);
    for (let sheet = 0; sheet < 4; sheet++) {
      expect(art.filter(html => html.includes("panel-" + sheet))).toHaveLength(60);
    }
    expect(new Set(all.map(a => a.hero?.name)).size).toBe(48);
    expect(new Set(all.map(a => a.hero?.story)).size).toBe(48);
    expect(new Set(all.map(a => a.hero?.aura)).size).toBe(5);
    for (let i = 0; i < 48; i++) {
      expect(new Set(all.filter(a => a.family === i).map(a => a.hero?.name)).size).toBe(5);
    }
    for (let t = 0; t < 5; t++) {
      expect(new Set(all.filter(a => a.tier === t).map(a => a.hero?.name)).size).toBe(48);
    }
  });

  it("gives different companions for the opening activities and their first-session bonuses", () => {
    for (const id of ["ex:lad1", "lad:up", "ear:note", "ear:pitch"]) {
      const p = emptyProgress();
      const details = id.startsWith("ear:") ? { combo: 16, answers: 16 } : { landings: 15 };
      addRun(p, id, score(100), new Date(), details);
      const earned = achievements(p).filter(a => a.earned);
      expect(new Set(earned.map(a => a.hero?.name)).size).toBe(earned.length);
    }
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
