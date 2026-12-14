import "@fontsource-variable/manrope";
import "./style.css";
import { $, colours } from "./ui/dom";
import { debugState, exerciseBusy, fillPick, idle, initExercise, pauseExercise, select, stop, syncToggles } from "./ui/exercise";
import { initLadder, ladderBusy, ladderTarget, pauseLadder, renderLadder, stopLadder } from "./ui/ladder";
import { initSettings, syncForm } from "./ui/settings";
import { initSigns } from "./ui/signs";
import { hzOfDeg } from "./core/scale";
import { LS, S } from "./ui/state";
import { initTap, showTap, stopTap } from "./ui/tap";
import { initVoice, showVoice, stopVoice } from "./ui/voice";
import { initEar, renderEarBadges, stopEar } from "./ui/ear";
import { renderBar } from "./ui/game";
import { mic } from "./audio/mic";
import { initUpdate } from "./ui/update";
import { drawZoom, initDetail } from "./ui/detail";
import { initFocus } from "./ui/focus";
import { initTelemetry, track } from "./ui/telemetry";
import { entryScript } from "./core/version";

const TABS = ["ex", "lad", "voice", "ear", "tap", "signs", "set"];

function stopAll(pause = false): void {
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

function show(tab: string): void {
  stopAll();
  if (tab !== LS.get("tab", "ex")) track("tab", { t: tab });
  LS.set("tab", tab);
  document.querySelectorAll<HTMLElement>("#tabs button").forEach((x) => x.classList.toggle("act", x.dataset.t === tab));
  for (const t of TABS) $("t-" + t).classList.toggle("hide", t !== tab);
  colours();
  if (tab === "ex") {
    idle();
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
if (document.fonts && document.fonts.ready) {
  void document.fonts.ready.then(() => {
    if (!exerciseBusy()) idle();
  });
}
// stop listening when the page goes to the background
document.addEventListener("visibilitychange", () => {
  if (document.hidden) stopAll(true);
});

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
