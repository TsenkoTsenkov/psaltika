import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EXERCISES } from "../src/core/exercises";
import { parse } from "../src/core/notation";
import { phrases } from "../src/core/phrases";
import { degCents, degName, DIATONIC, nameDeg, nearestDeg, western } from "../src/core/scale";

// the parser of the original single-file app, evaluated as it was
const html = readFileSync(new URL("../docs/legacy-psaltika.html", import.meta.url), "utf8");
const core = html.slice(html.indexOf("/*CORE-START*/"), html.indexOf("/*CORE-END*/"));
const legacy = new Function(core + "\nreturn {parse, degCents, degName};")() as {
  parse: (s: string) => { notes: { deg: number; beats: number; t: number }[]; errs: string[]; total: number; measures: number[] };
};

describe("notation", () => {
  it("parses every built-in exercise exactly as the original app did", () => {
    for (const ex of EXERCISES) {
      const a = parse(ex.s);
      const b = legacy.parse(ex.s);
      expect(a.errs, ex.id).toEqual(b.errs);
      expect(a.notes.map((n) => [n.deg, n.beats, n.t]), ex.id).toEqual(b.notes.map((n) => [n.deg, n.beats, n.t]));
      expect(a.total, ex.id).toBe(b.total);
      expect(a.measures, ex.id).toEqual(b.measures);
    }
  });

  it("has no martyria mismatches in the built-in exercises", () => {
    for (const ex of EXERCISES) expect(parse(ex.s).errs, ex.id).toEqual([]);
  });

  it("names and places the degrees", () => {
    expect(degName(0)).toBe("Ни");
    expect(degName(7)).toBe("Ни′");
    expect(degName(-2)).toBe("Ке₋");
    expect(nameDeg("Ни′")).toBe(7);
    expect(nameDeg("Ке₋")).toBe(-2);
    expect(degCents(7, DIATONIC)).toBe(1200);
    expect(degCents(2, DIATONIC)).toBeCloseTo(366.67, 1);
    expect(degCents(-1, DIATONIC)).toBeCloseTo(-133.33, 1);
    expect(nearestDeg(1190, DIATONIC)).toMatchObject({ deg: 7 });
    expect(nearestDeg(-140, DIATONIC).deg).toBe(-1);
    expect(western(138.59).letter).toBe("C♯3");
    expect(western(138.59).bg).toBe("до♯ на малка октава");
  });
});

describe("phrases", () => {
  it("cover every note once, start on bar lines and break at the martyrias", () => {
    for (const ex of EXERCISES) {
      const P = parse(ex.s);
      const ph = phrases(P);
      expect(ph.length, ex.id).toBeGreaterThan(0);
      expect(ph[0].k0, ex.id).toBe(0);
      expect(ph[ph.length - 1].k1, ex.id).toBe(P.notes.length);
      for (let i = 1; i < ph.length; i++) expect(ph[i].k0, ex.id).toBe(ph[i - 1].k1);
      for (const p of ph) {
        expect(P.down.some((d) => Math.abs(d - p.b0) < 1e-6), ex.id + " starts on a downbeat").toBe(true);
        expect(p.b1 - p.b0, ex.id).toBeLessThanOrEqual(16);
      }
    }
    // the ladder: up to Ни′, then down
    const lad = phrases(parse(EXERCISES[0].s));
    expect(lad.map((p) => [p.k0, p.k1])).toEqual([[0, 8], [8, 16]]);
  });
});
