import { describe, expect, it } from "vitest";
import { BATCH, errorSummary, EventQueue, KEEP, newId, takeSummary } from "../src/core/telemetry";
import type { NoteResult } from "../src/core/scoring";

const note = (deg: number, perr: number | null, extra: Partial<NoteResult> = {}): NoteResult => ({
  k: deg,
  deg,
  perr,
  status: "ok" as NoteResult["status"],
  octave: 0,
  sungDeg: deg,
  drift: null,
  wobble: null,
  on: 0,
  pok: perr != null && Math.abs(perr) <= 17,
  tok: true,
  ...extra,
});

describe("usage events", () => {
  it("ids are what the server accepts", () => {
    const id = newId((n) => crypto.getRandomValues(new Uint8Array(n)));
    expect(id).toMatch(/^[a-z0-9]{16}$/);
    expect(newId((n) => new Uint8Array(n), 12)).toBe("a".repeat(12));
  });

  it("batches in order, numbers events, and gives a failed batch back", () => {
    const q = new EventQueue();
    for (let i = 0; i < BATCH + 5; i++) q.push("tab", { i }, 1000 + i);
    const a = q.take();
    expect(a).toHaveLength(BATCH);
    expect(a[0].n).toBe(0);
    q.requeue(a);
    expect(q.size).toBe(BATCH + 5);
    expect(q.take()[0].d).toEqual({ i: 0 });
  });

  it("keeps a bounded queue and does not repeat one error forever", () => {
    const q = new EventQueue();
    for (let i = 0; i < KEEP + 30; i++) q.push("tab");
    expect(q.size).toBe(KEEP);
    q.clear();
    for (let i = 0; i < 10; i++) q.push("err", { m: "x is undefined" });
    q.push("err", { m: "other" });
    expect(q.size).toBe(4);
  });

  it("a take names the missed notes and the octave slips", () => {
    const s = takeSummary([
      note(0, 3),
      note(2, -40, { sungDeg: 1 }),
      note(4, 5, { octave: -1, sungDeg: -3 }),
      note(6, null, { sungDeg: null }),
      note(7, 2, { drift: -30, wobble: 20 }),
    ]);
    expect(s).toMatchObject({ notes: 5, sung: 4, inTune: 3, octave: 1, drift: -30, wobble: 20 });
    expect(s.miss).toEqual([
      [2, 1, -40, 0],
      [4, -3, 5, -1],
      [6, null, null, 0],
    ]);
  });

  it("errors are short and carry no site address", () => {
    const e = errorSummary("boom".repeat(200), "https://d1.cloudfront.net/assets/index-abc.js:1:200", "Error: boom\n at f (https://d1.cloudfront.net/assets/index-abc.js:1:200)");
    expect(String(e.m).length).toBe(300);
    expect(e.w).toBe("/assets/index-abc.js:1:200");
    expect(e.s).not.toContain("cloudfront");
  });
});
