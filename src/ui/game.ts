/** Points and stars on screen: the bar under the title, and the reward after a run. */
import { addRun, type Award, emptyProgress, level, type Progress, type Score, starText, streak } from "../core/game";
import { $, esc } from "./dom";
import { LS } from "./state";

export const PROG: Progress = { ...emptyProgress(), ...LS.get<Partial<Progress>>("progress", {}) };
const saveProg = (): void => LS.set("progress", PROG);

export const bestStars = (id: string): number => {
  const b = PROG.best[id];
  return b == null ? -1 : b >= 90 ? 3 : b >= 75 ? 2 : b >= 50 ? 1 : 0;
};
/** "★★☆" for an exercise already sung, "" otherwise. */
export const bestText = (id: string): string => (bestStars(id) < 0 ? "" : starText(bestStars(id)));

export function renderBar(): void {
  const l = level(PROG.total);
  const st = streak(PROG.days, new Date());
  $("game").innerHTML =
    `<span class="lv">Ниво ${l.n} · ${esc(l.name)}</span>` +
    `<span class="xp" title="${l.into} от ${l.need} точки до следващото ниво"><i style="transform:scaleX(${(l.into / l.need).toFixed(3)})"></i></span>` +
    `<span>${PROG.total} т.</span>` +
    `<span title="Дни поред с упражнение">${st ? "🔥 " + st + (st === 1 ? " ден" : " дни поред") : "днес още не си пял"}</span>`;
}

/** Record a finished run and return the card that shows it. */
export function award(id: string, s: Score): { html: string; a: Award } {
  const a = addRun(PROG, id, s, new Date());
  saveProg();
  renderBar();
  const say =
    s.stars === 3 ? "Отлично!" : s.stars === 2 ? "Много добре." : s.stars === 1 ? "Добре, има какво да се изчисти." : "Още малко упражнение и ще дойде.";
  const extra = a.record && a.prev != null ? ` Нов рекорд (беше ${a.prev}).` : a.prev != null ? ` Рекордът ти е ${a.prev}.` : "";
  const html =
    `<div class="reward s${s.stars}"><div class="stars" aria-label="${s.stars} от 3 звезди">${starText(s.stars)}</div>` +
    `<div class="pct">${s.points}%</div>` +
    `<div><b>${s.points} от 100 точки</b> · +${a.gained} т.${a.levelUp ? " · ново ниво: " + esc(level(PROG.total).name) + "!" : ""}<br><span>${esc(say + extra)}</span></div></div>`;
  return { html, a };
}

export function setLow(deg: number): boolean {
  if (PROG.low == null || deg < PROG.low) {
    PROG.low = deg;
    saveProg();
    return true;
  }
  return false;
}
