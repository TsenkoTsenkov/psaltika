/**
 * "Как пееш: подробно": every recorded take can be opened afterwards and zoomed in to
 * see how each note was sung, with statistics per note over one take or many, and
 * export (JSON, CSV, a text summary) and import of the takes.
 */
import { degreeStats, degVerdict, framesCSV, fromJSON, noteDetail, notesCSV, summaryText, toJSON, type TakeRec } from "../core/analysis";
import { degCents, degName, mod7 } from "../core/scale";
import type { NoteResult } from "../core/scoring";
import { $, COL, colours, esc, fit, FONT, msg, signed } from "./dom";
import { addImported, clearTakes, loadTakes, onTakes, TAKES, type Stored } from "./takes";

let sel: Stored | null = null;
let selK = -1;
/** Visible time span, seconds on the take's timeline. */
let view = { a: 0, b: 1 };

const takeLabel = (t: Stored): string => {
  const d = new Date(t.at);
  const day = d.toLocaleDateString("bg-BG", { day: "2-digit", month: "2-digit" });
  const tm = d.toLocaleTimeString("bg-BG", { hour: "2-digit", minute: "2-digit" });
  return `${day} ${tm} · ${t.name} · ${t.mode}${t.pct == null ? "" : " · " + Math.round(t.pct) + "%"}${t.imported ? " · от файл" : ""}`;
};

/** The time the take covers: its first note to its last, with a little room. */
function span(t: TakeRec): { a: number; b: number } {
  const n0 = t.notes[t.k0];
  const n1 = t.notes[t.k1 - 1];
  return { a: n0.t * t.spb - 0.4, b: (n1.t + n1.beats) * t.spb + 0.4 };
}

function scope(): Stored[] {
  const v = $<HTMLSelectElement>("dscope").value;
  if (!sel) return [];
  if (v === "ex") return TAKES.filter((t) => t.id === sel!.id);
  if (v === "all") return [...TAKES];
  return [sel];
}

function fillTakes(pick?: Stored | null): void {
  const box = $("detail");
  box.classList.toggle("hide", !TAKES.length);
  const s = $<HTMLSelectElement>("dtake");
  const list = [...TAKES].reverse();
  s.innerHTML = list.map((t, i) => `<option value="${i}">${esc(takeLabel(t))}</option>`).join("");
  const want = pick && TAKES.includes(pick) ? pick : sel && TAKES.includes(sel) ? sel : list[0] || null;
  if (want) s.value = String(list.indexOf(want));
  if (want !== sel) choose(want);
  else renderAll();
}

function choose(t: Stored | null): void {
  sel = t;
  selK = -1;
  if (t) view = span(t);
  renderAll();
}

function renderAll(): void {
  drawZoom();
  renderNote();
  renderStats();
}

/* ---------- the zoomed picture ---------- */
const colOf = (r: NoteResult | null | undefined): string => (!r || r.status === "missing" ? COL.mut : r.status === "ok" ? COL.ok : r.status === "near" ? COL.warn : COL.red);

function noteAt(t: TakeRec, x: number): number {
  for (let k = t.k0; k < t.k1; k++) {
    const n = t.notes[k];
    if (x >= n.t * t.spb && x < (n.t + n.beats) * t.spb) return k;
  }
  return -1;
}

function geometry(): { W: number; H: number; pad: number; X: (t: number) => number; T: (x: number) => number } {
  const cv = $<HTMLCanvasElement>("zcv");
  const W = cv.clientWidth;
  const H = cv.clientHeight;
  const pad = 40;
  const X = (t: number) => pad + ((t - view.a) / (view.b - view.a)) * (W - pad - 8);
  const T = (x: number) => view.a + ((x - pad) / (W - pad - 8)) * (view.b - view.a);
  return { W, H, pad, X, T };
}

export function drawZoom(): void {
  const cv = $<HTMLCanvasElement>("zcv");
  if (!cv || !sel || $("detail").classList.contains("hide")) return;
  if (!COL.ok) colours();
  const t = sel;
  const [g, W, H] = fit(cv);
  g.clearRect(0, 0, W, H);
  const { pad, X } = geometry();
  const seen: number[] = [];
  const tcs: number[] = [];
  for (let k = t.k0; k < t.k1; k++) {
    const n = t.notes[k];
    if ((n.t + n.beats) * t.spb < view.a || n.t * t.spb > view.b) continue;
    const r = t.res.find((x) => x.k === k);
    tcs.push(degCents(n.deg, t.steps) + (r?.octave || 0) * 1200);
  }
  for (const f of t.frames) if (f.c != null && f.t >= view.a && f.t <= view.b) seen.push(f.c);
  seen.sort((a, b) => a - b);
  let lo = Math.min(...tcs, seen.length ? seen[Math.floor(0.03 * (seen.length - 1))] : Infinity);
  let hi = Math.max(...tcs, seen.length ? seen[Math.ceil(0.97 * (seen.length - 1))] : -Infinity);
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
    lo = 0;
    hi = 1200;
  }
  lo -= 35;
  hi += 35;
  if (hi - lo < 140) {
    const m = (hi + lo) / 2;
    lo = m - 70;
    hi = m + 70;
  }
  const Y = (c: number) => H - 22 - ((c - lo) / (hi - lo)) * (H - 34);
  g.font = "12px " + FONT;
  g.textBaseline = "middle";
  // fine grid when zoomed in: every 10 or 25 cents
  const stepC = hi - lo < 260 ? 10 : hi - lo < 700 ? 25 : 0;
  if (stepC) {
    g.strokeStyle = COL.line;
    g.globalAlpha = 0.45;
    g.lineWidth = 1;
    for (let c = Math.ceil(lo / stepC) * stepC; c <= hi; c += stepC) {
      g.beginPath();
      g.moveTo(pad, Y(c));
      g.lineTo(W, Y(c));
      g.stroke();
    }
    g.globalAlpha = 1;
  }
  // the degrees
  for (let d = -10; d <= 17; d++) {
    const c = degCents(d, t.steps);
    if (c < lo || c > hi) continue;
    g.strokeStyle = mod7(d) === 0 ? COL.gold : COL.line;
    g.lineWidth = mod7(d) === 0 ? 1.5 : 1;
    g.beginPath();
    g.moveTo(pad, Y(c));
    g.lineTo(W, Y(c));
    g.stroke();
    g.fillStyle = COL.mut;
    g.textAlign = "left";
    g.fillText(degName(d), 2, Y(c));
  }
  g.save();
  g.beginPath();
  g.rect(pad, 0, W - pad, H);
  g.clip();
  // time axis: beats, and seconds as labels
  const secStep = [0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 30, 60].find((s) => (view.b - view.a) / s <= 12) || 60;
  g.fillStyle = COL.mut;
  g.textAlign = "center";
  for (let s = Math.ceil(view.a / secStep) * secStep; s <= view.b; s += secStep) {
    g.fillText((Math.round(s * 100) / 100).toString().replace(".", ",") + " s", X(s), H - 8);
  }
  g.strokeStyle = COL.line;
  g.lineWidth = 1;
  for (let b = Math.ceil(view.a / t.spb); b * t.spb <= view.b; b++) {
    g.beginPath();
    g.moveTo(X(b * t.spb), 4);
    g.lineTo(X(b * t.spb), H - 18);
    g.stroke();
  }
  // the notes: tolerance band, target line, label
  for (let k = t.k0; k < t.k1; k++) {
    const n = t.notes[k];
    const a = n.t * t.spb;
    const b = (n.t + n.beats) * t.spb;
    if (b < view.a || a > view.b) continue;
    const r = t.res.find((x) => x.k === k);
    const tc = degCents(n.deg, t.steps) + (r?.octave || 0) * 1200;
    const x0 = X(a) + 1;
    const x1 = X(b) - 1;
    g.fillStyle = COL.mut;
    g.globalAlpha = 0.14;
    g.fillRect(x0, Y(tc + t.ptol), x1 - x0, Y(tc - t.ptol) - Y(tc + t.ptol));
    g.globalAlpha = 1;
    g.strokeStyle = colOf(r);
    g.lineWidth = k === selK ? 3 : 2;
    g.setLineDash(r?.octave ? [6, 4] : []);
    g.beginPath();
    g.moveTo(x0, Y(tc));
    g.lineTo(x1, Y(tc));
    g.stroke();
    g.setLineDash([]);
    if (k === selK) {
      g.strokeStyle = COL.ink;
      g.lineWidth = 1.5;
      g.strokeRect(x0, 3, x1 - x0, H - 22);
    }
    if (r?.on != null) {
      g.strokeStyle = r.tok ? COL.ok : COL.warn;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(X(a + r.on), Y(tc) - 12);
      g.lineTo(X(a + r.on), Y(tc) + 12);
      g.stroke();
    }
    if (x1 - x0 > 34) {
      g.fillStyle = COL.ink;
      g.textAlign = "center";
      const lab = degName(n.deg) + (x1 - x0 > 70 && r?.perr != null ? " " + signed(r.perr, " ц") : "");
      g.fillText(lab, (x0 + x1) / 2, Math.max(10, Y(tc + t.ptol) - 9));
    }
  }
  // the voice
  g.lineWidth = (view.b - view.a) < 4 ? 2.4 : 1.8;
  g.lineJoin = "round";
  g.lineCap = "round";
  let pv: { t: number; c: number } | null = null;
  let k = t.k0;
  const dot = (view.b - view.a) < 1.5;
  for (const f of t.frames) {
    if (f.t < view.a - 0.05) continue;
    if (f.t > view.b + 0.05) break;
    if (f.c == null) {
      pv = null;
      continue;
    }
    while (k + 1 < t.k1 && t.notes[k + 1].t * t.spb <= f.t) k++;
    const n = t.notes[k];
    const inside = f.t >= n.t * t.spb && f.t < (n.t + n.beats) * t.spb;
    const r = t.res.find((x) => x.k === k);
    const e = inside ? Math.abs(f.c - degCents(n.deg, t.steps) - (r?.octave || 0) * 1200) : null;
    g.strokeStyle = g.fillStyle = e == null ? COL.mut : e <= t.ptol ? COL.ok : e <= 2 * t.ptol ? COL.warn : COL.red;
    if (pv && f.t - pv.t < 0.06 && Math.abs(f.c - pv.c) < 300) {
      g.beginPath();
      g.moveTo(X(pv.t), Y(pv.c));
      g.lineTo(X(f.t), Y(f.c));
      g.stroke();
    }
    if (dot) {
      g.beginPath();
      g.arc(X(f.t), Y(f.c), 2, 0, 7);
      g.fill();
    }
    pv = { t: f.t, c: f.c };
  }
  g.restore();
}

/* ---------- one note, in numbers ---------- */
function what(r: NoteResult): string {
  if (r.status === "missing") return "не се чу";
  if (r.status === "octave") return "вярна нота, една октава по-" + (r.octave < 0 ? "ниско" : "високо");
  if (r.status === "wrong" && r.sungDeg != null) return "изпя " + degName(r.sungDeg);
  if (r.status === "ok") return "точно";
  return (r.perr as number) > 0 ? "високо" : "ниско";
}

function renderNote(): void {
  const box = $("dnote");
  if (!sel || selK < 0) {
    box.innerHTML = '<p class="hint">Докосни нота в картината или избери с „◀ Нота ▶“.</p>';
    return;
  }
  const d = noteDetail(sel, selK);
  const r = d.res;
  const ptol = sel.ptol;
  const c = (x: number | null, lim = ptol): string => (x == null ? "" : Math.abs(x) <= lim ? "g" : Math.abs(x) <= 2 * lim ? "y" : "r");
  const sg = (x: number | null): string => (x == null ? "—" : signed(x, " ц"));
  const cards: [string, string, string][] = [
    [degName(d.deg), `Нота ${selK + 1}: ${r ? what(r) : "—"}`, r ? (r.status === "ok" ? "g" : r.status === "near" ? "y" : "r") : ""],
    [sg(r?.perr ?? null), "Средно спрямо целта", c(r?.perr ?? null)],
    [`${sg(d.start)} → ${sg(d.mid)} → ${sg(d.end)}`, "Начало → среда → край", c(d.end != null && d.start != null ? Math.max(Math.abs(d.start), Math.abs(d.end)) : null)],
    [r?.wobble == null ? "—" : "±" + Math.round(r.wobble) + " ц", "Треперене", r?.wobble == null ? "" : r.wobble <= ptol ? "g" : r.wobble <= 1.5 * ptol ? "y" : "r"],
    [d.lo == null || d.hi == null ? "—" : `${sg(d.lo)} … ${sg(d.hi)}`, "Най-ниско … най-високо", ""],
    [d.inTol == null ? "—" : Math.round(100 * d.inTol) + "%", "Време в допуска (±" + ptol + " ц)", d.inTol == null ? "" : d.inTol >= 0.8 ? "g" : d.inTol >= 0.5 ? "y" : "r"],
    [d.settle == null ? "не стигна" : Math.round(d.settle * 1000) + " ms", "До точен тон", d.settle == null ? "r" : d.settle <= 0.25 ? "g" : "y"],
    [r?.on == null ? "—" : signed(r.on * 1000, " ms"), "Начало спрямо удара", r?.on == null ? "" : r.tok ? "g" : "y"],
  ];
  if (r?.drift != null) cards.splice(4, 0, [sg(r.drift), "Промяна, докато я държиш", Math.abs(r.drift) <= 15 ? "g" : Math.abs(r.drift) <= 30 ? "y" : "r"]);
  box.innerHTML = cards.map(([v, l, k]) => `<div class="card"><div class="v ${k}${v.length > 8 ? " sm" : ""}">${esc(v)}</div><div class="l">${esc(l)}</div></div>`).join("");
}

/* ---------- per degree ---------- */
function renderStats(): void {
  const list = scope();
  const ptol = sel?.ptol ?? 17;
  const sg = (x: number | null): string => (x == null ? "—" : signed(x, " ц"));
  const pm = (x: number | null): string => (x == null ? "—" : "±" + Math.round(x) + " ц");
  $("dscopen").textContent = list.length === 1 ? "1 опит" : list.length + " опита";
  $("dstats").innerHTML = degreeStats(list)
    .map((s) => {
      const v = degVerdict(s, ptol);
      const okp = s.sung ? Math.round((100 * s.ok) / s.sung) : 0;
      const errs = [s.wrong ? `${s.wrong}× ${s.instead.map((x) => degName(x.deg)).join("/")}` : "", s.octave ? `${s.octave}× октава` : "", s.missing ? `${s.missing}× не се чу` : ""].filter(Boolean).join(", ");
      const cl = (x: number | null, lim: number): string => (x == null ? "" : Math.abs(x) <= lim ? "g" : Math.abs(x) <= 2 * lim ? "y" : "r");
      return (
        `<tr><td class="tl"><b>${esc(degName(s.deg))}</b></td><td>${s.n}</td><td class="${okp >= 80 ? "g" : okp >= 50 ? "y" : "r"}">${okp}%</td>` +
        `<td class="${cl(s.median, ptol)}">${sg(s.median)}</td><td class="${cl(s.sd, ptol)}">${pm(s.sd)}</td><td class="${cl(s.wobble, 1.5 * ptol)}">${pm(s.wobble)}</td>` +
        `<td class="${cl(s.drift, 15)}">${s.nDrift ? sg(s.drift) : "—"}</td><td>${sg(s.start)} → ${sg(s.end)}</td>` +
        `<td>${s.inTol == null ? "—" : Math.round(100 * s.inTol) + "%"}</td><td>${s.settle == null ? "—" : Math.round(s.settle * 1000) + " ms"}</td>` +
        `<td class="tl ${errs ? "r" : ""}">${esc(errs || "—")}</td><td class="tl ${v.cls}">${esc(v.text)}</td></tr>`
      );
    })
    .join("");
}

/* ---------- zoom and pan ---------- */
function zoomAt(x: number, f: number): void {
  if (!sel) return;
  const all = span(sel);
  const w = Math.min(all.b - all.a, Math.max(0.25, (view.b - view.a) * f));
  const k = (x - view.a) / (view.b - view.a);
  let a = x - k * w;
  a = Math.max(all.a, Math.min(a, all.b - w));
  view = { a, b: a + w };
  drawZoom();
}

function panBy(dt: number): void {
  if (!sel) return;
  const all = span(sel);
  const w = view.b - view.a;
  const a = Math.max(all.a, Math.min(view.a + dt, all.b - w));
  view = { a, b: a + w };
  drawZoom();
}

function focusNote(k: number): void {
  if (!sel) return;
  selK = Math.max(sel.k0, Math.min(sel.k1 - 1, k));
  const n = sel.notes[selK];
  const a = n.t * sel.spb;
  const d = n.beats * sel.spb;
  const w = Math.max(1.2, d * 1.6);
  const all = span(sel);
  const s = Math.max(all.a, Math.min(a + d / 2 - w / 2, all.b - w));
  view = { a: s, b: Math.min(all.b, s + w) };
  renderAll();
}

function wire(): void {
  const cv = $<HTMLCanvasElement>("zcv");
  cv.addEventListener(
    "wheel",
    (e) => {
      if (!sel) return;
      e.preventDefault();
      const { T } = geometry();
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) panBy((e.deltaX / cv.clientWidth) * (view.b - view.a));
      else zoomAt(T(e.offsetX), Math.exp(e.deltaY * 0.0018));
    },
    { passive: false },
  );
  const pts = new Map<number, { x: number; x0: number; y0: number }>();
  let pinch: { d: number; a: number; b: number; mid: number } | null = null;
  let moved = false;
  cv.addEventListener("pointerdown", (e) => {
    cv.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.offsetX, x0: e.offsetX, y0: e.offsetY });
    moved = false;
    if (pts.size === 2) {
      const [p, q] = [...pts.values()];
      pinch = { d: Math.abs(p.x - q.x) || 1, a: view.a, b: view.b, mid: geometry().T((p.x + q.x) / 2) };
    }
  });
  cv.addEventListener("pointermove", (e) => {
    const p = pts.get(e.pointerId);
    if (!p || !sel) return;
    const dx = e.offsetX - p.x;
    p.x = e.offsetX;
    if (Math.abs(e.offsetX - p.x0) + Math.abs(e.offsetY - p.y0) > 6) moved = true;
    if (pts.size === 2 && pinch) {
      const [a, b] = [...pts.values()];
      const d = Math.abs(a.x - b.x) || 1;
      view = { a: pinch.a, b: pinch.b };
      zoomAt(pinch.mid, pinch.d / d);
    } else if (pts.size === 1 && moved) {
      const { W, pad } = geometry();
      panBy((-dx / (W - pad - 8)) * (view.b - view.a));
    }
  });
  const up = (e: PointerEvent): void => {
    const p = pts.get(e.pointerId);
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = null;
    if (p && !moved && sel && e.type === "pointerup") {
      const k = noteAt(sel, geometry().T(e.offsetX));
      if (k >= 0) {
        selK = k;
        renderAll();
      }
    }
  };
  cv.addEventListener("pointerup", up);
  cv.addEventListener("pointercancel", up);
  cv.addEventListener("dblclick", (e) => {
    if (!sel) return;
    const k = noteAt(sel, geometry().T(e.offsetX));
    if (k >= 0) focusNote(k);
  });
  $("zin").onclick = () => zoomAt((view.a + view.b) / 2, 0.5);
  $("zout").onclick = () => zoomAt((view.a + view.b) / 2, 2);
  $("zall").onclick = () => {
    if (!sel) return;
    view = span(sel);
    drawZoom();
  };
  $("zprev").onclick = () => sel && focusNote(selK < 0 ? sel.k0 : selK - 1);
  $("znext").onclick = () => sel && focusNote(selK < 0 ? sel.k0 : selK + 1);
  $<HTMLSelectElement>("dtake").onchange = (e) => {
    const list = [...TAKES].reverse();
    choose(list[+(e.target as HTMLSelectElement).value] || null);
  };
  $<HTMLSelectElement>("dscope").onchange = () => renderStats();

  const stamp = (): string => {
    const d = new Date();
    const p = (x: number) => String(x).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
  };
  const save = (name: string, type: string, body: string): void => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([body], { type }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  const need = (): Stored[] | null => {
    const l = scope();
    if (!l.length) msg("Няма записани опити.", "dmsg");
    return l.length ? l : null;
  };
  $("xjson").onclick = () => {
    const l = need();
    if (l) save(`psaltika-${stamp()}.json`, "application/json", toJSON(l));
  };
  $("xcsv").onclick = () => {
    const l = need();
    if (l) save(`psaltika-noti-${stamp()}.csv`, "text/csv;charset=utf-8", notesCSV(l));
  };
  $("xfr").onclick = () => {
    const l = need();
    if (l) save(`psaltika-visochina-${stamp()}.csv`, "text/csv;charset=utf-8", framesCSV(l));
  };
  $("xcopy").onclick = async () => {
    const l = need();
    if (!l) return;
    const txt = summaryText(l);
    $<HTMLTextAreaElement>("dsum").value = txt;
    $("dsumbox").classList.remove("hide");
    try {
      await navigator.clipboard.writeText(txt);
      msg("Резюмето е копирано. Можеш да го поставиш в чат или бележка.", "dmsg", true);
    } catch {
      $<HTMLTextAreaElement>("dsum").select();
      msg("Не успях да копирам сам: маркирах текста отдолу, копирай го ръчно.", "dmsg");
    }
  };
  $<HTMLInputElement>("ximp").onchange = async (e) => {
    const inp = e.target as HTMLInputElement;
    const fl = inp.files && inp.files[0];
    inp.value = "";
    if (!fl) return;
    try {
      const list = fromJSON(await fl.text());
      if (!list.length) throw new Error("empty");
      addImported(list);
      fillTakes(TAKES[TAKES.length - 1]);
      msg(`Отворих ${list.length} ${list.length === 1 ? "опит" : "опита"} от файла. Оценени са наново с текущите правила.`, "dmsg", true);
    } catch {
      msg("Това не е експорт от Псалтика (файл .json, свален с „⤓ JSON“).", "dmsg");
    }
  };
  $("xclear").onclick = async () => {
    if (!confirm("Да изтрия ли всички записани опити от този браузър? Историята с резултатите остава.")) return;
    await clearTakes();
    msg("Записаните опити са изтрити.", "dmsg", true);
  };
  new ResizeObserver(() => drawZoom()).observe(cv);
}

export function initDetail(): void {
  wire();
  onTakes((added) => fillTakes(added));
  void loadTakes();
}
