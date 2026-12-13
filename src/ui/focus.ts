/**
 * Full-screen singing view. While a lesson or a ladder drill runs on a phone, everything
 * but the note, the needle, the neumes and the main buttons is put away, and what is left
 * is drawn large. On browsers that allow it the page also goes truly full screen, and the
 * screen is kept awake (a phone on a music stand must not dim in the middle of a line).
 */
import { $ } from "./dom";
import { S } from "./state";

type Tab = "ex" | "lad";

let on: Tab | null = null;
let wake: { release(): Promise<void> } | null = null;
let fsOurs = false;
/** Where the page was scrolled before the view opened. */
let scrollY0 = 0;

const phone = (): boolean => matchMedia("(max-width: 700px), (max-height: 500px) and (pointer: coarse)").matches;

/** Whether starting to sing should open the full-screen view by itself. */
const wanted = (): boolean => S.focus === "always" || (S.focus === "auto" && phone());

async function keepAwake(): Promise<void> {
  const wl = (navigator as Navigator & { wakeLock?: { request(t: "screen"): Promise<{ release(): Promise<void> }> } }).wakeLock;
  if (!wl || wake || !on || document.hidden) return;
  try {
    wake = await wl.request("screen");
    // closed meanwhile
    if (!on) void release();
  } catch {
    /* refused (battery saver, no permission): the view works without it */
  }
}
async function release(): Promise<void> {
  const w = wake;
  wake = null;
  if (w) await w.release().catch(() => undefined);
}

export function focusOn(): Tab | null {
  return on;
}

/** Open the view for a tab. Call it inside the click handler: full screen needs the tap. */
export function enterFocus(tab: Tab): void {
  if (on === tab) return;
  on = tab;
  document.body.classList.add("focus");
  document.body.dataset.focus = tab;
  scrollY0 = window.scrollY;
  window.scrollTo(0, 0);
  const el = document.documentElement;
  if (phone() && !document.fullscreenElement && el.requestFullscreen) {
    fsOurs = true;
    el.requestFullscreen({ navigationUI: "hide" }).catch(() => (fsOurs = false));
  }
  void keepAwake();
}

export function exitFocus(showResult = false): void {
  if (!on) return;
  const tab = on;
  on = null;
  document.body.classList.remove("focus");
  delete document.body.dataset.focus;
  if (fsOurs && document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  fsOurs = false;
  void release();
  window.scrollTo(0, scrollY0);
  // a finished run shows its result: that is what the singer wants to see next
  if (showResult)
    requestAnimationFrame(() => {
      const r = $(tab === "ex" ? "res" : "ldres");
      if (!r.classList.contains("hide")) r.scrollIntoView({ block: "start" });
    });
}

/** Singing is about to start on a tab: open the view when the settings ask for it. */
export function focusStart(tab: Tab): void {
  if (wanted()) enterFocus(tab);
}

/** Singing on a tab ended (finished, stopped, failed to start): close the view. */
export function focusEnd(tab: Tab): void {
  if (on === tab) exitFocus(true);
}

export function initFocus(): void {
  for (const tab of ["ex", "lad"] as const) {
    $(tab + "fs").onclick = () => enterFocus(tab);
    $(tab + "fsx").onclick = () => exitFocus();
  }
  // the system's back gesture or Esc left full screen: leave the view as well
  document.addEventListener("fullscreenchange", () => {
    if (!document.fullscreenElement && fsOurs) {
      fsOurs = false;
      exitFocus();
    }
  });
  // a wake lock is dropped whenever the page is hidden
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) void keepAwake();
    else wake = null;
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && on) exitFocus();
  });
}
