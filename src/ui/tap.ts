/** The tap trainer: keep the beat with the metronome, then without it. */
import { click, ctx, heard, hush } from "../audio/synth";
import { $, COL, colours, esc, fit, FONT, mean, sdev, signed } from "./dom";
import { drawHand } from "./draw";

interface Tap {
  L: number;
  spb: number;
  start: number;
  N: number;
  aud: number;
  taps: number[];
  raf: number;
}
let tap: Tap | null = null;
export const tapBusy = (): boolean => !!tap;
const meter = (): number => +$<HTMLSelectElement>("tmeter").value;

export function showTap(): void {
  if (!tap) drawHand($<HTMLCanvasElement>("hand2"), meter(), null, false);
}

function start(): void {
  colours();
  const a = ctx(true);
  const L = meter();
  const bpm = Math.max(30, Math.min(160, +$<HTMLInputElement>("tbpm").value || 60));
  const aud = Math.max(1, +$<HTMLInputElement>("taud").value || 4);
  const sil = Math.max(0, +$<HTMLInputElement>("tsil").value || 0);
  const spb = 60 / bpm;
  const startAt = a.currentTime + 0.4;
  for (let b = 0; b < aud * L; b++) click(startAt + b * spb, b % L === 0 ? 2 : 1);
  const t: Tap = { L, spb, start: startAt, N: (aud + sil) * L, aud: aud * L, taps: [], raf: 0 };
  tap = t;
  $("tapgo").textContent = "■ Спри";
  $("tapgo").classList.remove("pri");
  $("tapres").classList.add("hide");
  const loop = (ts: number): void => {
    if (tap !== t) return;
    const b = (heard(ts) - t.start) / t.spb;
    const silent = b >= t.aud;
    if (b >= t.N + 0.6) {
      stopTap(false);
      return;
    }
    const bar = `такт ${Math.floor(b / L) + 1} от ${t.N / L}`;
    $("tapt").textContent = b < 0 ? "Приготви се" : silent ? "Сам, без метроном: " + bar : "С метронома: " + bar;
    $("tapn").textContent = b < 0 ? "…" : String(Math.floor(b % L) + 1);
    drawHand($<HTMLCanvasElement>("hand2"), L, b < 0 ? null : b, !silent, silent ? "сам" : "");
    t.raf = requestAnimationFrame(loop);
  };
  t.raf = requestAnimationFrame(loop);
}

function hit(ts: number): void {
  if (!tap) return;
  tap.taps.push(heard(ts) - tap.start);
  $("taph").textContent = "•";
  setTimeout(() => ($("taph").innerHTML = "&nbsp;"), 90);
}

export function stopTap(aborted: boolean): void {
  const T = tap;
  if (!T) return;
  cancelAnimationFrame(T.raf);
  tap = null;
  hush();
  $("tapgo").textContent = "● Започни";
  $("tapgo").classList.add("pri");
  $("tapt").textContent = "Натисни „Започни“";
  $("tapn").textContent = "—";
  drawHand($<HTMLCanvasElement>("hand2"), T.L, null, false);
  if (aborted) return;
  const dev: { b: number; d: number | null }[] = [];
  for (let b = T.L; b < T.N; b++) {
    let best: number | null = null;
    for (const t of T.taps) {
      const d = t - b * T.spb;
      if (Math.abs(d) < T.spb / 2 && (best == null || Math.abs(d) < Math.abs(best))) best = d;
    }
    dev.push({ b, d: best == null ? null : best * 1000 });
  }
  const ok = dev.filter((x): x is { b: number; d: number } => x.d != null);
  if (ok.length < 4) {
    $("tapcards").innerHTML = '<div class="card"><div class="l">Твърде малко почуквания. Почуквай на всеки удар, включително когато метрономът млъкне.</div></div>';
    $("tapres").classList.remove("hide");
    return;
  }
  const A = ok.filter((x) => x.b < T.aud).map((x) => x.d);
  const Sx = ok.filter((x) => x.b >= T.aud);
  const Sd = Sx.map((x) => x.d);
  let drift = 0;
  if (Sx.length >= 4) {
    const mx = mean(Sx.map((x) => x.b));
    const my = mean(Sd);
    let nu = 0;
    let de = 0;
    for (const x of Sx) {
      nu += (x.b - mx) * (x.d - my);
      de += (x.b - mx) ** 2;
    }
    drift = de ? nu / de : 0;
  }
  const tempo = 60 / (T.spb + drift / 1000);
  const pos: string[] = [];
  for (let k = 0; k < T.L; k++) {
    const a = ok.filter((x) => x.b % T.L === k).map((x) => x.d);
    pos.push(a.length ? signed(mean(a)) : "—");
  }
  const cards: [string, string, string][] = [
    [signed(mean(A), " ms"), "С метронома: " + (mean(A) > 25 ? "закъсняваш" : mean(A) < -25 ? "избързваш" : "на място"), Math.abs(mean(A)) <= 40 ? "g" : "y"],
    ["±" + Math.round(sdev(A)) + " ms", "С метронома: равномерност", sdev(A) <= 30 ? "g" : sdev(A) <= 55 ? "y" : "r"],
  ];
  if (Sd.length) {
    cards.push(
      [tempo.toFixed(1), "Твоето темпо без метроном (зададено " + Math.round(60 / T.spb) + ")", Math.abs(tempo - 60 / T.spb) <= 1.5 ? "g" : "y"],
      ["±" + Math.round(sdev(Sd)) + " ms", "Без метроном: равномерност", sdev(Sd) <= 40 ? "g" : "y"],
      [signed(Sd[Sd.length - 1], " ms"), "Натрупано изместване накрая", Math.abs(Sd[Sd.length - 1]) <= 100 ? "g" : "y"],
    );
  }
  cards.push([pos.join(" / "), "Средно по удар в такта (ms)", ""], [String(dev.length - ok.length), "Пропуснати удари", dev.length === ok.length ? "g" : "y"]);
  $("tapcards").innerHTML = cards.map(([v, l, c]) => `<div class="card"><div class="v ${c}">${esc(v)}</div><div class="l">${esc(l)}</div></div>`).join("");
  $("tapres").classList.remove("hide");
  const [g, W, H] = fit($<HTMLCanvasElement>("tapcv"));
  g.clearRect(0, 0, W, H);
  const mx = Math.max(120, ...ok.map((x) => Math.abs(x.d))) * 1.15;
  const X = (b: number) => 30 + ((b - T.L) / (T.N - T.L)) * (W - 40);
  const Y = (d: number) => H / 2 - (d / mx) * (H / 2 - 14);
  g.strokeStyle = COL.line;
  g.lineWidth = 1;
  for (let b = T.L; b <= T.N; b += T.L) {
    g.beginPath();
    g.moveTo(X(b), 8);
    g.lineTo(X(b), H - 8);
    g.stroke();
  }
  g.strokeStyle = COL.mut;
  g.beginPath();
  g.moveTo(30, H / 2);
  g.lineTo(W, H / 2);
  g.stroke();
  g.setLineDash([5, 5]);
  g.strokeStyle = COL.gold;
  g.beginPath();
  g.moveTo(X(T.aud), 4);
  g.lineTo(X(T.aud), H - 4);
  g.stroke();
  g.setLineDash([]);
  g.fillStyle = COL.mut;
  g.font = "12px " + FONT;
  g.fillText("+" + Math.round(mx), 0, 16);
  g.fillText("−" + Math.round(mx), 0, H - 6);
  g.fillText("0", 12, H / 2 + 4);
  for (const x of ok) {
    g.beginPath();
    g.arc(X(x.b + 0.5), Y(x.d), x.b % T.L === 0 ? 5.5 : 4, 0, 7);
    g.fillStyle = Math.abs(x.d) <= 40 ? COL.ok : Math.abs(x.d) <= 90 ? COL.warn : COL.red;
    g.fill();
  }
}

export function initTap(): void {
  $<HTMLSelectElement>("tmeter").onchange = showTap;
  $("tapgo").onclick = () => {
    if (tap) stopTap(true);
    else start();
  };
  $("pad").addEventListener("pointerdown", (e) => {
    e.preventDefault();
    hit(e.timeStamp);
  });
  document.addEventListener("keydown", (e) => {
    if (e.code === "Space" && tap && !e.repeat) {
      e.preventDefault();
      hit(e.timeStamp);
    }
  });
}
