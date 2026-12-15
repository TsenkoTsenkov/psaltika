/** Unscored practice before the first beat. No audio or pitch frames are stored. */
import { mic, MIC_MSG } from "../audio/mic";
import { ctx, hush, tone } from "../audio/synth";
import { clearTrace, trace } from "./trace";
import { centsOf, degCents, degName, hzOfDeg } from "../core/scale";
import { $, pop, setHtml, setText } from "./dom";
import { liveHint, setLevel, setNeedle } from "./feedback";
import { icon } from "./icons";
import { micOpts, S, save } from "./state";

let active = false;
let generation = 0;
let timeout = 0;
let reference: OscillatorNode | undefined;
let ignoreUntil = 0;
let target: () => number;
export const warmingUp = (): boolean => active;

function controls(): void {
  $("t-ex").classList.toggle("warming", active);
  const b = $("warmup");
  b.innerHTML = icon("mic") + `<span>${active ? "Спри микрофона" : "Разпей се"}</span>`;
  b.setAttribute("aria-pressed", String(active));
  b.title = active ? "Спри микрофона и изключи автоматичното разпяване" : "Включи микрофона за разпяване без оценка";
  b.setAttribute("aria-label", b.title);
}

function resetMeter(): void {
  setNeedle($("ndl"), null);
  setLevel($("lvl"), 0);
  setText($("nowt"), "Начален тон");
  setHtml($("nowh"), hzOfDeg(target(), S.ni, S.steps).toFixed(1) + " Hz", "h");
}

export function stopWarmup(): void {
  generation++;
  if (reference) {
    reference.stop();
    reference = undefined;
  }
  if (!active) return;
  active = false;
  clearTimeout(timeout);
  mic.stop();
  controls();
  resetMeter();
}

/** Keep an already open microphone for following the demo, without scoring. */
export function followPreview(): boolean {
  if (!active || !mic.running) {
    stopWarmup();
    return false;
  }
  active = false;
  clearTimeout(timeout);
  mic.onLive = mic.onLost = null;
  stopWarmup();
  controls();
  resetMeter();
  return true;
}

function hearFirst(): void {
  hush();
  try {
    const audio = ctx(true);
    reference = tone(hzOfDeg(target(), S.ni, S.steps), audio.currentTime + 0.04, 1.15, 0.14);
  } catch {
    pop("Браузърът не успя да пусне началния тон.");
    return;
  }
  // A phone speaker can look like a perfect singer. Ignore the cue and its tail.
  ignoreUntil = performance.now() + (S.hp ? 0 : 1550);
  resetMeter();
}

async function start(explicit: boolean): Promise<void> {
  const ticket = ++generation;
  if (!explicit) {
    if (!S.warmup) return;
    try {
      // A new visitor only sees a permission prompt after pressing the mic.
      const permission = await navigator.permissions.query({ name: "microphone" as PermissionName });
      if (permission.state !== "granted" || generation !== ticket) return;
    } catch { return; }
  }
  if (document.hidden || document.body.dataset.tab !== "ex" || document.body.classList.contains("focus") ||
      $<HTMLDialogElement>("album").open || mic.running || mic.starting || $("t-ex").classList.contains("performing")) return;
  active = true;
  clearTrace();
  controls();
  try {
    if (!(await mic.start(micOpts())) || generation !== ticket) return;
  } catch {
    if (generation === ticket) {
      stopWarmup();
      if (explicit) pop(MIC_MSG);
    }
    return;
  }
  if (explicit) {
    S.warmup = true;
    save();
    if (S.cue) hearFirst();
  }
  mic.onLost = stopWarmup;
  timeout = window.setTimeout(stopWarmup, 90000);
  let next = 0;
  mic.onLive = f => {
    if (performance.now() < ignoreUntil) return;
    setLevel($("lvl"), f.rms);
    const c = f.hz ? centsOf(f.hz, S.ni) : null;
    const h = liveHint(c, target());
    trace(f.t, degCents(target(), S.steps), c);
    setNeedle($("ndl"), h.needle);
    if (f.t < next && $("nowh").className === "h " + h.cls) return;
    next = f.t + 0.08;
    setText($("nowt"), "Разпяване · без оценка");
    setHtml($("nowh"), f.hz ? h.text : "Изпей " + degName(target()) + " · " + hzOfDeg(target(), S.ni, S.steps).toFixed(1) + " Hz", "h " + h.cls);
  };
}

export function previewExercise(): void {
  if (S.cue) hearFirst();
  if (!active) void start(false);
}

export function initWarmup(degree: () => number): void {
  target = degree;
  controls();
  $("warmup").onclick = () => {
    if (active) {
      S.warmup = false;
      save();
      stopWarmup();
    } else void start(true);
  };
  $("first-tone").onclick = hearFirst;
  $("exfs").addEventListener("click", stopWarmup);
  window.addEventListener("pagehide", stopWarmup);
  void start(false);
}
