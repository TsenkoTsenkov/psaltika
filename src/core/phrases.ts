/**
 * Splits an exercise into phrases ("редове") that can be drilled one at a time.
 * A phrase starts on a bar line; a martyria on a bar line always starts a new phrase,
 * and long stretches are cut at bar lines into pieces of about eight beats.
 */
import type { Parsed } from "./notation";

export interface Phrase {
  /** First note and one past the last note. */
  k0: number;
  k1: number;
  /** Beat range. */
  b0: number;
  b1: number;
}

export function phrases(P: Parsed, target = 8): Phrase[] {
  if (!P.notes.length) return [];
  // beat positions of the martyrias that stand between notes
  const hard = new Set<number>();
  let acc = 0;
  let seen = 0;
  for (const it of P.items) {
    if (it.type === "sign") {
      acc += it.rest || 0;
      for (const k of it.notes) acc += P.notes[k].beats;
      seen += it.notes.length;
    } else if (it.type === "mart" && seen > 0 && seen < P.notes.length) hard.add(Math.round(acc * 1000));
  }
  // group measures into hard segments, then cut each segment into even pieces
  const segs: { start: number; len: number }[][] = [];
  for (const m of P.meas) {
    if (!segs.length || hard.has(Math.round(m.start * 1000))) segs.push([]);
    segs[segs.length - 1].push(m);
  }
  const cuts: number[] = [];
  for (const seg of segs) {
    const beats = seg.reduce((a, m) => a + m.len, 0);
    const n = beats <= target * 1.5 ? 1 : Math.round(beats / target);
    cuts.push(seg[0].start);
    let done = 0;
    let piece = 1;
    for (let i = 0; i < seg.length - 1 && piece < n; i++) {
      done += seg[i].len;
      if (done >= (beats * piece) / n - 0.01) {
        cuts.push(seg[i + 1].start);
        piece++;
      }
    }
  }
  const out: Phrase[] = [];
  for (let i = 0; i < cuts.length; i++) {
    const b0 = cuts[i];
    const b1 = i + 1 < cuts.length ? cuts[i + 1] : P.total;
    let k0 = P.notes.findIndex((n) => n.t >= b0 - 1e-6);
    if (k0 < 0) continue;
    let k1 = P.notes.findIndex((n) => n.t >= b1 - 1e-6);
    if (k1 < 0) k1 = P.notes.length;
    if (k1 > k0) out.push({ k0, k1, b0, b1 });
  }
  return out;
}
