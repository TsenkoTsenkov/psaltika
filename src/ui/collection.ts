import { achievements, GROUPS, type Achievement } from "../core/achievements";
import type { Progress } from "../core/game";
import { portrait } from "./companions";
import { $, esc, pop } from "./dom";
import { icon } from "./icons";

const number = (a: Achievement) => "#" + String(a.family * 5 + a.tier + 1).padStart(3, "0");
const tileLabel = (a: Achievement) => number(a) + " · " +
  (a.earned ? a.name + ", отключено" : "Скрито отличие, заключено. " + a.objective);

export function collectionLink(list: Achievement[], selected?: Achievement): string {
  const count = list.filter(a => a.earned).length;
  return `<button data-collection="${selected?.id ?? ""}" class="album-link">
    ${icon("trophy")} Постижения <b>${count} / ${list.length}</b>${icon("right")}</button>`;
}

let notice = 0;
export function announce(fresh: Achievement[]): string {
  if (!fresh.length) return "";
  const best = fresh.slice().sort((a, b) => b.tier - a.tier)[0];
  const html = `<button data-collection="${best.id}" class="unlock">
    ${portrait(best)}<span><small>${fresh.length === 1 ? "Ново постижение" : fresh.length + " нови постижения"}</small>
    <b>${esc(best.name)}</b></span>${icon("right")}</button>`;
  const el = $("notice");
  el.innerHTML = html;
  clearTimeout(notice);
  notice = window.setTimeout(() => { el.innerHTML = ""; }, 5500);
  return html;
}

export function initCollection(p: Progress, save: () => void, busy: () => boolean, go: (id: string) => void): void {
  const dialog = $<HTMLDialogElement>("album");
  const enlarged = $<HTMLDialogElement>("miniature");
  $("miniature-close").onclick = () => enlarged.close();
  enlarged.onclose = () => {
    $("miniature-art").replaceChildren();
    $("miniature-title").textContent = "";
    $("miniature-story").textContent = "";
  };
  const category = $<HTMLSelectElement>("album-group");
  const status = $<HTMLSelectElement>("album-status");
  const query = $<HTMLInputElement>("album-search");
  const prev = $<HTMLButtonElement>("album-prev"), next = $<HTMLButtonElement>("album-next");
  const small = matchMedia("(max-width: 700px)");
  let page = 0;
  let all: Achievement[] = [];
  let selected: Achievement | undefined;
  const perPage = () => small.matches ? 9 : 15;

  function preview(): void {
    const a = selected;
    if (!a) {
      $("feature").innerHTML = "";
      return;
    }
    const selectedNow = p.avatar === a.id;
    const activity = a.id.includes(":");
    $("feature").innerHTML = `
      ${a.earned
        ? `<button id="enlarge" class="art earned" aria-label="Виж героя и неговата история" aria-haspopup="dialog">${portrait(a)}${icon("full")}</button>`
        : `<div class="art locked">${portrait(a)}</div>`}
      <div class="description">
        <small>${number(a)} · ${GROUPS[a.group]} · ${a.earned ? "Отключено" : "Заключено"}</small>
        <h3>${a.hero ? esc(a.hero.name) : "Скрито отличие"}</h3>
        <div class="motif">${a.hero ? esc(a.hero.aura) : "Изпълни задачата, за да го разкриеш."}</div>
        <p>${esc(a.objective)}</p>
        <div class="completion"><progress max="${a.goal}" value="${a.current}"></progress><b>${a.current} / ${a.goal}</b></div>
        ${a.earned ? `<button class="pri" id="equip">${selectedNow ? "Махни от профила" : "Избери за профила"}</button>`
          : activity ? `<button id="practice-link">Към задачата ${icon("right")}</button>` : ""}
      </div>`;
  }

  function render(reset = false, keepSelection = false): void {
    const term = query.value.trim().toLocaleLowerCase("bg");
    const list = all.filter(a =>
      (!category.value || category.value === a.group) &&
      (!status.value || a.earned === (status.value === "earned")) &&
      (!term || [number(a), a.name, a.objective].join(" ").toLocaleLowerCase("bg").includes(term)));
    const size = perPage();
    if (reset) page = 0;
    if (keepSelection && selected) page = Math.floor(list.indexOf(selected) / size);
    const pages = Math.ceil(list.length / size);
    page = Math.max(0, Math.min(page, pages - 1));
    const visible = list.slice(page * size, (page + 1) * size);
    if (!selected || !visible.includes(selected)) selected = visible[0];
    $("grid").innerHTML = visible.map(a =>
      `<button data-badge="${a.id}" class="token ${a.earned ? "earned" : "locked"}" aria-pressed="${selected === a}"
        aria-label="${esc(tileLabel(a))}" title="${esc(tileLabel(a))}">${portrait(a)}
        <span>${number(a)}${a.earned ? icon(p.avatar === a.id ? "star" : "check") : icon("lock")}</span></button>`
    ).join("") || '<p class="empty">Няма съвпадения. Промени филтрите или потърси друго име.</p>';
    prev.disabled = page === 0;
    next.disabled = page + 1 >= pages;
    $("page-no").textContent = pages ? `${page + 1} от ${pages} · ${list.length} постижения` : "0 постижения";
    preview();
  }

  function open(id: string): void {
    if (busy()) {
      pop("Спри тренировката, за да разгледаш постиженията си.");
      return;
    }
    all = achievements(p);
    const earned = all.filter(a => a.earned);
    $("album-total").textContent = `${earned.length} / ${all.length}`;
    category.value = status.value = query.value = "";
    selected = earned.find(a => a.id === id) || earned.find(a => a.id === p.avatar) || earned[0] || all[0];
    page = Math.floor(all.indexOf(selected) / perPage());
    render();
    dialog.showModal();
    $("notice").innerHTML = "";
  }

  document.addEventListener("click", event => {
    const b = (event.target as Element).closest<HTMLElement>("[data-collection]");
    if (b) open(b.dataset.collection ?? "");
  });
  $("album-close").onclick = () => dialog.close();
  category.onchange = status.onchange = query.oninput = () => render(true);
  prev.onclick = () => { page--; render(); };
  next.onclick = () => { page++; render(); };
  small.onchange = () => {
    if (dialog.open) render(false, true);
  };
  $("grid").onclick = event => {
    const b = (event.target as Element).closest<HTMLElement>("[data-badge]");
    if (!b) return;
    selected = all.find(a => a.id === b.dataset.badge);
    $("grid").querySelector('[aria-pressed="true"]')?.setAttribute("aria-pressed", "false");
    b.setAttribute("aria-pressed", "true");
    preview();
  };
  $("feature").onclick = event => {
    const b = (event.target as Element).closest("button");
    if (!selected || !b) return;
    if (b.id === "enlarge" && selected.earned && selected.hero) {
      $("miniature-art").innerHTML = portrait(selected);
      $("miniature-title").textContent = selected.hero.name;
      $("miniature-story").textContent = selected.hero.story;
      enlarged.showModal();
    } else if (b.id === "equip" && selected.earned) {
      p.avatar = p.avatar === selected.id ? undefined : selected.id;
      save();
      render();
      $("equip").focus();
    } else if (b.id === "practice-link") {
      dialog.close();
      go(selected.id.split("/")[0]);
    }
  };
}
