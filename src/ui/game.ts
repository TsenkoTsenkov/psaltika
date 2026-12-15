/** Points and stars on screen: the bar under the title, and the reward after a run. */
import { achievements } from "../core/achievements";
import { announce, collectionLink } from "./collection";
import { portrait } from "./companions";
import { addRun, type RunDetails, DAY_BONUS, dayKey, MISSIONS, type Mission, type Award, emptyProgress, level, type Progress, type Score, starText, streak } from "../core/game";
import { $, esc } from "./dom";
import { icon, type Icon } from "./icons";
import { degName } from "../core/scale";
import { due, LS } from "./state";

export const PROG: Progress = { ...emptyProgress(), ...LS.get<Partial<Progress>>("progress", {}) };
export const saveProg = (): void => LS.set("progress", PROG);

export const bestStars = (id: string): number => {
  const b = PROG.best[id];
  return b == null ? -1 : b >= 90 ? 3 : b >= 75 ? 2 : b >= 50 ? 1 : 0;
};
/** "★★☆" for an exercise already sung, "" otherwise. */
export const bestText = (id: string): string => (bestStars(id) < 0 ? "" : starText(bestStars(id)));

function medal(n: number): string {
  const branch = '<path fill="currentColor" d="M22 51Q4 48 5 35q7 2 10 9Q7 38 4 28q8 3 10 10Q7 28 9 19q6 5 5 13Q12 21 18 15q2 6-1 12-4 14 8 23Z"/>';
  return `<svg class="medal" viewBox="0 0 76 72" aria-hidden="true">
    <path d="M27 42l-8 26 10-4 6 6 6-23 6 23 5-7 9 4-10-27" fill="#a83735"/>
    ${branch}<g transform="translate(76) scale(-1 1)">${branch}</g>
    <circle cx="38" cy="31" r="24" fill="#fff2c6" stroke="currentColor" stroke-width="2"/>
    <circle cx="38" cy="31" r="20" fill="#efb95b" stroke="#bc8138"/>
    <path fill="#f7cf79" d="M20 33a18 18 0 0 1 32-13L26 44Z"/>
    <text x="38" y="40" fill="#703912" font-size="26" text-anchor="middle" font-weight="800">${n}</text>
  </svg>`;
}

function week(now: Date): string {
  const d = new Date(now);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Нд"].map(label => {
    const k = dayKey(d);
    const done = PROG.days.includes(k);
    const today = k === dayKey(now);
    d.setDate(d.getDate() + 1);
    return `<span class="${today ? "today" : ""} ${done ? "done" : ""}" aria-label="${label}${today ? ", днес" : ""}${done ? ", изпълнено" : ""}">${label}<i>${done ? icon("check") : ""}</i></span>`;
  }).join("");
}

export function renderBar(): void {
  const l = level(PROG.total);
  const now = new Date();
  const list = achievements(PROG);
  const avatar = list.find(a => a.id === PROG.avatar && a.earned);
  $("collection").innerHTML = avatar ? portrait(avatar) : icon("trophy");
  const st = streak(PROG.days, now);
  const done = PROG.daily?.day === dayKey(now) ? PROG.daily.done : [];
  const review = due("voice").slice(0, 2);
  const ear = due("ear").slice(0, 2);
  const tasks: Record<Mission, [Icon, string, string]> = {
    ear: ["ear", "Тренирай слуха", ear.length ? "Преговор на " + ear.map(degName).join(", ") : "Познай нотата"],
    lad: ["stairs", "Изпей стълбицата", review.length ? "Преговор на " + review.map(degName).join(", ") : "С водещ глас"],
    ex: ["mic", "Завърши упражнение", "В режим по избор"],
  };
  if (review.length) tasks.lad[1] = "Затвърди нотите";
  $("streak").innerHTML = icon("flame") + `<b>${st}</b><span>${st === 1 ? "ден" : "дни"}</span>`;
  $("streak").setAttribute("aria-label", `Напредък и дневна мисия, ${st} дни поред`);
  $("game").innerHTML =
    `<div class="panel profile"><div class="rank">${avatar ? portrait(avatar) : medal(l.n)}<div><small>Ниво ${l.n}</small><h2>${esc(l.name)}</h2></div></div>
      <div class="points"><b>${l.into} / ${l.need} т.</b><span>Ниво ${l.n + 1}</span></div>
      <div class="xp" role="progressbar" aria-label="Напредък към следващото ниво" aria-valuenow="${l.into}" aria-valuemax="${l.need}"><i style="transform:scaleX(${l.into / l.need})"></i></div>
      <div class="week">${week(now)}</div>
      <div class="points"><span>Общо точки</span><b>${icon("star")} ${PROG.total} т.</b></div>
      ${collectionLink(list, avatar)}</div>
    <div class="panel quests"><div class="quest-head"><h2>${icon("target")}Дневна мисия</h2><strong>${done.length}/3</strong></div>
    <p>${done.length === 3 ? "Мисията е изпълнена!" : "Спечели поне една звезда във всяка задача."}</p>` +
    MISSIONS.map(key => {
      const [symbol, title, hint] = tasks[key];
      const hit = done.includes(key);
      return `<button class="task task-${key}${hit ? " hit" : ""}" data-task="${key}"><i>${icon(hit ? "check" : symbol)}</i>
        <span><b>${title}</b><small>${hit ? "Изпълнено" : esc(hint)}</small></span>${icon("right")}</button>`;
    }).join("") +
    `<div class="bonus">${icon("star")}${done.length === 3 ? "Спечели" : "Бонус за мисията"} <b>+${DAY_BONUS} т.</b></div></div>`;
}

/** Suggest one concrete next action without starting a recording or discarding a pause. */
function nextAction(id: string, s: Score): string {
  const button = (next: string, title: string) =>
    `<button class="next-action" data-next="${esc(next)}">${esc(title)} ${icon("right")}</button>`;
  if (id.startsWith("ear:")) {
    if (s.stars < 2) return button(id, "Пробвай пак за две звезди");
    return button("lad:up", "Изпей стълбицата с водещ глас");
  }
  const review = due("voice").slice(0, 2);
  if (review.length) return button("lad:weak", "Затвърди " + review.map(degName).join(" и "));
  if (id === "lad:up" && s.stars === 3) return button("lad:solo", "Пробвай без водещ глас");
  if (id.startsWith("lad:")) return button("exercise", "Пей по невмите");
  return s.stars < 3 ? button("step", "Упражни мелодията нота по нота") : button("next", "Към следващото упражнение");
}

/** Record a finished run and return the card that shows it. */
export function award(id: string, s: Score, details: RunDetails = {}): { html: string; a: Award } {
  const old = new Set(achievements(PROG).filter(x => x.earned).map(x => x.id));
  const a = addRun(PROG, id, s, new Date(), details);
  const unlocked = announce(achievements(PROG).filter(x => x.earned && !old.has(x.id)));
  saveProg();
  renderBar();
  const say =
    s.stars === 3 ? "Отлично!" : s.stars === 2 ? "Много добре." : s.stars === 1 ? "Добре, има какво да се изчисти." : "Още малко упражнение и ще дойде.";
  const extra = a.record && a.prev != null ? ` Нов рекорд (беше ${a.prev}).` : a.prev != null ? ` Рекордът ти е ${a.prev}.` : "";
  const html =
    `<div class="reward s${s.stars}"><div class="stars" aria-label="${s.stars} от 3 звезди">${starText(s.stars)}</div>` +
    `<div class="pct">${s.points}%</div>` +
    `<div><b>${s.points} от 100 точки</b> · +${a.gained} т.${a.bonus ? " (вкл. +" + a.bonus + " т. за дневната мисия)" : ""}${a.levelUp ? " · ново ниво: " + esc(level(PROG.total).name) + "!" : ""}<br><span>${esc(say + extra)}</span></div></div>`;
  return { html: html + nextAction(id, s) + unlocked, a };
}

export function setLow(deg: number): boolean {
  if (PROG.low == null || deg < PROG.low) {
    PROG.low = deg;
    saveProg();
    return true;
  }
  return false;
}
