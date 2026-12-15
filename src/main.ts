import "@fontsource-variable/manrope";
import "./style.css";
import "./practice.css";
import "./collection.css";
import { initCollection } from "./ui/collection";
import { initIcons } from "./ui/icons";
import { $, colours, pop } from "./ui/dom";
import { stopWarmup, warmingUp, previewExercise } from "./ui/warmup";
import { debugState, enablePreview, exerciseBusy, fillPick, idle, initExercise, pauseExercise, select, stop, syncToggles } from "./ui/exercise";
import { initLadder, ladderBusy, ladderTarget, pauseLadder, renderLadder, stopLadder } from "./ui/ladder";
import { initSettings, syncForm } from "./ui/settings";
import { initSigns } from "./ui/signs";
import { hzOfDeg } from "./core/scale";
import { due, LS, S } from "./ui/state";
import { tapBusy, initTap, showTap, stopTap } from "./ui/tap";
import { initVoice, showVoice, stopVoice } from "./ui/voice";
import { earBusy, initEar, renderEarBadges, stopEar } from "./ui/ear";
import { PROG, renderBar, saveProg } from "./ui/game";
import { mic } from "./audio/mic";
import { initUpdate } from "./ui/update";
import { drawZoom, initDetail } from "./ui/detail";
import { initFocus } from "./ui/focus";
import { initTelemetry, track } from "./ui/telemetry";
import { entryScript } from "./core/version";

const TABS = ["ex", "lad", "voice", "ear", "tap", "signs", "set"];

function stopAll(pause = false): void {
  stopWarmup();
  if (exerciseBusy()) {
    if (pause) pauseExercise();
    else stop(true);
  }
  if (ladderBusy()) {
    if (pause) pauseLadder();
    else stopLadder();
  }
  stopVoice();
  stopEar();
  stopTap(true);
  // a start still waiting for the microphone (permission prompt) is called off too
  mic.stop();
}

function show(tab: string, preview = true): void {
  stopAll();
  if (tab !== LS.get("tab", "ex")) track("tab", { t: tab });
  LS.set("tab", tab);
  document.querySelectorAll<HTMLElement>("#tabs button").forEach(x => {
    const active = x.dataset.t === tab;
    x.classList.toggle("act", active);
    if (active) x.setAttribute("aria-current", "page");
    else x.removeAttribute("aria-current");
  });
  document.body.dataset.tab = tab;
  renderBar();
  for (const t of TABS) $("t-" + t).classList.toggle("hide", t !== tab);
  colours();
  if (tab === "ex") {
    idle();
    if (preview) previewExercise();
    drawZoom();
  }
  if (tab === "lad") renderLadder();
  if (tab === "voice") showVoice();
  if (tab === "ear") renderEarBadges();
  if (tab === "tap") showTap();
  if (tab === "set") syncForm();
}

initTelemetry({ v: entryScript(document.documentElement.outerHTML)?.replace(/^.*\//, "") ?? "", tab: LS.get("tab", "ex") });
colours();
initIcons();
document.body.dataset.tab = "ex";
initExercise();
initDetail();
initLadder();
initVoice(() => {
  syncForm();
});
initTap();
initEar();
renderBar();
initSigns();
initSettings();
initFocus();
document.querySelectorAll<HTMLElement>("#tabs button").forEach((b) => (b.onclick = () => show(b.dataset.t as string)));
syncForm();
syncToggles();
fillPick();
select();
// a reload (or a new version) opens the tab that was open
const lastTab = LS.get("tab", "ex");
if (lastTab !== "ex" && TABS.includes(lastTab)) show(lastTab);
enablePreview();
if (document.fonts && document.fonts.ready) {
  void document.fonts.ready.then(() => {
    if (!exerciseBusy()) idle();
  });
}
// stop listening when the page goes to the background
document.addEventListener("visibilitychange", () => {
  if (document.hidden) stopAll(true);
});

$("streak").onclick = () => {
  renderBar();
  $("game").scrollIntoView({ block: "start" });
  $("game").querySelector("button")?.focus({ preventScroll: true });
};
function busy(): boolean {
  if (warmingUp()) stopWarmup();
  return exerciseBusy() || ladderBusy() || mic.running || mic.starting || earBusy() || tapBusy();
}
function pointTo(action: HTMLElement | null): void {
  if (!action) return;
  action.focus({ preventScroll: true });
  action.scrollIntoView({ block: "center" });
  action.classList.add("suggested");
  action.addEventListener("blur", () => action.classList.remove("suggested"), { once: true });
}

function openActivity(id: string): void {
  const [tab, activity] = id.split(":");
  if (!["ear", "ex", "lad"].includes(tab)) return;
  show(tab, false);
  if (tab === "ex") {
    $<HTMLSelectElement>("pick").value = activity;
    select();
    previewExercise();
    window.scrollTo(0, 0);
  } else {
    const attr = tab === "ear" ? "ear" : "drill";
    pointTo(document.querySelector<HTMLElement>(`[data-${attr}="${CSS.escape(activity)}"]`));
  }
}
initCollection(PROG, () => { saveProg(); renderBar(); }, busy, openActivity);
document.addEventListener("click", event => {
  const key = (event.target as Element).closest<HTMLElement>("[data-next]")?.dataset.next;
  if (!key || busy()) return;
  if (key === "next") {
    $("nextEx").click();
    window.scrollTo(0, 0);
  } else if (key === "step" || key === "exercise") {
    if (key === "step") {
      $<HTMLSelectElement>("mode").value = "step";
      $("mode").dispatchEvent(new Event("change"));
    }
    show("ex");
    pointTo(document.querySelector<HTMLElement>("#resume:not(.hide)") ?? $("go"));
  } else openActivity(key);
});
$("game").addEventListener("click", (event) => {
  const task = (event.target as HTMLElement).closest<HTMLElement>("[data-task]")?.dataset.task;
  if (!task) return;
  if (busy()) {
    pop("Завърши или спри текущото упражнение, преди да избереш нова задача.");
    return;
  }
  show(task);
  window.scrollTo(0, 0);
  if (task === "ear") {
    document.querySelector<HTMLButtonElement>('[data-ear="note"]')?.click();
    return;
  }
  // Bring the action into view, leaving the decision to start to the singer.
  const drill = due("voice").length ? "weak" : "up";
  const target = task === "lad" ? document.querySelector<HTMLElement>('#ldresume:not(.hide), [data-drill="' + drill + '"]')
    : document.querySelector<HTMLElement>("#resume:not(.hide)") ?? $("go");
  pointTo(target);
});
document.addEventListener("visibilitychange", () => { if (!document.hidden) renderBar(); });
initUpdate();

// a small window for automated checks
(window as unknown as { psaltika: unknown }).psaltika = {
  settings: S,
  state() {
    const d = debugState();
    const t = ladderTarget();
    if (ladderBusy()) {
      d.running = true;
      d.kind = "ladder";
      d.phase = t ? "sing" : "listen";
      d.k = t ? t.i : -1;
      d.targetHz = t ? hzOfDeg(t.deg, S.ni, S.steps) : null;
    }
    return d;
  },
};
