import "@fontsource-variable/manrope";
import "./style.css";
import { $, colours } from "./ui/dom";
import { debugState, exerciseBusy, fillPick, idle, initExercise, select, stop, syncToggles } from "./ui/exercise";
import { initLadder, ladderBusy, ladderTarget, renderLadder, stopLadder } from "./ui/ladder";
import { initSettings, syncForm } from "./ui/settings";
import { initSigns } from "./ui/signs";
import { hzOfDeg } from "./core/scale";
import { S } from "./ui/state";
import { initTap, showTap, stopTap } from "./ui/tap";
import { initVoice, showVoice, stopVoice } from "./ui/voice";
import { initEar, renderEarBadges, stopEar } from "./ui/ear";
import { renderBar } from "./ui/game";
import { initUpdate } from "./ui/update";

const TABS = ["ex", "lad", "voice", "ear", "tap", "signs", "set"];

function stopAll(): void {
  if (exerciseBusy()) stop(true);
  if (ladderBusy()) stopLadder();
  stopVoice();
  stopEar();
  stopTap(true);
}

function show(tab: string): void {
  stopAll();
  document.querySelectorAll<HTMLElement>("#tabs button").forEach((x) => x.classList.toggle("act", x.dataset.t === tab));
  for (const t of TABS) $("t-" + t).classList.toggle("hide", t !== tab);
  colours();
  if (tab === "ex") idle();
  if (tab === "lad") renderLadder();
  if (tab === "voice") showVoice();
  if (tab === "ear") renderEarBadges();
  if (tab === "tap") showTap();
  if (tab === "set") syncForm();
}

colours();
initExercise();
initLadder();
initVoice(() => {
  syncForm();
});
initTap();
initEar();
renderBar();
initSigns();
initSettings();
document.querySelectorAll<HTMLElement>("#tabs button").forEach((b) => (b.onclick = () => show(b.dataset.t as string)));
syncForm();
syncToggles();
fillPick();
select();
if (document.fonts && document.fonts.ready) {
  void document.fonts.ready.then(() => {
    if (!exerciseBusy()) idle();
  });
}
// stop listening when the page goes to the background
document.addEventListener("visibilitychange", () => {
  if (document.hidden) stopAll();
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
