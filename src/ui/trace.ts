import { $, fit } from "./dom";
import { S } from "./state";

/** Sliding, unscored view. Target and voice are sampled at the *same* microphone
 * timestamp. A narrow scale reveals drift on a sustained note; it zooms out
 * automatically for a melody. Null voice leaves a gap instead of inventing pitch. */
interface Sample { t: number; target: number; voice: number | null }
const samples: Sample[] = [];
const span = 4;
let drawn = -Infinity;

export function clearTrace(): void {
  samples.length = 0;
  drawn = -Infinity;
}

export function trace(t: number, target: number, voice: number | null): void {
  if (t <= drawn || t - drawn < 0.025) return;
  drawn = t;
  samples.push({ t, target, voice });
  while (samples[0].t < t - span) samples.shift();
  // In full-screen note-by-note mode a fixed tempo chart would not follow
  // the student. Reuse its space for the sliding comparison instead.
  const roll = document.body.classList.contains("focus") && $("t-ex").classList.contains("stepping") && !matchMedia("(max-height:640px)").matches;
  if (!roll && document.body.classList.contains("focus")) return; // the ladder shows the trail here
  const [g, w, h] = fit($<HTMLCanvasElement>(roll ? "roll" : "trail"));
  if (!w || !h) return;
  let lo = target, hi = target;
  for (const f of samples) {
    lo = Math.min(lo, f.target);
    hi = Math.max(hi, f.target);
  }
  lo -= 100;
  hi += 100;
  const y = (c: number) => 5 + (h - 10) * (hi - Math.min(hi, Math.max(lo, c))) / (hi - lo);
  g.clearRect(0, 0, w, h);
  if (roll) {
    g.fillStyle = "#13223b";
    g.fillRect(0, 0, w, h);
  }
  drawHistory(g, 4, w - 6, y, Math.max(5, 2 * S.ptol * (h - 10) / (hi - lo)));
}

/** The same time-aligned samples at the fixed scale of the full-screen ladder. */
export function drawHistory(
  g: CanvasRenderingContext2D, left: number, right: number, y: (c: number) => number,
  band: number, palette?: Record<string, string>,
): void {
  if (!samples.length) return;
  const { t, target } = samples[samples.length - 1];
  const x = (f: Sample) => left + (right - left) * (1 - (t - f.t) / span);
  g.lineJoin = g.lineCap = "round";
  // Hold each target horizontally up to the exact instant of the change.
  g.beginPath();
  g.moveTo(left, y(samples[0].target));
  let prev = samples[0];
  for (const f of samples) {
    if (f.target !== prev.target) {
      g.lineTo(x(f), y(prev.target));
      g.lineTo(x(f), y(f.target));
    }
    prev = f;
  }
  g.lineTo(right, y(target));
  g.lineWidth = band;
  g.strokeStyle = "#ffda8244";
  g.stroke();
  g.lineWidth = 1.5;
  g.strokeStyle = palette?.gold ?? "#ffd584";
  g.stroke();
  g.lineWidth = 2.5;
  prev = samples[0];
  for (const f of samples) {
    if (f.voice != null) {
      const col = Math.abs(f.target - f.voice) <= S.ptol ? palette?.ok ?? "#6dffd3" : palette?.red ?? "#ffa18e";
      if (prev.voice != null && f.t - prev.t < 0.1) {
        g.strokeStyle = col;
        g.beginPath();
        g.moveTo(x(prev), y(prev.voice));
        g.lineTo(x(f), y(f.voice));
        g.stroke();
      }
      if (f.t === t && !palette) {
        g.fillStyle = col;
        g.beginPath();
        g.arc(x(f), y(f.voice), 4, 0, Math.PI * 2);
        g.fill();
      }
    }
    prev = f;
  }
}
