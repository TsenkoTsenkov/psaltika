import { describe, expect, it } from "vitest";
import { Coach, COACH_DEFAULT } from "../src/core/coach";

describe("a lesson survives a page reload", () => {
  it("goes on exactly where it was after snapshot → JSON → restore", () => {
    const a = new Coach(4, COACH_DEFAULT);
    a.report(true);
    a.report(true); // phrase 0 done
    a.report(false);
    a.report(false);
    a.report(false); // phrase 1: slower now
    a.skip(); // phrase 1 weak, on to 2
    a.report(true);
    const b = Coach.restore(JSON.parse(JSON.stringify(a.snapshot())), 4, COACH_DEFAULT);
    expect(b).not.toBeNull();
    expect(b!.task()).toEqual(a.task());
    expect([...b!.weak]).toEqual([...a.weak]);
    expect(b!.attempts).toEqual(a.attempts);
    // both carry on identically
    for (const pass of [false, true, true, true, true, false, true]) expect(b!.report(pass)).toEqual(a.report(pass));
    expect(b!.task()).toEqual(a.task());
    expect(b!.finished).toBe(a.finished);
  });

  it("keeps the final run-through", () => {
    const a = new Coach(2, { ...COACH_DEFAULT, passes: 1 });
    a.report(true);
    a.report(true);
    expect(a.task().kind).toBe("final");
    const b = Coach.restore(a.snapshot(), 2, { ...COACH_DEFAULT, passes: 1 })!;
    expect(b.task().kind).toBe("final");
  });

  it("refuses a snapshot that does not fit the exercise", () => {
    const s = new Coach(3).snapshot();
    expect(Coach.restore(s, 4)).toBeNull();
    expect(Coach.restore({ ...s, queue: [7] }, 3)).toBeNull();
    expect(Coach.restore({ ...s, queue: [] }, 3)).toBeNull();
    expect(Coach.restore(null, 3)).toBeNull();
  });
});

import { KEEP_MS, validStepSave } from "../src/core/progress";

describe("a note-by-note run survives a page reload", () => {
  const now = 1_800_000_000_000;
  const degs = [0, 1, 2, 3, 2, 1, 0];
  const done = [
    { i: 0, deg: 0, first: 3 },
    { i: 1, deg: 1, first: -8 },
  ];
  const ok = { degs, done, at: now - 1000 };

  it("accepts progress that went through JSON", () => {
    expect(validStepSave(JSON.parse(JSON.stringify(ok)), undefined, now)).toBe(true);
    expect(validStepSave(ok, degs, now)).toBe(true);
    expect(validStepSave({ ...ok, done: [] }, degs, now)).toBe(true);
  });

  it("refuses progress that is old, finished, broken or for other notes", () => {
    expect(validStepSave(null, undefined, now)).toBe(false);
    expect(validStepSave({ ...ok, at: now - KEEP_MS - 1 }, undefined, now)).toBe(false);
    expect(validStepSave({ ...ok, done: degs.map((deg, i) => ({ i, deg })) }, undefined, now)).toBe(false);
    expect(validStepSave({ ...ok, done: [{ i: 1, deg: 1 }] }, undefined, now)).toBe(false);
    expect(validStepSave({ ...ok, done: [{ i: 0, deg: 5 }] }, undefined, now)).toBe(false);
    expect(validStepSave(ok, [0, 1, 2], now)).toBe(false);
    expect(validStepSave({ ...ok, degs: [] }, undefined, now)).toBe(false);
    expect(validStepSave({ ...ok, degs: [0, "x"] }, undefined, now)).toBe(false);
  });
});
