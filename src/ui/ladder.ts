/**
 * The ladder tab: drills for knowing the scale from Ни to Ни′ cold, and for always
 * knowing which octave the voice is in.
 */
import { MIC_LOST, MIC_MSG, mic } from "../audio/mic";
import { ctx, hush, tone } from "../audio/synth";
import { scoreSteps } from "../core/game";
import { lowDrill, lowGoal } from "../core/range";
import { degName, hzOfDeg, mod7, NAMES, octaveLabel } from "../core/scale";
import { focusEnd, focusStart } from "./focus";
import { $, colours, esc, mean, msg, sdev, signed } from "./dom";
import { drawLadder } from "./draw";
import { liveHint, setLevel, setNeedle } from "./feedback";
import { reviewDrill, stepClean } from "../core/review";
import { due, rememberVoice, addLadder, LADDER, LS, micOpts, S } from "./state";
import { KEEP_MS, newest, readSlots, validStepSave, type StepSave } from "../core/progress";
import { award, bestText, PROG, setLow } from "./game";
import { StepRunner, type StepResult } from "./step";
import { track, trackMic } from "./telemetry";
import { toggleIson } from "./exercise";

interface Drill {
  id: string;
  n: string;
  t: string;
  /** The notes to sing (degrees), built when the drill starts. */
  degs: () => number[];
  guide: boolean;
  /** Seconds each note is measured after it is found. */
  sustain?: number;
  holdSec?: number;
  /** Shown on the ladder. */
  lo: number;
  hi: number;
}

const UP = [0, 1, 2, 3, 4, 5, 6, 7];
const UPDOWN = [...UP, 6, 5, 4, 3, 2, 1, 0];

function shuffled(n: number, lo: number, hi: number): number[] {
  const out: number[] = [];
  let prev = 0;
  while (out.length < n) {
    const d = lo + Math.floor(Math.random() * (hi - lo + 1));
    if (d === prev) continue;
    out.push(d);
    prev = d;
  }
  return out;
}

/** The scale degrees that need the most work, by the saved first-landing statistics. */
export function weakDegrees(): number[] {
  const score = (d: number): number => {
    const s = LADDER[d];
    if (!s || s.n < 3) return -1;
    const f = s.first;
    return Math.abs(mean(f)) + sdev(f) + (300 * s.oct) / s.n;
  };
  return UP.filter((d) => score(d) > S.ptol * 1.2).sort((a, b) => score(b) - score(a));
}

function weakDrill(): number[] {
  const review = due("voice");
  if (review.length) return reviewDrill(review);
  let w = weakDegrees().slice(0, 2);
  // nothing measured yet: the two narrow steps of the scale are where beginners slip
  if (!w.length) w = [2, 6];
  const out: number[] = [];
  for (const d of w) {
    const below = Math.max(0, d - 1);
    const above = Math.min(7, d + 1);
    out.push(below, d, above, d, below, d, d === 0 ? 4 : 0, d);
  }
  return out;
}

const DRILLS: Drill[] = [
  { id: "hold", n: "1. Дълъг тон", t: "Ни, Га, Ди и Ни′: намери нотата и я дръж 4 секунди, без да пада и без да трепери. Това лекува падането на дългите ноти.", degs: () => [0, 3, 4, 7, 4, 0], guide: true, sustain: 4, lo: -1, hi: 8 },
  { id: "up", n: "2. Стълбица с водещ глас", t: "От Ни до Ни′ и обратно. Чуваш нотата, после я пееш и я държиш, докато светне зелено.", degs: () => UPDOWN, guide: true, lo: -1, hi: 8 },
  { id: "solo", n: "3. Стълбица сам", t: "Същото, но без водещ глас: само исонът на Ни. Тук се вижда кои стъпки наистина знаеш.", degs: () => UPDOWN, guide: false, lo: -1, hi: 8 },
  { id: "oct", n: "4. Долно и горно Ни", t: "Ни, Ни′, Ди, Ни, Ни′… Упражнение за октавата: да знаеш винаги дали си долу или горе.", degs: () => [0, 7, 4, 0, 7, 0, 4, 7, 3, 7, 0], guide: false, lo: -1, hi: 8 },
  { id: "thirds", n: "5. През стъпка", t: "Ни–Ву, Па–Га, Ву–Ди… нагоре и надолу. Скоковете през една стъпка са първото място, където стълбицата се разваля.", degs: () => [0, 2, 1, 3, 2, 4, 3, 5, 4, 6, 5, 7, 5, 6, 4, 5, 3, 4, 2, 3, 1, 2, 0], guide: false, lo: -1, hi: 8 },
  { id: "rand", n: "6. Изпей нотата", t: "Приложението казва нота от Ни до Ни′ на случаен ред, ти я пееш без помощ. 10 ноти.", degs: () => shuffled(10, 0, 7), guide: false, lo: -1, hi: 8 },
  { id: "weak", n: "7. Слабите ми ноти", t: "Нотите, които според измерванията ти бягат най-много, заедно със съседите им.", degs: weakDrill, guide: false, lo: -1, hi: 8 },
  { id: "wide", n: "8. Под Ни и над Ни′", t: "Ни, Зо₋, Ке₋, Ни, после Ни′, Па′, Ни′. За края на гласа: излизаш от основната октава и се връщаш.", degs: () => [0, -1, -2, -1, 0, 4, 7, 8, 7, 4, 0], guide: true, lo: -3, hi: 9 },
  { id: "low", n: "9. Слизане към ниските ноти", t: "По три ноти надолу: Ву Па Ни, Па Ни Зо₋, Ни Зо₋ Ке₋… Пей тихо и отпуснато, без да натискаш. Всеки път приложението пробва с една нота под рекорда ти. Ако не стигаш, „Пропусни нотата“.", degs: () => lowDrill(lowGoal(PROG.low)), guide: true, lo: -6, hi: 3 },
];

let run: { step: StepRunner; d: Drill; paused?: boolean } | null = null;
export const ladderBusy = (): boolean => !!run;
/** For automated checks: the note the drill is waiting for. */
export const ladderTarget = (): { deg: number; i: number } | null => (run ? run.step.target() : null);

function view(target: number | null, voice: number | null, d?: Drill): void {
  drawLadder($<HTMLCanvasElement>("ladcv"), { lo: d ? d.lo : -1, hi: d ? d.hi : 8, steps: S.steps, tol: S.ptol, target, voice });
}

/* ---------- going on after a reload, or after the page was in the background ---------- */
/** A drill in progress, saved after every note. */
interface LadSave extends StepSave<StepResult> {
  id: string;
}
const KEY = "ladrun";
/** Every drill keeps its own progress: starting one drill never erases another. */
const readSaved = () => readSlots<LadSave>(LS.get<unknown>(KEY, null), (v) => (typeof v.id === "string" ? v.id : null));
function saveProgress(): void {
  if (!run) return;
  const s: LadSave = { id: run.d.id, degs: [...run.step.degs], done: run.step.done.slice(), at: Date.now() };
  LS.set(KEY, { ...readSaved(), [s.id]: s });
}
function forgetProgress(id: string): void {
  const all = readSaved();
  delete all[id];
  LS.set(KEY, all);
}

const drillOf = (s: LadSave): Drill | undefined => (validStepSave(s) ? DRILLS.find((x) => x.id === s.id) : undefined);
/** The drill left most recently, if it can be continued. */
function savedProgress(): { s: LadSave; d: Drill } | null {
  const p = newest(readSaved(), (_, v) => !!drillOf(v));
  return p ? { s: p[1], d: drillOf(p[1])! } : null;
}
const shortName = (d: Drill): string => d.n.replace(/^\d+\.\s*/, "");

function showResume(): void {
  const p = run || starting ? null : savedProgress();
  const b = $("ldresume");
  b.classList.toggle("hide", !p);
  if (!p) return;
  b.textContent = `▶ Продължи: ${shortName(p.d)}, нота ${p.s.done.length + 1} от ${p.s.degs.length}`;
  // the screen says where the drill stopped, not "choose an exercise"
  $("ldt").textContent = `На пауза · ${shortName(p.d)} · нота ${p.s.done.length + 1} от ${p.s.degs.length}`;
  $("ldn").textContent = degName(p.s.degs[p.s.done.length]);
}

/* ---------- the last results, still there after a reload ---------- */
interface ShownRes {
  id: string;
  at: number;
  cards: string;
  reward: string;
  msg: string;
  ok: boolean;
  res: StepResult[];
}
function keepRes(d: Drill): void {
  const m = $("ldmsg");
  LS.set("ladres", { id: d.id, at: Date.now(), cards: $("ldcards").innerHTML, reward: $("ldreward").innerHTML, msg: m.textContent || "", ok: m.classList.contains("ok"), res: lastRes } satisfies ShownRes);
}
function dropRes(): void {
  $("ldres").classList.add("hide");
  LS.set("ladres", null);
}
function restoreRes(): void {
  const r = LS.get<ShownRes | null>("ladres", null);
  if (!r || typeof r.cards !== "string" || !Array.isArray(r.res) || !(Date.now() - r.at < KEEP_MS)) return;
  $("ldcards").innerHTML = r.cards;
  $("ldreward").innerHTML = typeof r.reward === "string" ? r.reward : "";
  lastRes = r.res;
  $("ldres").classList.remove("hide");
  if (r.msg) msg(r.msg, "ldmsg", r.ok);
}

export function renderLadder(): void {
  showResume();
  const review = due("voice");
  const weak = new Set(review.length ? review : weakDegrees());
  const saved = readSaved();
  $("drills").innerHTML = DRILLS.map((d) => {
    let extra = d.id === "weak" && weak.size ? `<span class="badge">${[...weak].slice(0, 2).map(degName).join(", ")}</span>` : "";
    if (d.id === "low" && PROG.low != null) extra += `<span class="badge">рекорд ${esc(degName(PROG.low))}</span>`;
    if (bestText("lad:" + d.id)) extra += `<span class="badge st">${bestText("lad:" + d.id)}</span>`;
    const again = !!saved[d.id] && !!drillOf(saved[d.id]);
    const guidance = d.id === "weak" && review.length
      ? "Подходи към всяка нота от различни посоки. Уцели я от първия път, за да удължиш времето до следващия преговор."
      : d.t;
    return `<div class="drill"><b>${esc(d.n)}${extra}</b><p>${esc(guidance)}</p><button data-drill="${d.id}" class="pri"${again ? ' title="Започва отначало. Запазеното досега се губи."' : ""}>${again ? "↺ Отначало" : "● Започни"}</button></div>`;
  }).join("");
  $("ldtab").innerHTML = UP.map((d) => {
    const s = LADDER[d];
    if (!s || !s.n) return `<tr><td class="tl">${esc(degName(d))}</td><td>0</td><td>—</td><td>—</td><td>—</td><td class="tl" style="color:var(--mut)">още не е мерена</td></tr>`;
    const m = mean(s.first);
    const sd = sdev(s.first);
    const octp = s.oct / s.n;
    let v: [string, string];
    if (octp > 0.25) v = ["често в друга октава", "r"];
    else if (s.first.length < 3) v = ["малко опити", ""];
    else if (Math.abs(m) <= S.ptol && sd <= S.ptol) v = ["знаеш я", "g"];
    else if (sd <= S.ptol * 1.2) v = [m > 0 ? "постоянно високо" : "постоянно ниско", "y"];
    else v = ["несигурна", "r"];
    return `<tr><td class="tl">${esc(degName(d))}</td><td>${s.n}</td><td class="${Math.abs(m) <= S.ptol ? "g" : "y"}">${s.first.length ? signed(m, " ц") : "—"}</td><td>${s.first.length > 1 ? "±" + Math.round(sd) + " ц" : "—"}</td><td class="${s.oct ? "r" : ""}">${s.oct}</td><td class="tl ${v[1]}">${v[0]}</td></tr>`;
  }).join("");
  if (!run) view(null, null);
}

let starting = false;

async function start(d: Drill, from?: LadSave): Promise<void> {
  if (run || starting) return;
  colours();
  msg("", "ldmsg");
  ctx(true);
  starting = true;
  let ok = false;
  try {
    ok = await mic.start(micOpts(d.lo - 2, d.hi + 2));
  } catch (e) {
    trackMic("ladder", e);
    msg(MIC_MSG, "ldmsg");
  } finally {
    starting = false;
  }
  // a refused microphone, or the tab was left while the permission prompt was open
  if (!ok) return;
  mic.onLost = () => {
    if (!run) return;
    run.step.stop(true);
    msg(MIC_LOST, "ldmsg");
  };
  if (!from) forgetProgress(d.id);
  dropRes();
  $("ldresume").classList.add("hide");
  $("drills").classList.add("hide");
  $("ldstop").classList.remove("hide");
  $("ldskip").classList.remove("hide");
  const degs = from ? from.degs : d.degs();
  let lastHint = 0;
  const step = new StepRunner({
    degs,
    guide: d.guide,
    sustain: d.sustain,
    holdSec: d.holdSec,
    prior: from?.done,
    onNote: (i, deg) => {
      $("ldn").textContent = degName(deg);
      $("ldt").textContent = `${d.n.replace(/^\d+\.\s*/, "")} · нота ${i + 1} от ${degs.length}`;
      $("ldo").textContent = octaveLabel(deg);
    },
    onTick: (t) => {
      setLevel($("ldlvl"), t.level);
      const h = t.listening ? null : liveHint(t.cents, t.deg);
      setNeedle($("ldndl"), h ? h.needle : null);
      const now = performance.now();
      if (now - lastHint > 100) {
        lastHint = now;
        const dots = "●".repeat(Math.max(1, Math.ceil(t.hold * 5))) + "○".repeat(5 - Math.max(1, Math.ceil(t.hold * 5)));
        $("ldh").innerHTML = t.stalled ? "не идва звук от микрофона… докосни екрана" : t.listening ? "слушай…" : t.sustaining ? "дръж равно " + dots : h && h.cls === "g" ? "дръж… " + dots : h ? h.text : "&nbsp;";
        $("ldh").className = "h " + (t.stalled ? "r" : t.sustaining ? "g" : h ? h.cls : "");
      }
      view(t.deg, t.cents, d);
    },
    onResult: (r) => {
      if (!r.skipped && r.deg >= 0 && r.deg <= 7) addLadder(r.deg, r.first, r.octave !== 0);
      saveProgress();
    },
    onDone: (res, aborted) => {
      const paused = !!run?.paused;
      run = null;
      focusEnd("lad");
      // a finished drill is not offered again; a stopped one can be continued
      if (!aborted) forgetProgress(d.id);
      $("drills").classList.remove("hide");
      $("ldstop").classList.add("hide");
      $("ldskip").classList.add("hide");
      $("ldt").textContent = paused ? "На пауза" : aborted ? "Спряно" : "Готово";
      $("ldn").textContent = "—";
      $("ldh").innerHTML = "&nbsp;";
      $("ldo").innerHTML = "&nbsp;";
      setNeedle($("ldndl"), null);
      $("ldlvl").style.transform = "scaleX(0)";
      renderLadder();
      if (paused && savedProgress()) msg("Спряно, защото излезе от страницата. Продължаваш оттам, където беше, с бутона „▶ Продължи“.", "ldmsg");
      else if (res.some((r) => !r.skipped)) {
        results(res, d, aborted);
        keepRes(d);
      }
    },
  });
  run = { step, d };
  saveProgress();
  step.start();
}

let lastRes: StepResult[] = [];

/** Play the worst first landings as they were sung, each followed by the right note. */
function compare(): void {
  const bad = lastRes
    .filter((r) => !r.skipped && r.first != null && (r.octave || Math.abs(r.first) > S.ptol))
    .sort((a, b) => Math.abs(b.first as number) + 300 * Math.abs(b.octave) - (Math.abs(a.first as number) + 300 * Math.abs(a.octave)))
    .slice(0, 4);
  if (!bad.length) {
    msg("Нямаше нота, която да кацне встрани: няма какво да се сравнява.", "ldmsg", true);
    return;
  }
  hush();
  const a = ctx(true);
  let t = a.currentTime + 0.1;
  for (const r of bad) {
    const right = hzOfDeg(r.deg, S.ni, S.steps);
    tone(right * 2 ** (((r.first as number) + 1200 * r.octave) / 1200), t, 0.9, 0.11);
    tone(right, t + 1.05, 1.1, 0.11);
    t += 2.6;
  }
  msg("Свири: " + bad.map((r) => degName(r.deg) + " (твоето, после вярното)").join(", ") + ".", "ldmsg", true);
}

function results(res: StepResult[], d: Drill, aborted: boolean): void {
  lastRes = res;
  const ok = res.filter((r) => !r.skipped && r.first != null);
  if (!ok.length) return;
  const inOct = ok.filter((r) => !r.octave);
  const direct = inOct.filter((r) => Math.abs(r.first as number) <= S.ptol).length;
  const octs = ok.length - inOct.length;
  track("ladder", {
    id: d.id,
    notes: res.length,
    sung: ok.length,
    direct,
    octave: octs,
    sec: Math.round(mean(ok.map((r) => r.time)) * 10) / 10,
    // missed landings: [degree, degree sung, cents off, octave]
    miss: ok.filter((r) => r.octave || Math.abs(r.first as number) > S.ptol).slice(0, 16).map((r) => [r.deg, r.sungDeg, Math.round(r.first as number), r.octave]),
    wobble: ok.some((r) => r.wobble != null) ? Math.round(mean(ok.filter((r) => r.wobble != null).map((r) => r.wobble as number))) : null,
    drift: ok.some((r) => r.drift != null) ? Math.round(mean(ok.filter((r) => r.drift != null).map((r) => r.drift as number))) : null,
  });
  const cards: [string, string, string][] = [
    [direct + " от " + res.length, "Уцелени от първия път", direct >= 0.8 * res.length ? "g" : direct >= 0.5 * res.length ? "y" : "r"],
    [String(octs), octs ? "Започнати в грешна октава" : "Без грешки в октавата", octs ? "r" : "g"],
    [mean(ok.map((r) => r.time)).toFixed(1) + " s", "Средно време до точен тон", ""],
  ];
  const held = ok.filter((r) => r.wobble != null);
  if (held.length) {
    const w = mean(held.map((r) => r.wobble as number));
    const dr = mean(held.map((r) => r.drift as number));
    cards.push(
      ["±" + Math.round(w) + " ц", w <= 12 ? "Тонът стои равно" : "Тонът трепери (цел: под ±12 ц)", w <= 12 ? "g" : w <= 22 ? "y" : "r"],
      [signed(dr, " ц"), Math.abs(dr) <= 15 ? "Не пада и не се качва" : dr < 0 ? "Пада към края (цел: под 15 ц)" : "Качва се към края (цел: под 15 ц)", Math.abs(dr) <= 15 ? "g" : Math.abs(dr) <= 30 ? "y" : "r"],
    );
  }
  // name the worst notes
  const by: Record<number, number[]> = {};
  for (const r of inOct) (by[mod7(r.deg)] = by[mod7(r.deg)] || []).push(r.first as number);
  const worst = Object.keys(by)
    .map(Number)
    .map((k) => ({ k, m: mean(by[k]), a: mean(by[k].map(Math.abs)) }))
    .filter((x) => x.a > S.ptol)
    .sort((a, b) => b.a - a.a)
    .slice(0, 3);
  if (worst.length) cards.push([worst.map((x) => NAMES[x.k] + " " + signed(x.m)).join(", "), "Ноти, които кацат встрани (цента)", "y"]);
  $("ldcards").innerHTML = cards.map(([v, l, c]) => `<div class="card"><div class="v ${c}">${esc(v)}</div><div class="l">${esc(l)}</div></div>`).join("");
  if (!aborted) rememberVoice(ok.map(r => ({ deg: r.deg, ok: stepClean(r, S.ptol) })));
  $("ldreward").innerHTML = aborted ? "" : award("lad:" + d.id, scoreSteps(res, S.ptol), { landings: direct }).html;
  renderLadder();
  $("ldres").classList.remove("hide");
  if (aborted) {
    msg("Междинен резултат. Продължи упражнението, за да спечелиш точки.", "ldmsg");
    return;
  }
  if (d.id === "low") {
    const reached = ok.filter((r) => !r.octave).map((r) => r.deg);
    const lowest = reached.length ? Math.min(...reached) : null;
    if (lowest != null && setLow(lowest)) {
      msg(`Нов най-нисък тон: ${degName(lowest)}. Следващия път пробваме ${degName(lowGoal(lowest))}.`, "ldmsg", true);
      return;
    }
    if (lowest != null) {
      msg(`Стигна до ${degName(lowest)}. Не бързай: по-добре чисто и отпуснато, отколкото ниско и насила.`, "ldmsg");
      return;
    }
  }
  const clean = direct === res.length && !octs;
  msg(clean ? "Чисто минаване: всяка нота от първия път." : d.guide ? "Повтори упражнението, докато всички ноти станат от първия път, после мини на следващото." : "Повтори го. Целта е всяка нота да каца точно още от първия път.", "ldmsg", clean);
}

export function stopLadder(): void {
  if (run) run.step.stop(true);
}

/** The page goes to the background: stop the sound and the microphone, keep the progress. */
export function pauseLadder(): void {
  if (!run) return;
  run.paused = true;
  run.step.stop(true);
}

export function initLadder(): void {
  restoreRes();
  $("drills").addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-drill]");
    const d = b && DRILLS.find((x) => x.id === b.dataset.drill);
    if (!d) return;
    focusStart("lad");
    void start(d).finally(() => {
      if (!run) focusEnd("lad");
    });
  });
  $("ldstop").onclick = stopLadder;
  $("ldresume").onclick = () => {
    const p = savedProgress();
    if (!p) return;
    focusStart("lad");
    void start(p.d, p.s).finally(() => {
      if (!run) focusEnd("lad");
    });
  };
  $("ldison").onclick = toggleIson;
  $("ldskip").onclick = () => run?.step.skip();
  $("ldcmp").onclick = compare;
  new ResizeObserver(() => {
    if (!run) view(null, null);
  }).observe($("ladcv"));
}
