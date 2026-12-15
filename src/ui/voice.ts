/**
 * The voice tab: a tuner that also says which octave you are in, and the range
 * measurement that proposes a base pitch (Ни) for this singer.
 */
import { MIC_LOST, MIC_MSG, mic, type MicFrame } from "../audio/mic";
import { ctx, heard, tone } from "../audio/synth";
import { adviseNi, measureRange, stableNi, type NiAdvice } from "../core/range";
import { centsOf, degName, hzToMidi, western } from "../core/scale";
import { $, COL, colours, esc, fit, FONT, msg, setText, signed } from "./dom";
import { drawLadder } from "./draw";
import { freeHint, setLevel, setNeedle } from "./feedback";
import { profile, S, save, setProfile } from "./state";
import { trackMic } from "./telemetry";

interface Tuner {
  raf: number;
  last: number;
  niBuf: { from: number; frames: MicFrame[] } | null;
  range: { t0: number; frames: MicFrame[] } | null;
}
let tun: Tuner | null = null;
let ison: OscillatorNode | null = null;
let advice: NiAdvice | null = null;
let niChanged: () => void = () => {};
/** Ни moved: the rest of the app follows, and a sounding ison moves to the new Ни. */
function onNiChanged(): void {
  niChanged();
  if (ison) {
    stopIson();
    ison = tone(S.ni, ctx().currentTime + 0.02, 3600, 0.06);
    $("tison").textContent = "Исон: Ни";
    $("tison").classList.add("on");
  }
}
const RANGE_SEC = 12;

export const voiceBusy = (): boolean => !!tun;

function ladder(voice: number | null): void {
  drawLadder($<HTMLCanvasElement>("tulad"), { lo: -5, hi: 12, steps: S.steps, tol: S.ptol, target: null, voice });
}

/** The measured range as a bar, with the octave Ни–Ни′ for a given base pitch. */
function drawRange(live?: { frames: MicFrame[]; left: number }): void {
  const cv = $<HTMLCanvasElement>("rcv");
  const [g, W, H] = fit(cv);
  g.clearRect(0, 0, W, H);
  const m0 = 36; // C2
  const m1 = 84; // C6
  const X = (m: number) => 8 + ((m - m0) / (m1 - m0)) * (W - 16);
  g.font = "600 11px " + FONT;
  g.textBaseline = "alphabetic";
  g.textAlign = "center";
  for (let m = m0; m <= m1; m += 12) {
    g.strokeStyle = COL.line;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(X(m), 6);
    g.lineTo(X(m), H - 16);
    g.stroke();
    g.fillStyle = COL.mut;
    g.fillText("C" + (m / 12 - 1), X(m), H - 4);
  }
  const bar = (lo: number, hi: number, col: string, y: number, h: number, a = 1) => {
    g.fillStyle = col;
    g.globalAlpha = a;
    g.beginPath();
    g.roundRect(X(lo), y, Math.max(3, X(hi) - X(lo)), h, 4);
    g.fill();
    g.globalAlpha = 1;
  };
  if (live) {
    const v = live.frames.filter((f) => f.hz > 0).map((f) => hzToMidi(f.hz));
    if (v.length) {
      bar(Math.min(...v), Math.max(...v), COL.mut, 10, 10, 0.5);
      const cur = v[v.length - 1];
      g.fillStyle = COL.ink;
      g.beginPath();
      g.arc(X(cur), 15, 5, 0, 7);
      g.fill();
    }
    g.fillStyle = COL.ink;
    g.textAlign = "right";
    g.fillText("остават " + Math.ceil(live.left) + " s", W - 8, 34);
    return;
  }
  if (profile) bar(hzToMidi(profile.lowHz), hzToMidi(profile.highHz), COL.mut, 8, 9, 0.55);
  const ni = hzToMidi(advice ? advice.niHz : S.ni);
  bar(ni, ni + 12, COL.gold, 21, 9);
  g.fillStyle = COL.ink;
  g.textAlign = "right";
  g.fillText("Ни", X(ni) - 5, 30);
  g.textAlign = "left";
  g.fillText("Ни′", X(ni + 12) + 5, 30);
}

function renderAdvice(): void {
  const el = $("rres");
  if (!profile) {
    el.innerHTML = '<p class="hint">Още няма измерване. Сивата лента ще покаже обхвата ти, златната е октавата Ни–Ни′.</p>';
    drawRange();
    return;
  }
  const lo = western(profile.lowHz);
  const hi = western(profile.highHz);
  const span = hzToMidi(profile.highHz) - hzToMidi(profile.lowHz);
  advice = adviseNi({ lowHz: profile.lowHz, highHz: profile.highHz, span });
  const now = western(S.ni);
  const same = Math.abs(1200 * Math.log2(advice.niHz / S.ni)) < 30;
  const shift = Math.round(12 * Math.log2(advice.niHz / S.ni));
  el.innerHTML =
    `<div class="cards">` +
    `<div class="card"><div class="v">${esc(lo.letter)} – ${esc(hi.letter)}</div><div class="l">Удобен обхват: от ${esc(lo.bg)} до ${esc(hi.bg)} (${Math.round(span)} полутона)</div></div>` +
    `<div class="card"><div class="v">${esc(advice.voice)}</div><div class="l">Глас по височина (ориентир, не диагноза)</div></div>` +
    `<div class="card"><div class="v ${same ? "g" : "y"}">${esc(advice.letter)}</div><div class="l">Препоръчано Ни: ${esc(advice.bg)}, ${advice.niHz} Hz</div></div>` +
    `</div>` +
    `<p>${
      same
        ? `Сегашното Ни (${esc(now.letter)}, ${S.ni} Hz) е на място за твоя глас.`
        : `Сегашното Ни е ${esc(now.letter)} (${S.ni} Hz): това е с ${Math.abs(shift)} ${Math.abs(shift) === 1 ? "полутон" : "полутона"} по-${shift > 0 ? "ниско" : "високо"} от удобното за теб.`
    }</p>` +
    advice.notes.map((n) => `<p class="hint">${esc(n)}</p>`).join("") +
    `<div class="ctl">${same ? "" : `<button class="pri" id="useni">Задай Ни = ${esc(advice.letter)}</button>`}<button id="hearni">▶ Чуй Ни и Ни′</button><button id="clearprof">Изтрий измерването</button></div>`;
  drawRange();
}

function finishRange(frames: MicFrame[]): void {
  const r = measureRange(frames);
  if (!r) {
    msg("Не чух достатъчно равен глас. Пей на „а“, по-близо до микрофона, и плъзгай бавно.", "tmsg");
    drawRange();
    return;
  }
  setProfile({ lowHz: r.lowHz, highHz: r.highHz, at: Date.now() });
  msg(r.span < 12 ? "Измерих обхват под една октава. Разпей се и измери пак, преди да сменяш Ни." : "Обхватът е измерен.", "tmsg", r.span >= 12);
  renderAdvice();
}

let starting = false;

async function startMic(): Promise<boolean> {
  if (tun) return true;
  if (starting) return false;
  colours();
  starting = true;
  let ok = false;
  try {
    ctx(true);
    // the whole human range: nothing is assumed about the singer here
    ok = await mic.start({ headphones: S.hp, fmin: 55, fmax: 1100, latencyMs: S.lat });
  } catch (e) {
    trackMic("voice", e);
    msg(MIC_MSG, "tmsg");
  } finally {
    starting = false;
  }
  if (!ok) return false;
  msg("", "tmsg");
  mic.onLost = () => {
    stopVoice();
    msg(MIC_LOST, "tmsg");
  };
  const t: Tuner = { raf: 0, last: 0, niBuf: null, range: null };
  tun = t;
  mic.onSettled = (f) => {
    if (t.range) t.range.frames.push(f);
    if (t.niBuf && f.t >= t.niBuf.from) t.niBuf.frames.push(f);
  };
  $("tgo").textContent = "■ Спри микрофона";
  $("tgo").classList.remove("pri");
  const loop = (ts: number): void => {
    if (tun !== t) return;
    const f = mic.latest;
    setLevel($("tulvl"), f ? f.rms : 0);
    const c = f && f.hz > 0 ? centsOf(f.hz, S.ni) : null;
    if (f && c != null) {
      const h = freeHint(c);
      setNeedle($("tundl"), h.err);
      if (ts - t.last > 100) {
        t.last = ts;
        const w = western(f.hz);
        $("tun").textContent = degName(h.deg);
        $("tuh").textContent = signed(h.err, " ц") + " · " + (h.err > 0 ? "+" : "") + ((h.err * 72) / 1200).toFixed(1) + " мор.";
        $("tuh").className = "h " + (Math.abs(h.err) <= S.ptol ? "g" : "y");
        $("tuo").textContent = h.where + " · " + w.letter + " (" + w.bg + ")";
        $("tut").textContent = f.hz.toFixed(1) + " Hz";
      }
    } else {
      setNeedle($("tundl"), null);
      if (ts - t.last > 350) {
        setText($("tun"), "—");
        setText($("tuh"), "");
        setText($("tuo"), "");
        setText($("tut"), mic.stalled() ? "Няма сигнал от микрофона" :
          f && f.rms > 0.008 ? "Чувам звук. Задръж един тон." : "Слушам…");
      }
    }
    ladder(c);
    if (t.niBuf) {
      const elapsed = heard(ts) - t.niBuf.from;
      const ni = elapsed > 1.6 ? stableNi(t.niBuf.frames) : null;
      if (ni != null) {
        t.niBuf = null;
        S.ni = ni;
        save();
        onNiChanged();
        const w = western(S.ni);
        msg(`Ни е зададено на ${S.ni} Hz (${w.letter}).`, "tmsg", true);
        renderAdvice();
      } else if (elapsed > 8) {
        t.niBuf = null;
        msg("Не открих устойчив тон между 60 и 400 Hz. Ни остава без промяна. Опитай пак с равен тон.", "tmsg");
      }
    }
    if (t.range) {
      const left = RANGE_SEC - (heard(ts) - t.range.t0);
      drawRange({ frames: t.range.frames, left: Math.max(0, left) });
      if (left <= 0) {
        const fr = t.range.frames;
        t.range = null;
        $("rgo").textContent = "● Измери обхвата (12 s)";
        finishRange(fr);
      }
    }
    t.raf = requestAnimationFrame(loop);
  };
  t.raf = requestAnimationFrame(loop);
  return true;
}

function stopIson(): void {
  if (!ison) return;
  try {
    ison.stop();
  } catch {
    /* already stopped */
  }
  ison = null;
  $("tison").textContent = "Исон: изкл.";
  $("tison").classList.remove("on");
}

/** Leaving the tab: the microphone and the ison stop (the ison also when the microphone was off). */
export function stopVoice(): void {
  stopIson();
  if (!tun) return;
  cancelAnimationFrame(tun.raf);
  if (tun.niBuf || tun.range) msg("", "tmsg");
  tun = null;
  $("tut").textContent = "Свободно пеене";
  $("tun").textContent = "—";
  $("tuh").textContent = $("tuo").textContent = "";
  mic.stop();
  $("tgo").textContent = "● Включи микрофона";
  $("tgo").classList.add("pri");
  $("rgo").textContent = "● Измери обхвата (12 s)";
  setNeedle($("tundl"), null);
  $("tulvl").style.transform = "scaleX(0)";
  ladder(null);
  drawRange();
}

export function showVoice(): void {
  ladder(null);
  renderAdvice();
}

export function initVoice(changed: () => void): void {
  niChanged = changed;
  $("tgo").onclick = () => {
    if (tun) stopVoice();
    else void startMic();
  };
  $("tison").onclick = () => {
    if (tun?.range || tun?.niBuf) {
      msg("Изчакай измерването да приключи. Исонът може да промени резултата.", "tmsg");
      return;
    }
    const a = ctx(true);
    if (ison) stopIson();
    else {
      ison = tone(S.ni, a.currentTime, 3600, 0.06);
      $("tison").textContent = "Исон: Ни";
      $("tison").classList.add("on");
    }
  };
  $("setni").onclick = async () => {
    if (!(await startMic()) || !tun) return;
    stopIson();
    tun.range = null;
    $("rgo").textContent = "● Измери обхвата (12 s)";
    drawRange();
    tun.niBuf = { from: heard() + 0.15, frames: [] };
    msg("Пей спокойно тона, който искаш да е Ни, около 2 секунди…", "tmsg");
  };
  $("rgo").onclick = async () => {
    if (tun?.range) {
      tun.range = null;
      $("rgo").textContent = "● Измери обхвата (12 s)";
      drawRange();
      return;
    }
    if (!(await startMic()) || !tun) return;
    stopIson();
    tun.niBuf = null;
    tun.range = { t0: heard(), frames: [] };
    $("rgo").textContent = "■ Откажи";
    msg("Плъзни гласа на „а“ бавно от най-ниското удобно до най-високото и обратно…", "tmsg");
  };
  $("rres").addEventListener("click", (e) => {
    const id = (e.target as HTMLElement).id;
    if (id === "useni" && advice) {
      S.ni = advice.niHz;
      save();
      onNiChanged();
      msg(`Ни е зададено на ${S.ni} Hz (${advice.letter}). Всички упражнения вече са в тази височина.`, "tmsg", true);
      renderAdvice();
    } else if (id === "hearni") {
      const ni = advice ? advice.niHz : S.ni;
      const t0 = ctx(true).currentTime + 0.05;
      tone(ni, t0, 1.1, 0.12);
      tone(ni * 2, t0 + 1.25, 1.1, 0.12);
    } else if (id === "clearprof") {
      setProfile(null);
      advice = null;
      renderAdvice();
    }
  });
  new ResizeObserver(() => {
    if (!tun) {
      ladder(null);
      drawRange();
    }
  }).observe($("rcv"));
}
