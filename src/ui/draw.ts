/** Canvas drawings: the conducting hand and the ladder of the scale. */
import { degCents, degName, nearestDeg, type Steps } from "../core/scale";
import { COL, fit, FONT } from "./dom";

type Pt = [number, number];

/** Hand position targets for a measure of L beats. */
export function beatPts(L: number): Pt[] {
  const D: Pt = [0.5, 0.86];
  const U: Pt = [0.5, 0.14];
  const Lf: Pt = [0.14, 0.56];
  const R: Pt = [0.86, 0.56];
  L = Math.max(1, Math.round(L));
  if (L === 1) return [D];
  if (L === 2) return [D, U];
  if (L === 3) return [D, R, U];
  if (L === 4) return [D, Lf, R, U];
  const p: Pt[] = [D];
  for (let i = 1; i < L - 1; i++) p.push(i % 2 ? Lf : R);
  p.push(U);
  return p;
}

export function handPos(L: number, b: number): Pt {
  const p = beatPts(L);
  const n = p.length;
  b = ((b % n) + n) % n;
  const k = Math.floor(b);
  const u = b - k;
  const a = p[k];
  const c = p[(k + 1) % n];
  const e = Math.pow(u, 2.4);
  return [a[0] + (c[0] - a[0]) * e, a[1] + (c[1] - a[1]) * e];
}

export function drawHand(cv: HTMLCanvasElement, L: number, b: number | null, show: boolean, label?: string): void {
  const [g, w, h] = fit(cv);
  g.clearRect(0, 0, w, h);
  const p = beatPts(L);
  const X = (x: number) => 12 + x * (w - 24);
  const Y = (y: number) => 12 + y * (h - 24);
  g.lineWidth = 2;
  g.strokeStyle = COL.line;
  g.setLineDash([4, 5]);
  g.beginPath();
  p.forEach((q, i) => (i ? g.lineTo(X(q[0]), Y(q[1])) : g.moveTo(X(q[0]), Y(q[1]))));
  if (p.length > 1) g.lineTo(X(p[0][0]), Y(p[0][1]));
  g.stroke();
  g.setLineDash([]);
  const k = b == null ? -1 : Math.floor(((b % p.length) + p.length) % p.length);
  const u = b == null ? 1 : b - Math.floor(b);
  g.font = "800 15px " + FONT;
  g.textAlign = "center";
  g.textBaseline = "middle";
  p.forEach((q, i) => {
    const on = i === k;
    const pulse = on ? Math.max(0, 1 - u * 2.5) : 0;
    g.beginPath();
    g.arc(X(q[0]), Y(q[1]), 13 + pulse * 6, 0, 7);
    g.fillStyle = on ? (i === 0 ? COL.gold : COL.red) : COL.bg;
    g.globalAlpha = on ? 0.35 + 0.65 * (1 - Math.min(1, u * 1.5)) : 1;
    g.fill();
    g.globalAlpha = 1;
    g.strokeStyle = i === 0 ? COL.gold : COL.mut;
    g.lineWidth = i === 0 ? 2.5 : 1.5;
    g.stroke();
    g.fillStyle = COL.ink;
    g.fillText(String(i + 1), X(q[0]), Y(q[1]) + 1);
  });
  if (b != null && show) {
    const [x, y] = handPos(L, b);
    for (let i = 5; i >= 1; i--) {
      const [tx, ty] = handPos(L, b - i * 0.035);
      g.beginPath();
      g.arc(X(tx), Y(ty), 7 - i, 0, 7);
      g.fillStyle = COL.red;
      g.globalAlpha = 0.1;
      g.fill();
    }
    g.globalAlpha = 1;
    g.beginPath();
    g.arc(X(x), Y(y), 9, 0, 7);
    g.fillStyle = COL.red;
    g.fill();
    g.strokeStyle = COL.bg;
    g.lineWidth = 2;
    g.stroke();
  }
  if (label) {
    g.fillStyle = COL.mut;
    g.font = "600 12px " + FONT;
    g.fillText(label, w / 2, h / 2);
  }
}

/**
 * Which of a column of labels to draw so that none overlap: labels with a higher `pri`
 * are placed first, the rest only where they keep `gap` pixels from every placed one.
 */
export function placeLabels(items: readonly { y: number; pri: number }[], gap: number): boolean[] {
  const order = items.map((_, i) => i).sort((a, b) => items[b].pri - items[a].pri || a - b);
  const placed: number[] = [];
  const show = items.map(() => false);
  for (const i of order) {
    const y = items[i].y;
    if (placed.some((p) => Math.abs(p - y) < gap)) continue;
    placed.push(y);
    show[i] = true;
  }
  return show;
}

export interface LadderView {
  /** Lowest and highest degree shown. */
  lo: number;
  hi: number;
  steps: Steps;
  /** Tolerance in cents (height of the target band). */
  tol: number;
  target?: number | null;
  /** The voice, cents above Ни. */
  voice?: number | null;
}

/**
 * The scale as a ladder: one rung per note, spaced as the intervals really are.
 * The base octave (Ни…Ни′) is tinted; the dot is the voice. A dot outside the tint
 * means the singer is in another octave.
 */
export function drawLadder(cv: HTMLCanvasElement, v: LadderView): void {
  const [g, W, H] = fit(cv);
  g.clearRect(0, 0, W, H);
  if (W < 20 || H < 40) return;
  const narrow = W < 120;
  const cLo = degCents(v.lo, v.steps) - 70;
  const cHi = degCents(v.hi, v.steps) + 70;
  const Y = (c: number) => H - 8 - ((c - cLo) / (cHi - cLo)) * (H - 16);
  const xl = narrow ? 30 : 46;
  const xr = W - 6;
  // base octave
  g.fillStyle = COL.gold;
  g.globalAlpha = 0.12;
  const y0 = Math.min(H, Y(0));
  const y1 = Math.max(0, Y(1200));
  g.fillRect(xl - 4, y1, xr - xl + 8, y0 - y1);
  g.globalAlpha = 1;
  if (v.target != null) {
    const yt = Y(degCents(v.target, v.steps));
    const hb = Math.max(4, (v.tol / (cHi - cLo)) * (H - 16));
    g.fillStyle = COL.ok;
    g.globalAlpha = 0.32;
    g.beginPath();
    g.roundRect(xl - 2, yt - hb, xr - xl + 4, hb * 2, 4);
    g.fill();
    g.globalAlpha = 1;
  }
  g.textBaseline = "middle";
  g.textAlign = "left";
  const fs = narrow ? 11 : 13;
  const rungs: { d: number; y: number; pri: number }[] = [];
  for (let d = v.lo; d <= v.hi; d++) {
    const y = Y(degCents(d, v.steps));
    const base = ((d % 7) + 7) % 7 === 0;
    const isT = v.target === d;
    g.strokeStyle = base ? COL.gold : COL.line;
    g.lineWidth = base ? 2 : 1;
    g.beginPath();
    g.moveTo(xl, y);
    g.lineTo(xr, y);
    g.stroke();
    rungs.push({ d, y, pri: isT ? 2 : base ? 1 : 0 });
  }
  const show = placeLabels(rungs, fs + 1);
  rungs.forEach((r, i) => {
    if (!show[i]) return;
    g.fillStyle = r.pri === 2 ? COL.ink : COL.mut;
    g.font = (r.pri ? "800 " : "600 ") + fs + "px " + FONT;
    g.fillText(degName(r.d), 3, r.y);
  });
  if (v.voice != null) {
    const out = v.voice > cHi ? 1 : v.voice < cLo ? -1 : 0;
    const y = out > 0 ? 12 : out < 0 ? H - 12 : Y(v.voice);
    const x = (xl + xr) / 2;
    // against the note asked for, or (free singing) against the nearest rung
    const e = Math.abs(v.target != null ? v.voice - degCents(v.target, v.steps) : nearestDeg(v.voice, v.steps).err);
    const colr = e <= v.tol ? COL.ok : e <= 2 * v.tol ? COL.warn : COL.red;
    if (out) {
      g.fillStyle = COL.red;
      g.font = "800 16px " + FONT;
      g.textAlign = "center";
      g.fillText(out > 0 ? "▲" : "▼", x, y);
    } else {
      g.strokeStyle = colr;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(xl, y);
      g.lineTo(xr, y);
      g.stroke();
      g.beginPath();
      g.arc(x, y, narrow ? 6 : 8, 0, 7);
      g.fillStyle = colr;
      g.fill();
      g.strokeStyle = COL.bg;
      g.lineWidth = 2;
      g.stroke();
    }
  }
}
