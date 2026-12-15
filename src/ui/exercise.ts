/**
 * The exercise tab: pick an exercise and sing it
 *   - as a lesson (phrase by phrase, repeated until clean),
 *   - in a loop (the whole exercise again and again, every take scored in percent),
 *   - in time (the whole exercise at once),
 *   - note by note (no time).
 */
import { clearTrace, trace } from "./trace";
import { followPreview, initWarmup, previewExercise, stopWarmup } from "./warmup";
import { icon } from "./icons";
import { mic, MIC_LOST, MIC_MSG } from "../audio/mic";
import { click, ctx, drone, heard, hush, setMuted, tone } from "../audio/synth";
import { Coach, COACH_DEFAULT, type CoachSnap } from "../core/coach";
import { EXERCISES, type Exercise } from "../core/exercises";
import { martGlyph, measureAt, MODS, neume, noteIndexAt, parse, SIGNS, type Parsed } from "../core/notation";
import { phrases, type Phrase } from "../core/phrases";
import { PitchEngine } from "../core/pitch/engine";
import { centsOf, degCents, degName, hzOfDeg, mod7, NAMES } from "../core/scale";
import { align, judge, scoreNotes, type Frame, type NoteResult } from "../core/scoring";
import { focusEnd, focusStart } from "./focus";
import { $, COL, colours, esc, fit, FONT, mean, median, msg, pop, sdev, setHtml, setText, signed } from "./dom";
import { drawHand, drawLadder, placeLabels } from "./draw";
import { liveHint, setLevel, setNeedle } from "./feedback";
import { stepClean } from "../core/review";
import { rememberVoice, addHist, CUSTOM, HIST, LS, micOpts, S, save } from "./state";
import { accuracy, score, scoreLesson, scoreSteps, scoreTake, trend, type Score } from "../core/game";
import { award, bestText } from "./game";
import { StepRunner, type StepResult } from "./step";
import { addTake } from "./takes";
import { track, trackMic } from "./telemetry";
import { takeSummary } from "../core/telemetry";
import { KEEP_MS, newest, readSlots, validStepSave, type StepSave } from "../core/progress";

interface Take {
  b0: number;
  b1: number;
  k0: number;
  k1: number;
  bpm: number;
  guide: boolean;
  met: "all" | "fade" | "none";
  mic: boolean;
  /** Play the first note before the count-in. */
  cue: boolean;
  countIn: boolean;
  /** Beats of count-in, when not the default (two short measures or one long one). */
  count?: number;
}
interface Sched {
  start: number;
  end: number;
  spb: number;
  L0: number;
  /** Beats of count-in. */
  count: number;
}
interface Run {
  kind: "time" | "listen" | "step" | "coach" | "loop";
  raf: number;
  timer: number;
  take?: { tk: Take; sc: Sched };
  step?: StepRunner;
  coach?: Coach;
  silent?: number;
  demoNext?: boolean;
  tries?: number;
  /** Accuracy of every scored take, in percent: per phrase in a lesson (-1 = the final run), or of the loop. */
  pcts?: Map<number, number[]>;
}

let cur: Exercise = EXERCISES[0];
let P: Parsed = parse(cur.s);
let PH: Phrase[] = phrases(P);
let last: (NoteResult | null)[] | null = null;
let frames: Frame[] = [];
let viewSpb = 60 / S.bpm;
let curItem = -1;
let run: Run | null = null;

const hz = (d: number): number => hzOfDeg(d, S.ni, S.steps);
export const allEx = (): Exercise[] => EXERCISES.concat(CUSTOM.map((c) => ({ ...c, custom: true })));
export const exerciseBusy = (): boolean => !!run;
export const currentExercise = (): Exercise => cur;

/* ---------- picking ---------- */
export function fillPick(): void {
  const sel = $<HTMLSelectElement>("pick");
  const v = sel.value || LS.get("last", "");
  sel.innerHTML = allEx()
    .map((e) => `<option value="${esc(e.id)}">${esc(e.n)}${e.custom ? " (собствено)" : ""}${bestText("ex:" + e.id) ? " " + bestText("ex:" + e.id) : ""}</option>`)
    .join("");
  if (allEx().some((e) => e.id === v)) sel.value = v;
}

/** Stop whatever runs, including a start still waiting for the microphone. */
function halt(): void {
  stopWarmup();
  if (run) stop(true);
  else if (starting) mic.stop();
}

export function select(): void {
  halt();
  cur = allEx().find((e) => e.id === $<HTMLSelectElement>("pick").value) || EXERCISES[0];
  LS.set("last", cur.id);
  const list = allEx();
  const index = list.findIndex(x => x.id === cur.id);
  $("exnum").textContent = `Упражнение ${String(index + 1).padStart(2, "0")} от ${list.length}`;
  $("extitle").textContent = cur.n;
  $("exfst").textContent = cur.n;
  P = parse(cur.s);
  PH = phrases(P);
  last = null;
  frames = [];
  $("res").classList.add("hide");
  $("coach").classList.add("hide");
  const lens = [...new Set(P.measures.map((x) => Math.round(x)))].sort().join(" и ");
  $("exinfo").textContent = `${P.notes.length} ноти · ${Math.round(P.total * 10) / 10} удара · Тактове по ${lens} · ${PH.length} ${PH.length === 1 ? "ред" : "реда"} за урока` + (P.errs.length ? " ⚠ " + P.errs.join("; ") : "");
  $("tip").textContent = cur.info || "Докосни невма, за да чуеш как звучи и да видиш как се изпълнява.";
  renderSheet();
  restoreRes();
  idle();
  renderHist();
}

function ladRange(): [number, number] {
  const d = P.notes.map((n) => n.deg);
  return d.length ? [Math.min(...d) - 1, Math.max(...d) + 1] : [-1, 8];
}

export function idle(): void {
  curItem = -1;
  showResume();
  const first = P.notes[0];
  $("nowt").textContent = "Начален тон";
  $("method").textContent = {
    step: "Задръж всяка нота, докато светне в зелено.",
    coach: `Изпей всеки ред чисто ${S.passes === 1 ? "веднъж" : S.passes + " пъти поред"}, после изпей цялото упражнение.`,
    loop: "Пей в цикъл и следи как се променя точността ти с всеки опит.",
    time: "След отброяването изпей цялото упражнение в такт.",
  }[S.mode];
  $("nown").textContent = first ? degName(first.deg) : "—";
  $("nowh").textContent = first ? hz(first.deg).toFixed(1) + " Hz" : "";
  $("nowh").className = "h";
  $("ndl").style.opacity = "0";
  $("lvl").style.transform = "scaleX(0)";
  drawHand($<HTMLCanvasElement>("hand"), P.measures[0] || 2, null, false);
  viewSpb = last ? viewSpb : 60 / S.bpm;
  drawRoll(null);
  const [lo, hi] = ladRange();
  drawLadder($<HTMLCanvasElement>("exlad"), { lo, hi, steps: S.steps, tol: S.ptol, target: null, voice: null });
}

/* ---------- the sheet of neumes ---------- */
function renderSheet(): void {
  $("sheet").innerHTML = P.items
    .map((it, i) => {
      if (it.type === "bar") return `<span class="bar" data-i="${i}">${it.next && Math.round(it.next) !== 2 ? `<b>${Math.round(it.next)}</b>` : ""}</span>`;
      if (it.type === "mart") return `<span class="mt${it.ok ? "" : " bad"}" data-i="${i}" title="Мартирия"><span class="nm">${martGlyph(it.deg)}</span><span class="nn">${esc(degName(it.deg))}</span></span>`;
      return `<span class="sg" tabindex="0" role="button" aria-label="${esc(SIGNS[it.key].n + " · " + it.notes.map(k => degName(P.notes[k].deg)).join(", "))}" data-i="${i}" id="sg${i}"><span class="nm">${neume(it.key, it.mods)}</span><span class="nn">${S.names ? esc(it.notes.map((k) => degName(P.notes[k].deg)).join("·")) : ""}</span><span class="dots">${it.notes.map((k) => `<i id="d${k}"></i>`).join("")}</span></span>`;
    })
    .join("");
  if (last) paintDots();
}

function dotCol(r: NoteResult | null | undefined): string {
  if (!r || r.status === "missing") return COL.line;
  return r.status === "ok" ? COL.ok : r.status === "near" ? COL.warn : COL.red;
}

function paintDots(): void {
  if (!last) return;
  last.forEach((r, k) => {
    const el = $("d" + k);
    if (el) el.style.background = dotCol(r);
  });
}

/** Dim everything outside notes [k0,k1) and outline the notes listed in `bad`. */
function focusPhrase(k0: number, k1: number, bad: number[] = []): void {
  const i0 = P.notes[k0]?.item ?? 0;
  const i1 = k1 < P.notes.length ? P.notes[k1].item : P.items.length;
  const badItems = new Set(bad.map((k) => P.notes[k].item));
  $("sheet")
    .querySelectorAll<HTMLElement>("[data-i]")
    .forEach((el) => {
      const i = +(el.dataset.i as string);
      el.classList.toggle("dim", i < i0 - 1 || i >= i1);
      el.classList.toggle("badn", badItems.has(i));
    });
}
const unfocus = (): void =>
  $("sheet")
    .querySelectorAll<HTMLElement>("[data-i]")
    .forEach((el) => el.classList.remove("dim", "badn"));

function setCur(i: number): void {
  if (i === curItem) return;
  $("sg" + curItem)?.classList.remove("cur");
  curItem = i;
  const el = $("sg" + i);
  if (!el) return;
  el.classList.add("cur");
  const sh = $("sheet");
  const top = el.offsetTop;
  const spare = sh.clientHeight - el.offsetHeight;
  if (top < sh.scrollTop || top > sh.scrollTop + spare) {
    // glide to the next line instead of jumping, unless the singer asked for less motion
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    sh.scrollTo({ top: Math.max(0, top - Math.max(0, spare / 2)), behavior: calm ? "auto" : "smooth" });
  }
}

/* ---------- the roll: targets and the traced voice ---------- */
function drawRoll(t: number | null, win?: { b0: number; b1: number }): void {
  const cv = $<HTMLCanvasElement>("roll");
  const [g, W, H] = fit(cv);
  g.clearRect(0, 0, W, H);
  if (!P.notes.length) return;
  const spb = viewSpb;
  const [lo, hi] = ladRange();
  const cLo = degCents(lo, S.steps);
  const cHi = degCents(hi, S.steps);
  const pad = 34;
  const Y = (c: number) => H - 12 - ((c - cLo) / (cHi - cLo)) * (H - 24);
  const B0 = win ? win.b0 : 0;
  const B1 = win ? win.b1 : P.total;
  const T0 = B0 * spb;
  const total = (B1 - B0) * spb;
  let t0 = T0;
  let span = total;
  if (t != null) {
    span = Math.min(total, (W < 500 ? 7 : 11) * spb);
    t0 = Math.min(Math.max(T0 - 1.5 * spb, t - span * 0.3), Math.max(T0, T0 + total - span));
  }
  const X = (x: number) => pad + ((x - t0) / span) * (W - pad - 6);
  g.font = "12px " + FONT;
  g.textAlign = "left";
  g.textBaseline = "alphabetic";
  const rungs: { d: number; y: number; pri: number }[] = [];
  for (let d = lo; d <= hi; d++) {
    const y = Y(degCents(d, S.steps));
    g.strokeStyle = mod7(d) === 0 ? COL.gold : COL.line;
    g.lineWidth = mod7(d) === 0 ? 1.5 : 1;
    g.beginPath();
    g.moveTo(pad, y);
    g.lineTo(W, y);
    g.stroke();
    rungs.push({ d, y, pri: mod7(d) === 0 ? 1 : 0 });
  }
  g.fillStyle = COL.mut;
  const shown = placeLabels(rungs, 12);
  rungs.forEach((r, i) => shown[i] && g.fillText(degName(r.d), 2, r.y + 4));
  g.save();
  g.beginPath();
  g.rect(pad, 0, W - pad, H);
  g.clip();
  const downs = new Set(P.down.map((x) => Math.round(x * 100)));
  for (let b = Math.max(0, Math.floor(t0 / spb)); b <= Math.min(Math.ceil(P.total), Math.ceil((t0 + span) / spb)); b++) {
    const x = X(b * spb);
    const dn = downs.has(b * 100);
    g.strokeStyle = dn ? COL.gold : COL.line;
    g.globalAlpha = dn ? 0.42 : 0.6;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x, 4);
    g.lineTo(x, H - 4);
    g.stroke();
  }
  g.globalAlpha = 1;
  const bh = Math.max(6, ((H - 24) / (hi - lo)) * 0.46);
  P.notes.forEach((n, k) => {
    const a = n.t * spb;
    const b = (n.t + n.beats) * spb;
    if (b < t0 || a > t0 + span) return;
    const r = last && last[k];
    const y = Y(degCents(n.deg, S.steps));
    g.fillStyle = r ? dotCol(r) : COL.gold;
    g.globalAlpha = r ? 0.5 : 0.66;
    g.beginPath();
    g.roundRect(X(a) + 1.5, y - bh / 2, Math.max(3, X(b) - X(a) - 3), bh, 4);
    g.fill();
    g.globalAlpha = 1;
    if (r && r.on != null) {
      const xo = X(a + r.on);
      g.strokeStyle = r.tok ? COL.ok : COL.warn;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(xo, y - bh);
      g.lineTo(xo, y + bh);
      g.stroke();
    }
  });
  g.lineWidth = 2.6;
  g.lineJoin = "round";
  g.lineCap = "round";
  let pv: Frame | null = null;
  let i0 = 0;
  if (frames.length) {
    let l = 0;
    let h2 = frames.length;
    while (l < h2) {
      const m = (l + h2) >> 1;
      if (frames[m].t < t0 - 0.2) l = m + 1;
      else h2 = m;
    }
    i0 = l;
  }
  for (let i = i0; i < frames.length; i++) {
    const f = frames[i];
    if (f.t > t0 + span) break;
    if (f.c == null) {
      pv = null;
      continue;
    }
    if (pv && pv.c != null && f.t - pv.t < 0.09 && Math.abs(f.c - pv.c) < 400) {
      const k = noteIndexAt(P, f.t / spb);
      const e = k >= 0 ? Math.abs(f.c - degCents(P.notes[k].deg, S.steps)) : 99;
      g.strokeStyle = e <= S.ptol ? COL.ok : e <= 2 * S.ptol ? COL.warn : COL.red;
      g.beginPath();
      g.moveTo(X(pv.t), Math.max(2, Math.min(H - 2, Y(pv.c))));
      g.lineTo(X(f.t), Math.max(2, Math.min(H - 2, Y(f.c))));
      g.stroke();
    }
    pv = f;
  }
  if (t != null) {
    const x = X(t);
    g.strokeStyle = COL.red;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, H);
    g.stroke();
  }
  g.restore();
}

/* ---------- one take: schedule the sound, follow it on screen ---------- */
function schedule(tk: Take): Sched {
  const a = ctx();
  const spb = 60 / tk.bpm;
  const L0 = Math.max(1, Math.round(measureAt(P, tk.b0).len));
  const count = tk.countIn ? (tk.count ?? (L0 <= 2 ? L0 * 2 : L0)) : 0;
  const begin = a.currentTime + 0.35;
  let t0 = begin;
  if (tk.cue) {
    tone(hz(P.notes[tk.k0].deg), t0, 0.7, 0.12);
    t0 += 0.95;
  }
  const start = t0 + count * spb;
  for (let b = 0; b < count; b++) click(t0 + b * spb, b % L0 === 0 ? 2 : 1);
  const downs = new Set(P.down.map((x) => Math.round(x * 100)));
  let fadeAt = Infinity;
  if (tk.met === "fade") {
    const i0 = P.meas.findIndex((m) => m.start >= tk.b0 - 1e-6);
    fadeAt = P.meas[i0 + 2] ? P.meas[i0 + 2].start : tk.b1;
  }
  if (tk.met === "none") fadeAt = tk.b0;
  for (let b = Math.ceil(tk.b0 - 1e-6); b < tk.b1 - 0.01; b++) {
    if (b < fadeAt) click(start + (b - tk.b0) * spb, downs.has(b * 100) ? 2 : 1);
  }
  if (tk.guide) {
    for (let k = tk.k0; k < tk.k1; k++) {
      const n = P.notes[k];
      tone(hz(n.deg), start + (n.t - tk.b0) * spb, n.beats * spb - 0.03, 0.1);
    }
  }
  const end = start + (tk.b1 - tk.b0) * spb;
  drone(S.ni, begin, end - begin + 0.3, 0.045);
  return { start, end, spb, L0, count };
}

function playTake(tk: Take, onEnd: () => void): void {
  if (!run) return;
  const sc = schedule(tk);
  clearTrace();
  viewSpb = sc.spb;
  if (tk.mic || run.kind === "listen") frames = [];
  const me = { tk, sc };
  run.take = me;
  const win = tk.b1 - tk.b0 < P.total - 0.01 ? { b0: tk.b0, b1: tk.b1 } : undefined;
  const [lo, hi] = ladRange();
  let lastHint = 0;
  const loop = (ts: number): void => {
    if (!run || run.take !== me) return;
    const tn = heard(ts);
    const b = tk.b0 + (tn - sc.start) / sc.spb;
    let voice: number | null = null;
    let target: number | null = null;
    let voiceTarget: number | undefined;
    if (b >= tk.b0 && b < tk.b1) target = P.notes[Math.max(tk.k0, noteIndexAt(P, b))].deg;
    if (tk.mic || run.kind === "listen") {
      const f = mic.latest;
      setLevel($("lvl"), f ? f.rms : 0);
      if (f) {
        const bf = tk.b0 + (f.t - sc.start) / sc.spb;
        voice = f.hz > 0 ? centsOf(f.hz, S.ni) : null;
        const k = bf >= tk.b0 && bf < tk.b1 ? noteIndexAt(P, bf) : -1;
        const h = k >= 0 ? liveHint(voice, P.notes[k].deg) : liveHint(null, 0);
        setNeedle($("ndl"), h.needle);
        // The score moves on the output clock. Match the dot and hint to
        // the note actually sounding when this microphone sample was taken.
        voiceTarget = P.notes[k >= 0 ? k : bf >= tk.b1 ? tk.k1 - 1 : tk.k0].deg;
        trace(f.t, degCents(voiceTarget, S.steps), k >= 0 ? voice : null);
        if (ts - lastHint > 120 || $("nowh").className !== "h " + h.cls) {
          lastHint = ts;
          setHtml($("nowh"), h.text, "h " + h.cls);
        }
      }
    }
    if (b < tk.b0) {
      const cb = (((b - tk.b0) % sc.L0) + sc.L0) % sc.L0;
      const counting = tk.countIn && tn >= sc.start - sc.count * sc.spb;
      setText($("nowt"), counting ? "Отброяване" : tk.cue ? "Чуй началния тон" : "Приготви се");
      setText($("nown"), counting ? String(Math.floor(cb) + 1) : degName(P.notes[tk.k0].deg));
      setCur(-1);
      drawHand($<HTMLCanvasElement>("hand"), sc.L0, cb, true);
      target = P.notes[tk.k0].deg;
    } else if (b < tk.b1) {
      const m = measureAt(P, b);
      const n = P.notes[Math.max(tk.k0, noteIndexAt(P, b))];
      const it = P.items[n.item];
      setText($("nowt"), `${tk.mic ? "" : "Слушай · "}Удар ${Math.floor(b - m.start) + 1} от ${Math.round(m.len)}${it.type === "sign" ? " · " + SIGNS[it.key].n : ""}`);
      setText($("nown"), degName(n.deg));
      setCur(n.item);
      drawHand($<HTMLCanvasElement>("hand"), m.len, b - m.start, true);
    }
    drawRoll(b * sc.spb, win);
    drawLadder($<HTMLCanvasElement>("exlad"), { lo, hi, steps: S.steps, tol: S.ptol, target, voice, voiceTarget });
    if (tn > sc.end + 0.35) {
      run.take = undefined;
      onEnd();
      return;
    }
    run.raf = requestAnimationFrame(loop);
  };
  run.raf = requestAnimationFrame(loop);
}

/** Collect the settled pitch of the take that is being sung. */
function listen(): void {
  mic.onSettled = (f) => {
    const tk = run?.take;
    if (!tk || (!tk.tk.mic && run?.kind !== "listen")) return;
    const t = f.t - tk.sc.start;
    if (t < -1.5 || t > tk.sc.end - tk.sc.start + 0.5) return;
    frames.push({ t: tk.tk.b0 * tk.sc.spb + t, c: f.hz > 0 ? centsOf(f.hz, S.ni) : null, r: f.rms });
  };
}

const scoreCfg = () => ({ spb: viewSpb, steps: S.steps, ptol: S.ptol, ttol: S.ttol });
const judgeCfg = () => ({ ptol: S.ptol, strict: S.strict, hold: cur.hold });

/** Keep the take just scored, so that it can be opened, zoomed and exported later. */
function record(mode: string, k0: number, k1: number, res: NoteResult[], pct: number | null): void {
  if (mode !== "запис") rememberVoice(res.filter(r => r.perr != null).map(r => ({
    deg: r.deg, ok: r.status === "ok" && Math.abs(r.drift ?? 0) <= 15 && (r.wobble ?? 0) <= 12,
  })));
  track("take", { ex: cur.id, mode, pct: pct == null ? null : Math.round(pct), bpm: Math.round(60 / viewSpb), k0, k1, hp: S.hp, ...takeSummary(res) });
  void addTake({
    id: cur.id,
    name: cur.n,
    mode,
    at: Date.now(),
    bpm: Math.round(60 / viewSpb),
    spb: viewSpb,
    ni: S.ni,
    steps: [...S.steps],
    ptol: S.ptol,
    ttol: S.ttol,
    k0,
    k1,
    notes: P.notes.map((n) => ({ deg: n.deg, t: n.t, beats: n.beats })),
    frames: frames.slice(),
    res,
    pct,
  });
}

function setBusy(label: string): void {
  clearTrace();
  $("t-ex").classList.toggle("tracing", mic.running);
  $("t-ex").classList.add("performing");
  $("nowh").textContent = "";
  $("go").textContent = label;
  $("go").classList.remove("pri");
  $("resume").classList.add("hide");
  $<HTMLButtonElement>("listen").disabled = true;
}

/** A start is waiting for the microphone: further clicks on "Пей" are ignored meanwhile. */
let starting = false;

async function startMic(): Promise<boolean> {
  stopWarmup();
  if (starting || run) return false;
  msg("");
  colours();
  const [lo, hi] = ladRange();
  starting = true;
  const label = $("go").innerHTML;
  $("go").textContent = "… микрофонът";
  $<HTMLButtonElement>("go").disabled = true;
  let ok = false;
  try {
    ok = await mic.start(micOpts(lo - 2, hi + 2));
  } catch (e) {
    trackMic("ex", e);
    msg(MIC_MSG);
  } finally {
    starting = false;
    $("go").innerHTML = label;
    $<HTMLButtonElement>("go").disabled = false;
  }
  // the microphone can disappear in the middle (unplugged, another app took it)
  if (ok)
    mic.onLost = () => {
      if (!run) return;
      stop(true);
      msg(MIC_LOST);
    };
  return ok;
}

/* ---------- in time, the whole exercise ---------- */
async function startTimed(withMic: boolean): Promise<void> {
  if (withMic) {
    if (!(await startMic())) return;
    last = null;
    dropRes();
    renderSheet();
    listen();
  } else {
    msg("");
    colours();
    ctx(true);
    last = null;
    renderSheet();
    if (followPreview()) {
      listen();
      mic.onLost = () => { stop(true); msg(MIC_LOST); };
      msg("Пей заедно с примера без оценка. За да виждаш само своя глас, използвай слушалки.", "msg", true);
    }
  }
  run = { kind: withMic ? "time" : "listen", raf: 0, timer: 0 };
  setBusy("■ Спри");
  const tk: Take = { b0: 0, b1: P.total, k0: 0, k1: P.notes.length, bpm: S.bpm, guide: withMic ? S.guide : true, met: withMic ? S.met : "all", mic: withMic, cue: withMic && S.cue, countIn: true };
  playTake(tk, () => {
    const scored = withMic;
    if (scored) {
      last = scoreNotes(frames, P.notes, scoreCfg());
      paintDots();
      if (last.some((r) => r && r.status !== "missing")) record("в такт", 0, P.notes.length, last as NoteResult[], accuracy(last as NoteResult[], S.ptol).pct);
    }
    stop(false);
    if (scored && last) renderResult(last as NoteResult[], "в такт");
  });
}

/* ---------- going on after a reload, or after the page was in the background ---------- */
/** A lesson or loop in progress, saved after every take; note by note, after every note. */
interface Saved {
  id: string;
  kind: "coach" | "loop" | "step";
  at: number;
  coach?: CoachSnap;
  step?: StepSave<StepResult>;
  pcts: [number, number[]][];
  tries: number;
}
const coachCfg = () => ({ ...COACH_DEFAULT, passes: S.passes });
/** Every exercise keeps its lesson, loop and note-by-note run apart: starting one never erases another. */
const slotKey = (id: string, kind: string): string => id + "|" + kind;
const readSaved = () => readSlots<Saved>(LS.get<unknown>("resume", null), (v) => (v.id && v.kind ? slotKey(v.id, v.kind) : null));

function saveProgress(): void {
  if (!run || (run.kind !== "coach" && run.kind !== "loop" && run.kind !== "step")) return;
  const at = Date.now();
  const step = run.step ? { degs: [...run.step.degs], done: run.step.done.slice(), at } : undefined;
  const s: Saved = { id: cur.id, kind: run.kind, at, coach: run.coach?.snapshot(), step, pcts: [...(run.pcts || new Map<number, number[]>())], tries: run.tries || 0 };
  LS.set("resume", { ...readSaved(), [slotKey(s.id, s.kind)]: s });
}
/** Forget the saved run of this exercise in one mode (it was finished, or started over). */
function forgetProgress(kind: Saved["kind"]): void {
  const all = readSaved();
  delete all[slotKey(cur.id, kind)];
  LS.set("resume", all);
}

function usable(s: Saved): boolean {
  if (s.id !== cur.id || !Array.isArray(s.pcts)) return false;
  if (s.kind === "coach") return !!Coach.restore(s.coach, PH.length, coachCfg());
  if (s.kind === "loop") return s.pcts.some(([k, l]) => k === -1 && l.length);
  if (s.kind === "step") return validStepSave(s.step, P.notes.map((n) => n.deg));
  return false;
}
/** The saved progress of the exercise that is open: the one of the chosen mode, else the newest. */
function savedProgress(): Saved | null {
  const all = readSaved();
  const mine = all[slotKey(cur.id, S.mode)];
  if (mine && usable(mine)) return mine;
  return newest(all, (_, v) => usable(v))?.[1] || null;
}
/** Saved progress in the chosen mode: "Пей" then starts that mode over. */
function savedInMode(): boolean {
  const s = readSaved()[slotKey(cur.id, S.mode)];
  return !!s && usable(s);
}

function showResume(): void {
  const s = run ? null : savedProgress();
  const b = $("resume");
  b.classList.toggle("hide", !s);
  if (!run && !starting) {
    // going on is what the singer most likely wants: that button is the red one
    $("go").classList.toggle("pri", !s);
    $("go").innerHTML = savedInMode() ? "↺ Отначало" : icon("mic") + "Пей";
    $("go").title = savedInMode() ? "Започва отначало. Запазеното досега се губи." : "";
  }
  if (!s) return;
  if (s.kind === "step") {
    b.textContent = `▶ Продължи нота по нота: нота ${s.step!.done.length + 1} от ${P.notes.length}`;
  } else if (s.kind === "coach") {
    const t = Coach.restore(s.coach, PH.length, coachCfg())!.task();
    b.textContent = "▶ Продължи урока: " + (t.kind === "final" ? "цялото упражнение" : `ред ${t.phrase + 1} от ${PH.length}`);
  } else {
    const n = s.pcts.find(([k]) => k === -1)?.[1].length || 0;
    b.textContent = `▶ Продължи цикъла: ${n} ${n === 1 ? "опит" : "опита"} досега`;
  }
  pausedView(s);
}

/** Not singing, but a run can be continued: the screen shows where it stopped, not a blank start. */
function pausedView(s: Saved): void {
  const pcts = new Map(s.pcts);
  if (s.kind === "step") {
    s.step!.done.forEach(paintStep);
    return;
  }
  if (s.kind === "coach") drawCoach(Coach.restore(s.coach, PH.length, coachCfg())!, pcts);
  else drawLoop(pcts.get(-1) || [], false);
  $("coach").classList.remove("hide");
  $("cv").textContent = "На пауза. Продължаваш оттук с „▶ Продължи“.";
  $("cv").className = "v";
  $("csay").innerHTML = "";
}

/** The page goes to the background: stop the sound and the microphone, keep the progress. */
export function pauseExercise(): void {
  if (!run) return;
  const kind = run.kind;
  stop(true);
  if ((kind === "coach" || kind === "loop" || kind === "step") && savedProgress()) msg("Спряно, защото излезе от страницата. Продължаваш оттам, където беше, с бутона „▶ Продължи“.");
}

/* ---------- the last results, still there after a reload ---------- */
interface ShownRes {
  id: string;
  at: number;
  html: string;
  msg: string;
  ok: boolean;
}
/** Results were just rendered into #res: show them and remember them (with the closing message) for this exercise. */
function showRes(withMsg = false): void {
  $("res").classList.remove("hide");
  const m = $("msg");
  const text = withMsg ? m.textContent || "" : "";
  LS.set("lastres", { id: cur.id, at: Date.now(), html: $("res").innerHTML, msg: text, ok: withMsg && m.classList.contains("ok") } satisfies ShownRes);
}
/** A new run starts: the old results go away, also after a reload. */
function dropRes(): void {
  $("res").classList.add("hide");
  const r = LS.get<ShownRes | null>("lastres", null);
  if (r && r.id === cur.id) LS.set("lastres", null);
}
function restoreRes(): void {
  const r = LS.get<ShownRes | null>("lastres", null);
  if (!r || r.id !== cur.id || typeof r.html !== "string" || !(Date.now() - r.at < KEEP_MS)) return;
  $("res").innerHTML = r.html;
  $("res").classList.remove("hide");
  if (r.msg) msg(r.msg, "msg", r.ok);
}

/* ---------- the lesson ---------- */
const pctCls = (p: number): string => (p >= 90 ? "g" : p >= 75 ? "y" : "r");

/** The percent of every take so far, oldest first, the best one marked. */
function chips(pcts: number[]): string {
  if (!pcts.length) return "";
  const best = Math.max(...pcts);
  const shown = pcts.slice(-16);
  return (
    (pcts.length > shown.length ? "<span>…</span>" : "") +
    shown.map((p, i) => `<b class="${pctCls(p)}${p === best ? " best" : ""}${i === shown.length - 1 ? " last" : ""}" title="Опит ${pcts.length - shown.length + i + 1}">${fmtPct(p)}</b>`).join("")
  );
}
const fmtPct = (p: number): string => Math.round(p) + "%";

/** "Точност 87 % (+9 от предишния) · средно на 8 ц от целта." */
function takeLine(acc: { pct: number; cents: number | null }, before: number | null): string {
  const d = before == null ? null : Math.round(acc.pct - before);
  return (
    `Точност ${fmtPct(acc.pct)}` +
    (d == null ? "" : d === 0 ? " (колкото предишния)" : ` (${d > 0 ? "+" : "−"}${Math.abs(d)} от предишния)`) +
    (acc.cents == null ? "." : ` · средно на ${Math.round(acc.cents)} ц от целта.`)
  );
}

function coachPanel(verdict?: { pass: boolean; text: string; say: string[] }): void {
  const c = run?.coach;
  if (!c) return;
  drawCoach(c, run?.pcts || new Map());
  if (verdict) {
    $("cv").textContent = (verdict.pass ? "✓ " : "✗ ") + verdict.text;
    $("cv").className = "v " + (verdict.pass ? "g" : "r");
    $("csay").innerHTML = verdict.say.map((s) => `<li>${esc(s)}</li>`).join("");
  }
}

/** Where the lesson is: the line, its takes so far, every line done or weak. */
function drawCoach(c: Coach, pcts: Map<number, number[]>): void {
  const key = c.task().kind === "final" ? -1 : c.task().phrase;
  $("cpc").innerHTML = chips(pcts.get(key) || []);
  const t = c.task();
  const done = new Set<number>();
  for (let i = 0; i < PH.length; i++) if (c.attempts[i] > 0 && i !== t.phrase && !c.weak.has(i)) done.add(i);
  $("cst").textContent =
    t.kind === "final"
      ? `Цялото упражнение наведнъж${t.tries ? " · опит " + (t.tries + 1) : ""}`
      : `Ред ${t.phrase + 1} от ${PH.length} · опит ${t.tries + 1} · чисти ${t.streak}/${t.need}${t.tempo < 1 ? " · бавно темпо " + Math.round(S.bpm * t.tempo) : ""}`;
  $("cpr").innerHTML = PH.map((_, i) => `<i class="${c.weak.has(i) ? "weak" : i === t.phrase ? "cur" : done.has(i) || t.kind === "final" ? "done" : ""}"></i>`).join("");
}

function coachTake(): void {
  const c = run?.coach;
  if (!run || !c) return;
  const t = c.task();
  const ph: Phrase = t.kind === "final" ? { k0: 0, k1: P.notes.length, b0: 0, b1: P.total } : PH[t.phrase];
  coachPanel();
  focusPhrase(ph.k0, ph.k1, (last || []).filter((r): r is NoteResult => !!r && r.k >= ph.k0 && r.k < ph.k1 && r.status !== "ok" && r.status !== "near").map((r) => r.k));
  const base: Take = { ...ph, bpm: S.bpm * t.tempo, guide: S.guide || t.guide, met: S.met, mic: true, cue: true, countIn: true };
  const sing = (): void =>
    playTake(base, () => {
      if (!run || !run.coach) return;
      const res = scoreNotes(frames, P.notes, scoreCfg(), ph.k0, ph.k1);
      if (!last) last = new Array(P.notes.length).fill(null);
      for (const r of res) last[r.k] = r;
      paintDots();
      drawRoll(null, t.kind === "final" ? undefined : { b0: ph.b0, b1: ph.b1 });
      // nobody sang: do not count it against the singer
      if (res.every((r) => r.status === "missing")) {
        run.silent = (run.silent || 0) + 1;
        if (run.silent >= 2) {
          stop(true);
          msg("Не те чувам. Провери дали лентата за сила на микрофона мърда, после започни урока пак.");
          return;
        }
        coachPanel({ pass: false, text: "Не те чух. Пей по-близо до микрофона.", say: [] });
        run.timer = window.setTimeout(coachTake, 2200);
        return;
      }
      run.silent = 0;
      run.tries = (run.tries || 0) + 1;
      const acc = accuracy(res, S.ptol);
      record(t.kind === "final" ? "урок, цялото" : `урок, ред ${t.phrase + 1}`, ph.k0, ph.k1, res, acc.pct);
      const key = t.kind === "final" ? -1 : t.phrase;
      const list = run.pcts?.get(key) || [];
      const before = list.length ? list[list.length - 1] : null;
      list.push(acc.pct);
      run.pcts?.set(key, list);
      const v = judge(res, judgeCfg());
      const badPhrases = PH.map((p, i) => (v.bad.some((k) => k >= p.k0 && k < p.k1) ? i : -1)).filter((i) => i >= 0);
      const rep = c.report(v.pass, badPhrases);
      saveProgress();
      focusPhrase(ph.k0, ph.k1, v.bad);
      $("nowt").textContent = (v.pass ? "Чисто" : "Има грешки") + " · точност " + fmtPct(acc.pct);
      $("nowh").innerHTML = v.pass ? "✓" : "✗";
      $("nowh").className = "h " + (v.pass ? "g" : "r");
      setNeedle($("ndl"), null);
      coachPanel({ pass: v.pass, text: takeLine(acc, before) + " " + rep.text, say: v.say });
      if (rep.action === "done") {
        finishCoach(t.kind === "final" ? res : null);
        return;
      }
      run.demoNext = !v.pass && S.demo;
      run.timer = window.setTimeout(coachTake, v.pass ? 1100 : 1800 + 700 * Math.min(3, v.say.length));
    });
  if (run.demoNext) {
    // the teacher sings it first
    run.demoNext = false;
    $("nowt").textContent = "Чуй реда";
    playTake({ ...base, guide: true, mic: false, cue: false, countIn: false, met: "all" }, () => {
      if (run && run.coach) run.timer = window.setTimeout(sing, 350);
    });
  } else sing();
}

async function startCoach(from?: Saved): Promise<void> {
  if (!(await startMic())) return;
  if (!from) forgetProgress("coach");
  const coach = (from && Coach.restore(from.coach, PH.length, coachCfg())) || new Coach(PH.length, coachCfg());
  last = null;
  frames = [];
  dropRes();
  renderSheet();
  listen();
  run = { kind: "coach", raf: 0, timer: 0, coach, tries: from?.tries || 0, pcts: new Map(from?.pcts || []) };
  setBusy("■ Край на урока");
  $("coach").classList.remove("hide");
  $("cv").textContent = "";
  $("csay").innerHTML = "";
  $("cpc").innerHTML = "";
  $("skip").classList.remove("hide");
  $("again").textContent = "Пак този ред";
  $("again").classList.remove("hide");
  if (!S.hp && S.guide) pop("Без слушалки водещият глас и исонът влизат в микрофона. За точна оценка сложи слушалки и включи „Слушалки“.");
  saveProgress();
  coachTake();
}

function finishCoach(finalRes: NoteResult[] | null): void {
  const c = run?.coach;
  if (!c) return;
  const tries = run?.tries || 0;
  const pctsOf = run?.pcts || new Map<number, number[]>();
  const all = [...pctsOf.values()].flat();
  const avg = all.length ? mean(all) : null;
  forgetProgress("coach");
  stop(false);
  const weak = [...c.weak].sort((a, b) => a - b);
  track("lesson", { ex: cur.id, lines: PH.length, tries, weak: weak.map((i) => i + 1), avg: avg == null ? null : Math.round(avg) });
  const first = c.attempts.filter((a) => a <= S.passes).length;
  const cards: [string, string, string][] = [
    [PH.length - weak.length + " от " + PH.length, "Овладени редове", weak.length ? "y" : "g"],
    [String(tries), "Изпълнения общо", ""],
    [first + " от " + PH.length, "Редове без нито една грешка", first === PH.length ? "g" : "y"],
  ];
  if (avg != null) cards.splice(1, 0, [fmtPct(avg), "Средна точност на опитите", pctCls(avg)]);
  if (weak.length) cards.push([weak.map((i) => i + 1).join(", "), "Слаби редове: започни с тях следващия път", "r"]);
  $("cards").innerHTML = cardHtml(cards);
  // half for how the lesson went (repeats, weak lines), half for how close the takes were
  const ls = scoreLesson(c.attempts, S.passes, c.weak);
  reward(avg == null ? ls : score(0.5 * ls.points + 0.5 * avg));
  $("byh").innerHTML = '<tr><th class="tl">Ред</th><th class="tl">Ноти</th><th>Изпълнения</th><th class="tl">Точност по опити</th><th class="tl">Оценка</th></tr>';
  $("by").innerHTML = PH.map((p, i) => {
    const names = P.notes.slice(p.k0, p.k1).map((n) => degName(n.deg));
    const txt = names.length > 9 ? names.slice(0, 4).join(" ") + " … " + names.slice(-3).join(" ") : names.join(" ");
    const a = c.attempts[i];
    const v = c.weak.has(i) ? ["слабо място", "r"] : a <= S.passes ? ["чисто от първия път", "g"] : ["овладяно с повторения", "y"];
    const pl = pctsOf.get(i) || [];
    const pc = pl.length ? pl.map(fmtPct).join(" → ") : "—";
    return `<tr><td class="tl">${i + 1}</td><td class="tl">${esc(txt)}</td><td>${a}</td><td class="tl">${pc}</td><td class="tl ${v[1]}">${v[0]}</td></tr>`;
  }).join("");
  $("bybox").querySelector("h3")!.textContent = "По редове";
  $("worstbox").classList.add("hide");
  $("res").classList.remove("hide");
  const sung = (finalRes || []).filter((r) => r.perr != null);
  addHist(cur.id, {
    d: Date.now(),
    mode: `урок, ${tries} изп.`,
    bpm: S.bpm,
    p: sung.length ? Math.round((100 * sung.filter((r) => r.pok).length) / sung.length) : null,
    pm: sung.length ? Math.round(mean(sung.map((r) => r.perr as number))) : null,
    t: null,
    tm: null,
  });
  renderHist();
  msg(weak.length ? "Урокът свърши. Останаха слаби редове: " + weak.map((i) => i + 1).join(", ") + "." : "Урокът свърши: всички редове са чисти.", "msg", !weak.length);
  showRes(true);
}

/* ---------- in a loop: the whole exercise again and again, every take scored ---------- */
/** Pause between the end of a take and the start of the next one in the loop. */
const LOOP_GAP_MS = 600;
function loopPanel(verdict?: { pass: boolean; text: string; say: string[] }): void {
  drawLoop(run?.pcts?.get(-1) || [], !verdict);
  if (verdict) {
    $("cv").textContent = (verdict.pass ? "✓ " : "✗ ") + verdict.text;
    $("cv").className = "v " + (verdict.pass ? "g" : "r");
    $("csay").innerHTML = verdict.say.map((s) => `<li>${esc(s)}</li>`).join("");
  }
}

/** The loop so far: the take about to be sung (or the last one), best and mean, every percent. */
function drawLoop(ps: number[], upcoming: boolean): void {
  const tr = trend(ps);
  $("cst").textContent =
    `Цикъл · ${upcoming ? "опит " + (ps.length + 1) : ps.length + (ps.length === 1 ? " опит" : " опита")}` +
    (ps.length ? ` · най-добър ${fmtPct(Math.max(...ps))} · среден ${fmtPct(mean(ps))}` : "") +
    (tr == null || Math.abs(tr) < 1 ? "" : tr > 0 ? ` · подобряваш се (+${Math.round(tr)})` : ` · отслабваш (−${Math.round(-tr)}), почини си`);
  $("cpr").innerHTML = "";
  $("cpc").innerHTML = chips(ps);
}

function loopTake(): void {
  if (!run || run.kind !== "loop") return;
  loopPanel();
  unfocus();
  // after the first take: one measure of count-in instead of two
  const again = (run.pcts?.get(-1)?.length || 0) > 0;
  const L0 = Math.max(1, Math.round(measureAt(P, 0).len));
  const tk: Take = { b0: 0, b1: P.total, k0: 0, k1: P.notes.length, bpm: S.bpm, guide: S.guide, met: S.met, mic: true, cue: true, countIn: true, count: again ? L0 : undefined };
  playTake(tk, () => {
    if (!run || run.kind !== "loop") return;
    const res = scoreNotes(frames, P.notes, scoreCfg());
    last = res;
    paintDots();
    drawRoll(null);
    if (res.every((r) => r.status === "missing")) {
      run.silent = (run.silent || 0) + 1;
      if (run.silent >= 2) {
        finishLoop();
        msg("Не те чувам. Провери дали лентата за сила на микрофона мърда, после започни пак.");
        return;
      }
      loopPanel({ pass: false, text: "Не те чух. Пей по-близо до микрофона.", say: [] });
      run.timer = window.setTimeout(loopTake, 2200);
      return;
    }
    run.silent = 0;
    run.tries = (run.tries || 0) + 1;
    const acc = accuracy(res, S.ptol);
    const ps = run.pcts!.get(-1)!;
    const before = ps.length ? ps[ps.length - 1] : null;
    const best = ps.length ? Math.max(...ps) : null;
    ps.push(acc.pct);
    saveProgress();
    record(`цикъл, опит ${ps.length}`, 0, P.notes.length, res, acc.pct);
    const v = judge(res, judgeCfg());
    focusPhrase(0, P.notes.length, v.bad);
    $("nowt").textContent = "Опит " + ps.length + " · точност " + fmtPct(acc.pct);
    $("nowh").innerHTML = fmtPct(acc.pct);
    $("nowh").className = "h " + pctCls(acc.pct);
    setNeedle($("ndl"), null);
    const rec = best != null && acc.pct > best ? " Най-добрият ти опит досега!" : "";
    loopPanel({ pass: v.pass, text: takeLine(acc, before) + rec + " Следва нов опит, спри с ■.", say: v.say });
    // straight on: the verdict stays on screen while the next take counts in
    run.timer = window.setTimeout(loopTake, LOOP_GAP_MS);
  });
}

async function startLoop(from?: Saved): Promise<void> {
  if (!(await startMic())) return;
  if (!from) forgetProgress("loop");
  last = null;
  frames = [];
  dropRes();
  renderSheet();
  listen();
  const pcts = new Map<number, number[]>(from?.pcts || []);
  if (!pcts.has(-1)) pcts.set(-1, []);
  run = { kind: "loop", raf: 0, timer: 0, tries: from?.tries || 0, pcts };
  setBusy("■ Спри цикъла");
  $("coach").classList.remove("hide");
  $("cv").textContent = "";
  $("csay").innerHTML = "";
  $("again").textContent = "Отначало";
  $("again").classList.remove("hide");
  if (!S.hp && S.guide) pop("Без слушалки водещият глас и исонът влизат в микрофона. За точна оценка сложи слушалки и включи „Слушалки“.");
  loopTake();
}

/** The loop ends when the singer stops it: points for the best take, the list of all takes. */
function finishLoop(): void {
  const ps = run?.pcts?.get(-1) || [];
  forgetProgress("loop");
  stop(false);
  if (!ps.length) {
    $("coach").classList.add("hide");
    return;
  }
  const best = Math.max(...ps);
  const tr = trend(ps);
  track("loop", { ex: cur.id, takes: ps.length, best: Math.round(best), last: Math.round(ps[ps.length - 1]) });
  const cards: [string, string, string][] = [
    [String(ps.length), "Опита", ""],
    [fmtPct(best), "Най-добър опит (№ " + (ps.indexOf(best) + 1) + ")", pctCls(best)],
    [fmtPct(mean(ps)), "Средна точност", pctCls(mean(ps))],
    [fmtPct(ps[ps.length - 1]), "Последен опит", pctCls(ps[ps.length - 1])],
  ];
  if (ps.length > 1) cards.push(["±" + Math.round(sdev(ps)), "Разлика между опитите (процента)", sdev(ps) <= 5 ? "g" : "y"]);
  if (tr != null) cards.push([(tr >= 0 ? "+" : "−") + Math.abs(Math.round(tr)), tr >= 1 ? "Подобрение към края" : tr <= -1 ? "Спад към края" : "Без промяна към края", tr >= 1 ? "g" : tr <= -1 ? "y" : ""]);
  $("cards").innerHTML = cardHtml(cards);
  reward(score(best));
  $("bybox").querySelector("h3")!.textContent = "По опити";
  $("byh").innerHTML = '<tr><th>Опит</th><th class="tl">Точност</th><th></th></tr>';
  $("by").innerHTML = ps
    .map((p, i) => `<tr><td>${i + 1}</td><td class="tl ${pctCls(p)}">${p.toFixed(1)}%</td><td class="tl"><span class="pbar"><i class="${pctCls(p)}" style="width:${p.toFixed(1)}%"></i></span></td></tr>`)
    .join("");
  $("worstbox").classList.add("hide");
  $("res").classList.remove("hide");
  addHist(cur.id, { d: Date.now(), mode: `цикъл, ${ps.length} оп.`, bpm: S.bpm, p: Math.round(best), pm: null, t: null, tm: null });
  renderHist();
  msg(`Цикълът свърши: ${ps.length} ${ps.length === 1 ? "опит" : "опита"}, най-добрият ${fmtPct(best)}.`, "msg", best >= 90);
  showRes(true);
}

/* ---------- note by note ---------- */
function paintStep(r: StepResult): void {
  const d = $("d" + r.i);
  if (d) d.style.background = r.skipped ? COL.line : r.octave || Math.abs(r.first ?? 99) > 2 * S.ptol ? COL.red : Math.abs(r.first ?? 99) <= S.ptol ? COL.ok : COL.warn;
}

async function startStep(from?: Saved): Promise<void> {
  if (!(await startMic())) return;
  if (!from) forgetProgress("step");
  last = null;
  frames = [];
  dropRes();
  renderSheet();
  const prior = from?.step?.done;
  prior?.forEach(paintStep);
  setBusy("■ Край");
  $("t-ex").classList.add("stepping");
  $("skip").classList.remove("hide");
  const [lo, hi] = ladRange();
  let lastHint = 0;
  const step = new StepRunner({
    degs: P.notes.map((n) => n.deg),
    guide: S.guide,
    prior,
    onNote: (i, deg) => {
      const n = P.notes[i];
      const it = P.items[n.item];
      setCur(n.item);
      $("nown").textContent = degName(deg);
      $("nowt").textContent = `Нота ${i + 1} от ${P.notes.length} · ${it.type === "sign" ? SIGNS[it.key].n : ""}`;
    },
    onTick: (t) => {
      if (mic.latest) trace(mic.latest.t, degCents(t.deg, S.steps), t.listening ? null : t.cents);
      setLevel($("lvl"), t.level);
      const h = t.listening ? null : liveHint(t.cents, t.deg);
      setNeedle($("ndl"), h ? h.needle : null);
      const now = performance.now();
      if (now - lastHint > 100 || (h && $("nowh").className !== "h " + h.cls)) {
        lastHint = now;
        $("nowh").innerHTML = t.stalled ? "не идва звук от микрофона… докосни екрана" : t.listening ? "слушай…" : h && h.cls === "g" ? "дръж… " + "●".repeat(Math.min(5, Math.ceil(t.hold * 5))) : h ? h.text : "&nbsp;";
        $("nowh").className = "h " + (t.stalled ? "r" : h ? h.cls : "");
      }
      drawHand($<HTMLCanvasElement>("hand"), 2, null, false, "без време");
      drawLadder($<HTMLCanvasElement>("exlad"), { lo, hi, steps: S.steps, tol: S.ptol, target: t.deg, voice: t.cents });
    },
    onResult: (r) => {
      paintStep(r);
      saveProgress();
    },
    onDone: (res, aborted) => {
      run = null;
      if (!aborted) forgetProgress("step");
      resetButtons();
      if (res.length) renderStep(res, aborted);
      idle();
    },
  });
  run = { kind: "step", raf: 0, timer: 0, step };
  saveProgress();
  step.start();
}

function resetButtons(): void {
  focusEnd("ex");
  $("t-ex").classList.remove("performing", "tracing", "stepping");
  $("go").innerHTML = icon("mic") + "Пей";
  $("go").classList.add("pri");
  $<HTMLButtonElement>("listen").disabled = false;
  $("skip").classList.add("hide");
  $("again").classList.add("hide");
  $("sg" + curItem)?.classList.remove("cur");
}

export function stop(aborted: boolean): void {
  if (!run) return;
  const r = run;
  if (r.kind === "listen") msg("");
  if (r.step) {
    r.step.stop(aborted);
    return;
  }
  cancelAnimationFrame(r.raf);
  clearTimeout(r.timer);
  run = null;
  hush();
  mic.stop();
  resetButtons();
  unfocus();
  if ((r.kind === "coach" || r.kind === "loop") && aborted) $("coach").classList.add("hide");
  idle();
}

/* ---------- results ---------- */
/** Points and stars for the run just finished, shown above the result cards. */
function reward(s: Score | null, landings = 0): void {
  if (!s) {
    $("reward").innerHTML = "";
    return;
  }
  $("reward").innerHTML = award("ex:" + cur.id, s, { landings }).html;
  fillPick();
}

const cardHtml = (cards: [string, string, string][]): string => cards.map(([v, l, c]) => `<div class="card"><div class="v ${c}">${esc(v)}</div><div class="l">${esc(l)}</div></div>`).join("");

function whatSung(r: NoteResult): string {
  if (r.status === "missing") return "не се чу";
  if (r.status === "octave") return "октава по-" + (r.octave < 0 ? "ниско" : "високо");
  if (r.status === "wrong" && r.sungDeg != null) return degName(r.sungDeg);
  return r.status === "ok" ? "точно" : (r.perr as number) > 0 ? "високо" : "ниско";
}

function renderResult(res: NoteResult[], mode: string): void {
  const sung = res.filter((r) => r.perr != null);
  const inOct = sung.filter((r) => r.octave === 0 && r.status !== "wrong");
  const pok = res.filter((r) => r.pok).length;
  const ons = sung.filter((r) => r.on != null);
  const tok = ons.filter((r) => r.tok).length;
  const pe = inOct.map((r) => r.perr as number);
  const oe = ons.map((r) => (r.on as number) * 1000);
  if (sung.length < 3) {
    msg("Почти няма разпознати ноти. Виж дали лентата за сила на микрофона мърда, пей по-близо и провери кой микрофон е избран в браузъра.");
    return;
  }
  const pp = Math.round((100 * pok) / sung.length);
  const acc = accuracy(res, S.ptol);
  const tp = Math.round((100 * tok) / Math.max(1, ons.length));
  const mp = mean(pe);
  const mo = mean(oe);
  const octs = sung.filter((r) => r.octave !== 0).length;
  const wrong = sung.filter((r) => r.status === "wrong").length;
  const drifts = res.filter((r) => r.drift != null).map((r) => r.drift as number);
  const cards: [string, string, string][] = [
    [sung.length + " от " + res.length, "Изпети ноти", sung.length >= 0.9 * res.length ? "g" : "y"],
    [acc.pct.toFixed(1) + "%", "Точност" + (acc.cents == null ? "" : " · средно на " + Math.round(acc.cents) + " ц от целта"), pctCls(acc.pct)],
    [pp + "%", "Точна височина (±" + S.ptol + " ц)", pp >= 80 ? "g" : pp >= 55 ? "y" : "r"],
    [signed(mp, " ц"), mp > 5 ? "Средно малко високо" : mp < -5 ? "Средно малко ниско" : "Средно на място", Math.abs(mp) <= S.ptol ? "g" : "y"],
    ["±" + Math.round(sdev(pe)) + " ц", "Разсейване на височината", sdev(pe) <= S.ptol ? "g" : sdev(pe) <= 2 * S.ptol ? "y" : "r"],
  ];
  if (octs) cards.push([String(octs), "Ноти в грешна октава", "r"]);
  if (wrong) cards.push([String(wrong), "Изпети други ноти", "r"]);
  if (drifts.length) {
    const md = median(drifts);
    cards.push([signed(md, " ц"), Math.abs(md) <= S.ptol ? "Дългите ноти стоят на място" : md < 0 ? "Дългите ноти падат" : "Дългите ноти се качват", Math.abs(md) <= S.ptol ? "g" : "y"]);
  }
  cards.push(
    [tp + "%", "Започнати навреме (±" + S.ttol + " ms)", tp >= 75 ? "g" : tp >= 50 ? "y" : "r"],
    [signed(mo, " ms"), mo > 40 ? "Закъсняваш" : mo < -40 ? "Избързваш" : "Тактуваш на място", Math.abs(mo) <= S.ttol / 2 ? "g" : "y"],
    ["±" + Math.round(sdev(oe)) + " ms", "Разсейване на ритъма", sdev(oe) <= S.ttol ? "g" : "y"],
  );
  $("cards").innerHTML = cardHtml(cards);
  reward(mode === "запис" ? null : scoreTake(acc.pct, ons.length ? tp : null));
  const by: Record<number, number[]> = {};
  for (const r of inOct) (by[mod7(r.deg)] = by[mod7(r.deg)] || []).push(r.perr as number);
  $("bybox").querySelector("h3")!.textContent = "По ноти";
  $("byh").innerHTML = '<tr><th class="tl">Нота</th><th>Пъти</th><th>Средно отклонение</th><th>Разсейване</th><th class="tl">Оценка</th></tr>';
  $("by").innerHTML = Object.keys(by)
    .map(Number)
    .sort()
    .map((k) => {
      const a = by[k];
      const m = mean(a);
      const s = sdev(a);
      const v = Math.abs(m) <= S.ptol && s <= S.ptol ? ["точно и постоянно", "g"] : s <= S.ptol ? [m > 0 ? "постоянно високо" : "постоянно ниско", "y"] : ["непостоянно", "r"];
      return `<tr><td class="tl">${NAMES[k]}</td><td>${a.length}</td><td class="${Math.abs(m) <= S.ptol ? "g" : "y"}">${signed(m, " ц")}</td><td>±${Math.round(s)} ц</td><td class="tl ${v[1]}">${v[0]}</td></tr>`;
    })
    .join("");
  const weight = (r: NoteResult): number => (r.status === "missing" ? 400 : r.octave ? 300 : Math.abs(r.perr as number)) + (r.on == null ? 0 : Math.abs(r.on * 1000) / 4);
  const bad = res
    .filter((r) => r.status !== "ok")
    .sort((a, b) => weight(b) - weight(a))
    .slice(0, 8);
  $("worst").innerHTML = bad
    .map((r) => {
      const it = P.items[P.notes[r.k].item];
      return `<tr><td>${r.k + 1}</td><td class="tl">${esc(it.type === "sign" ? SIGNS[it.key].n : "")}</td><td class="tl">${esc(degName(r.deg))}</td><td class="tl r">${esc(whatSung(r))}</td><td class="${r.pok ? "g" : "r"}">${r.perr == null ? "—" : signed(r.perr, " ц")}</td><td class="${r.tok ? "g" : r.on == null ? "" : "y"}">${r.on == null ? "—" : signed(r.on * 1000, " ms")}</td></tr>`;
    })
    .join("");
  $("worstbox").classList.toggle("hide", !bad.length);
  showRes();
  addHist(cur.id, { d: Date.now(), mode, bpm: S.bpm, p: pp, pm: Math.round(mp), t: tp, tm: Math.round(mo) });
  renderHist();
}

function renderStep(done: StepResult[], aborted: boolean): void {
  const ok = done.filter((d) => !d.skipped && d.first != null);
  const direct = ok.filter((d) => !d.octave && Math.abs(d.first as number) <= S.ptol).length;
  const octs = ok.filter((d) => d.octave).length;
  const firsts = ok.filter((d) => !d.octave).map((d) => d.first as number);
  const cards: [string, string, string][] = [
    [ok.length + " от " + P.notes.length, "Изпети ноти", "g"],
    [Math.round((100 * direct) / Math.max(1, ok.length)) + "%", "Уцелени от първия път", direct / Math.max(1, ok.length) > 0.7 ? "g" : "y"],
    [signed(mean(firsts), " ц"), "Средно първо попадение", Math.abs(mean(firsts)) <= S.ptol ? "g" : "y"],
    [mean(ok.map((d) => d.time)).toFixed(1) + " s", "Средно време до точен тон", "g"],
  ];
  if (octs) cards.push([String(octs), "Започнати в грешна октава", "r"]);
  $("cards").innerHTML = cardHtml(cards);
  if (!aborted) rememberVoice(ok.map(r => ({ deg: r.deg, ok: stepClean(r, S.ptol) })));
  reward(aborted || !ok.length ? null : scoreSteps(done, S.ptol), direct);
  const by: Record<number, StepResult[]> = {};
  for (const d of ok.filter((x) => !x.octave)) (by[mod7(d.deg)] = by[mod7(d.deg)] || []).push(d);
  $("bybox").querySelector("h3")!.textContent = "По ноти";
  $("byh").innerHTML = '<tr><th class="tl">Нота</th><th>Пъти</th><th>Първо попадение</th><th>Разсейване</th><th>Време до точен тон</th></tr>';
  $("by").innerHTML = Object.keys(by)
    .map(Number)
    .sort()
    .map((k) => {
      const a = by[k];
      const m = mean(a.map((d) => d.first as number));
      return `<tr><td class="tl">${NAMES[k]}</td><td>${a.length}</td><td class="${Math.abs(m) <= S.ptol ? "g" : "y"}">${signed(m, " ц")}</td><td>±${Math.round(sdev(a.map((d) => d.first as number)))} ц</td><td>${mean(a.map((d) => d.time)).toFixed(1)} s</td></tr>`;
    })
    .join("");
  $("worstbox").classList.add("hide");
  showRes();
  addHist(cur.id, { d: Date.now(), mode: "нота по нота", bpm: S.bpm, p: Math.round((100 * direct) / Math.max(1, ok.length)), pm: Math.round(mean(firsts)), t: null, tm: null });
  renderHist();
}

function renderHist(): void {
  const h = HIST[cur.id] || [];
  const dash = (x: number | null, u: string) => (x == null ? "—" : u === "%" ? x + "%" : signed(x, u));
  $("hist").innerHTML = h.length
    ? h
        .map((x) => {
          const d = new Date(x.d);
          return `<tr><td class="tl">${d.toLocaleDateString("bg-BG")} ${d.toLocaleTimeString("bg-BG", { hour: "2-digit", minute: "2-digit" })}</td><td class="tl">${esc(x.mode)}</td><td>${x.bpm}</td><td>${dash(x.p, "%")}</td><td>${dash(x.pm, " ц")}</td><td>${dash(x.t, "%")}</td><td>${dash(x.tm, " ms")}</td></tr>`;
        })
        .join("")
    : '<tr><td class="tl" colspan="7" style="color:var(--mut)">Още няма опити за това упражнение.</td></tr>';
}

/* ---------- an uploaded recording ---------- */
async function scoreFile(fl: File): Promise<void> {
  stopWarmup();
  if (run) stop(true);
  colours();
  msg("Чета записа…");
  try {
    const a = ctx();
    const ab = await a.decodeAudioData(await fl.arrayBuffer());
    const sr = ab.sampleRate;
    const ch = ab.getChannelData(0).subarray(0, Math.min(ab.length, sr * 300));
    const o = micOpts(...ladRange());
    const eng = new PitchEngine(sr, { fmin: o.fmin, fmax: o.fmax });
    if (o.range) eng.setRange(o.range[0], o.range[1]);
    const raw: Frame[] = [];
    eng.onSettled = (f) => raw.push({ t: f.t, c: f.hz > 0 ? centsOf(f.hz, S.ni) : null, r: f.rms });
    for (let i = 0; i < ch.length; i += sr) {
      eng.push(ch.subarray(i, Math.min(ch.length, i + sr)));
      msg("Анализирам… " + Math.round((i / ch.length) * 100) + "%");
      await new Promise((r) => setTimeout(r, 0));
    }
    eng.flush();
    msg("Подравнявам записа с упражнението…");
    await new Promise((r) => setTimeout(r, 20));
    const spb = 60 / S.bpm;
    viewSpb = spb;
    // a recording may be an octave away from Ни (another singer): fold it before aligning
    const voiced = raw.filter((f) => f.c != null).map((f) => f.c as number);
    const mid = (degCents(ladRange()[0], S.steps) + degCents(ladRange()[1], S.steps)) / 2;
    const shift = voiced.length ? Math.round((median(voiced) - mid) / 1200) : 0;
    if (shift) for (const f of raw) if (f.c != null) f.c -= shift * 1200;
    const al = align(raw, P.notes, spb, S.steps);
    frames = raw.map((f) => ({ t: (f.t - al.off) / al.sc, c: f.c, r: f.r }));
    msg(
      `Записът започва на ${al.off.toFixed(2)} s, темпото е около ${Math.round(S.bpm / al.sc)} удара/мин` +
        (Math.abs(al.sc - 1) > 0.03 ? ` (зададено: ${S.bpm}; ритъмът е оценен спрямо темпото на записа)` : "") +
        (shift ? `. Записът е ${Math.abs(shift)} ${Math.abs(shift) === 1 ? "октава" : "октави"} по-${shift > 0 ? "високо" : "ниско"} от твоето Ни и е оценен спрямо своята октава` : "") +
        ".",
    );
    last = scoreNotes(frames, P.notes, scoreCfg());
    renderSheet();
    drawRoll(null);
    renderResult(last as NoteResult[], "запис");
    record("запис", 0, P.notes.length, last as NoteResult[], accuracy(last as NoteResult[], S.ptol).pct);
  } catch {
    msg("Не успях да прочета файла. Опитай .m4a, .mp3 или .wav.");
  }
}

/* ---------- wiring ---------- */
/** The ison is one setting for the exercise and the ladder; it takes effect at once. */
export function toggleIson(): void {
  S.ison = !S.ison;
  save();
  syncToggles();
  if (S.ison && !S.hp) pop("Без слушалки исонът влиза в микрофона и пречи гласът ти да се чува ясно. Сложи слушалки и включи „Слушалки“, или пей без исон.");
}

export function syncToggles(): void {
  const tg = (id: string, on: boolean, l: string) => {
    const state = ": " + (on ? "вкл." : "изкл.");
    $(id).innerHTML = esc(l) + (id === "ldison" ? state : `<span class="sr-only">${state}</span>`);
    $(id).setAttribute("aria-pressed", String(on));
    $(id).classList.toggle("on", on);
  };
  tg("guide", S.guide, "Водещ глас");
  tg("isonx", S.ison, "Исон");
  tg("metx", S.metOn, "Метроном");
  tg("ldison", S.ison, "Исон");
  setMuted("ison", !S.ison);
  setMuted("met", !S.metOn);
  tg("names", S.names, "Имена на нотите");
  tg("hp", S.hp, "Слушалки");
  $<HTMLInputElement>("bpm").value = String(S.bpm);
  $<HTMLSelectElement>("met").value = S.met;
  $<HTMLSelectElement>("mode").value = S.mode;
}

export function enablePreview(): void {
  initWarmup(() => P.notes[0]?.deg ?? 0);
}

export function initExercise(): void {
  for (const id of ["prevEx", "nextEx"]) {
    $(id).onclick = () => {
      const pick = $<HTMLSelectElement>("pick");
      pick.selectedIndex = (pick.selectedIndex + (id === "nextEx" ? 1 : -1) + pick.length) % pick.length;
      select();
      previewExercise();
    };
  }
  for (const id of ["slower", "faster"]) {
    $(id).onclick = () => {
      const bpm = $<HTMLInputElement>("bpm");
      bpm.value = String(Math.max(30, Math.min(160, S.bpm + (id === "faster" ? 2 : -2))));
      bpm.dispatchEvent(new Event("change"));
    };
  }
  $("go").onclick = () => {
    if (starting) return;
    if (run) {
      if (run.kind === "loop") finishLoop();
      // note by note: the results so far are shown, and the run can still be continued
      else stop(true);
      return;
    }
    focusStart("ex");
    void (S.mode === "step" ? startStep() : S.mode === "coach" ? startCoach() : S.mode === "loop" ? startLoop() : startTimed(true)).finally(() => {
      // the microphone was refused or the start was overtaken
      if (!run) focusEnd("ex");
    });
  };
  $("listen").onclick = () => {
    if (run || starting) return;
    focusStart("ex");
    void startTimed(false).catch(() => {
      if (run) stop(true);
      else focusEnd("ex");
      msg("Няма звук. Отвори упражнението в браузър с поддръжка на Web Audio.");
    });
  };
  $("resume").onclick = () => {
    const s = run || starting ? null : savedProgress();
    if (!s) return;
    focusStart("ex");
    void (s.kind === "coach" ? startCoach(s) : s.kind === "loop" ? startLoop(s) : startStep(s)).finally(() => {
      if (!run) focusEnd("ex");
    });
  };
  $("skip").onclick = () => {
    if (!run) return;
    if (run.step) run.step.skip();
    else if (run.coach) {
      cancelAnimationFrame(run.raf);
      clearTimeout(run.timer);
      hush();
      run.take = undefined;
      const rep = run.coach.skip();
      saveProgress();
      coachPanel({ pass: false, text: rep.text, say: [] });
      if (rep.action === "done") finishCoach(null);
      else run.timer = window.setTimeout(coachTake, 900);
    }
  };
  $("again").onclick = () => {
    if (!run || (!run.coach && run.kind !== "loop")) return;
    cancelAnimationFrame(run.raf);
    clearTimeout(run.timer);
    hush();
    run.take = undefined;
    run.timer = window.setTimeout(run.coach ? coachTake : loopTake, 300);
  };
  $("sheet").addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const sign = (e.target as HTMLElement).closest<HTMLElement>(".sg");
    if (sign) {
      e.preventDefault();
      if (!e.repeat) sign.click();
    }
  });
  $("sheet").addEventListener("click", (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>(".sg");
    if (!el) return;
    const it = P.items[+(el.dataset.i as string)];
    if (it.type !== "sign") return;
    const s = SIGNS[it.key];
    let t = s.n + ": " + s.t;
    for (const c of it.mods) if (MODS[c]) t += " " + MODS[c].n + ": " + MODS[c].t;
    t += " → " + it.notes.map((k) => degName(P.notes[k].deg) + " (" + Math.round(P.notes[k].beats * 100) / 100 + " уд.)").join(", ");
    pop(t);
    if (!run && !starting) {
      hush();
      const t0 = ctx(true).currentTime + 0.05;
      it.notes.forEach((k, j) => tone(hz(P.notes[k].deg), t0 + j * 0.5, 0.45, 0.12));
    }
  });
  $<HTMLInputElement>("file").onchange = (e) => {
    const inp = e.target as HTMLInputElement;
    const fl = inp.files && inp.files[0];
    inp.value = "";
    if (fl) void scoreFile(fl);
  };
  $("guide").onclick = () => {
    S.guide = !S.guide;
    save();
    syncToggles();
    if (S.guide && !S.hp) pop("Без слушалки водещият глас влиза в микрофона и оценката става по-лесна, отколкото трябва.");
  };
  $("isonx").onclick = toggleIson;
  $("metx").onclick = () => {
    S.metOn = !S.metOn;
    save();
    syncToggles();
  };
  $("names").onclick = () => {
    S.names = !S.names;
    save();
    syncToggles();
    renderSheet();
  };
  $("hp").onclick = () => {
    S.hp = !S.hp;
    save();
    syncToggles();
    pop(S.hp ? "Със слушалки: микрофонът хваща само гласа ти, без обработка. Това е най-точният режим." : "Без слушалки: браузърът потиска звука от говорителите, но гласът се хваща малко по-грубо.");
  };
  $<HTMLInputElement>("bpm").onchange = (e) => {
    const v = +(e.target as HTMLInputElement).value;
    if (v < 30 || v > 160) {
      $<HTMLInputElement>("bpm").value = String(S.bpm);
    } else {
      S.bpm = v;
      save();
      if (!run) {
        viewSpb = 60 / S.bpm;
        frames = [];
        last = null;
        renderSheet();
        drawRoll(null);
      }
    }
  };
  $<HTMLSelectElement>("met").onchange = (e) => {
    S.met = (e.target as HTMLSelectElement).value as typeof S.met;
    save();
  };
  $<HTMLSelectElement>("mode").onchange = (e) => {
    if (run || starting) halt();
    S.mode = (e.target as HTMLSelectElement).value as typeof S.mode;
    save();
    idle();
  };
  $<HTMLSelectElement>("pick").onchange = () => {
    select();
    previewExercise();
  };
  // Let all canvas size observers finish before redrawing after rotation.
  const resize = new ResizeObserver(() => {
    if (!run) requestAnimationFrame(() => { if (!run) idle(); });
  });
  for (const id of ["roll", "hand", "exlad"]) resize.observe($(id));
}

/** For tests and diagnostics: what the app is asking for right now. */
export interface Debug {
  mode: string;
  running: boolean;
  kind: string | null;
  /** The pitch that should be sung at this moment, or null. */
  targetHz: number | null;
  /** Index of the note, and how many takes the lesson has had. */
  k: number;
  take: number;
  phase: string;
}
export function debugState(): Debug {
  const d: Debug = { mode: S.mode, running: !!run, kind: run ? run.kind : null, targetHz: null, k: -1, take: run?.tries || 0, phase: "idle" };
  if (run?.take) {
    const { tk, sc } = run.take;
    const b = tk.b0 + (heard() - sc.start) / sc.spb;
    d.phase = !tk.mic ? "demo" : b < tk.b0 ? "countin" : "sing";
    if ((tk.mic || (run.kind === "listen" && mic.running)) && b >= tk.b0 && b < tk.b1) {
      d.k = Math.max(tk.k0, noteIndexAt(P, b));
      d.targetHz = hz(P.notes[d.k].deg);
    }
  } else if (run?.step) {
    const t = run.step.target();
    d.phase = t ? "sing" : "listen";
    if (t) {
      d.k = t.i;
      d.targetHz = hz(t.deg);
    }
  } else if (run) d.phase = "pause";
  return d;
}
