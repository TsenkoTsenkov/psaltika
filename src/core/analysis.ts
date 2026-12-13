/**
 * Recorded takes and what can be read from them afterwards: the shape of every note
 * (how it starts, settles and ends), statistics per scale degree over many takes, and
 * export to JSON or CSV (to analyse elsewhere) and back.
 */
import { degCents, degName, hzOfCents, nearestDeg, type Steps } from "./scale";
import { scoreNotes, type Frame, type NoteResult, type ScoredNote } from "./scoring";

/** One sung take, with everything needed to score it again. */
export interface TakeRec {
  /** Exercise id and name. */
  id: string;
  name: string;
  /** "урок", "цикъл", "в такт", "запис". */
  mode: string;
  /** When it was sung, ms since 1970. */
  at: number;
  bpm: number;
  /** Seconds per beat the take was sung at (a lesson can slow down). */
  spb: number;
  /** Ни, Hz. */
  ni: number;
  steps: Steps;
  ptol: number;
  ttol: number;
  /** The notes that were sung: notes[k0..k1). */
  k0: number;
  k1: number;
  /** All notes of the exercise. */
  notes: ScoredNote[];
  /** Pitch, seconds on the exercise timeline and cents above Ни. */
  frames: Frame[];
  res: NoteResult[];
  /** Accuracy of the take in percent, as shown when it was sung. */
  pct: number | null;
}

const median = (a: number[]): number => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? (s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0;
};
const mean = (a: number[]): number => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const sdev = (a: number[]): number => {
  const m = mean(a);
  return a.length > 1 ? Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)) : 0;
};

function between(fr: Frame[], t0: number, t1: number): Frame[] {
  let lo = 0;
  let hi = fr.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (fr[m].t < t0) lo = m + 1;
    else hi = m;
  }
  const o: Frame[] = [];
  for (let i = lo; i < fr.length && fr[i].t <= t1; i++) o.push(fr[i]);
  return o;
}

/** The shape of one sung note. Cents are errors against the target (+ = high). */
export interface NoteDetail {
  k: number;
  deg: number;
  /** Target, cents above Ни. */
  target: number;
  /** Start and length, seconds. */
  t0: number;
  dur: number;
  res: NoteResult | null;
  /** Error at the start (first fifth), in the middle and at the end (last sixth) of the note. */
  start: number | null;
  mid: number | null;
  end: number | null;
  /** Share of the voiced time inside the tolerance, 0..1. */
  inTol: number | null;
  /** From the written start of the note until the voice holds the target, seconds. */
  settle: number | null;
  /** Highest and lowest point while the note was held, cents against the target. */
  hi: number | null;
  lo: number | null;
}

/** How a note was sung, read from the frames of its take. */
export function noteDetail(tk: TakeRec, k: number): NoteDetail {
  const n = tk.notes[k];
  const t0 = n.t * tk.spb;
  const dur = n.beats * tk.spb;
  const res = tk.res.find((r) => r.k === k) || null;
  const target = degCents(n.deg, tk.steps) + (res?.octave || 0) * 1200;
  const d: NoteDetail = { k, deg: n.deg, target, t0, dur, res, start: null, mid: null, end: null, inTol: null, settle: null, hi: null, lo: null };
  const err = (fs: Frame[]): number | null => {
    const v = fs.filter((f) => f.c != null).map((f) => (f.c as number) - target);
    return v.length >= 3 ? median(v) : null;
  };
  d.start = err(between(tk.frames, t0 + 0.02 * dur, t0 + 0.2 * dur));
  d.mid = err(between(tk.frames, t0 + 0.35 * dur, t0 + 0.65 * dur));
  d.end = err(between(tk.frames, t0 + 0.8 * dur, t0 + 0.97 * dur));
  const held = between(tk.frames, t0 + 0.15 * dur, t0 + 0.95 * dur)
    .filter((f) => f.c != null)
    .map((f) => (f.c as number) - target);
  if (held.length >= 3) {
    d.inTol = held.filter((e) => Math.abs(e) <= tk.ptol).length / held.length;
    const s = [...held].sort((a, b) => a - b);
    // the extremes without single stray frames
    d.lo = s[Math.floor(0.05 * (s.length - 1))];
    d.hi = s[Math.ceil(0.95 * (s.length - 1))];
  }
  const w = between(tk.frames, t0 - Math.min(0.3, 0.3 * dur), t0 + dur);
  const near = (i: number): boolean => w[i].c != null && Math.abs((w[i].c as number) - target) <= tk.ptol;
  for (let i = 0; i + 2 < w.length; i++) {
    if (near(i) && near(i + 1) && near(i + 2)) {
      d.settle = w[i].t - t0;
      break;
    }
  }
  return d;
}

/** Statistics of one scale degree (Ни, Ни′ and Зо₋ are separate) over a set of takes. */
export interface DegStats {
  deg: number;
  /** Times the note was asked for, and sung at all. */
  n: number;
  sung: number;
  ok: number;
  near: number;
  wrong: number;
  octave: number;
  missing: number;
  /** Errors of the notes sung in the right place (not another note, not another octave). */
  mean: number | null;
  median: number | null;
  /** Spread between the times the note was sung. */
  sd: number | null;
  /** Typical wobble inside a note. */
  wobble: number | null;
  /** Mean change while held, on long notes; and on how many notes. */
  drift: number | null;
  nDrift: number;
  /** Typical error at the start and at the end of the note. */
  start: number | null;
  end: number | null;
  /** Mean share of the time inside the tolerance, 0..1. */
  inTol: number | null;
  /** Typical time until the voice holds the note, seconds. */
  settle: number | null;
  /** Mean onset against the beat, seconds. */
  onset: number | null;
  /** The notes sung instead, most frequent first. */
  instead: { deg: number; n: number }[];
}

export function degreeStats(takes: TakeRec[]): DegStats[] {
  const acc = new Map<number, { rs: NoteResult[]; ds: NoteDetail[] }>();
  for (const tk of takes) {
    for (const r of tk.res) {
      const a = acc.get(r.deg) || { rs: [], ds: [] };
      a.rs.push(r);
      if (r.perr != null) a.ds.push(noteDetail(tk, r.k));
      acc.set(r.deg, a);
    }
  }
  const nz = (a: number[], f: (x: number[]) => number): number | null => (a.length ? f(a) : null);
  return [...acc.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([deg, { rs, ds }]) => {
      const placed = rs.filter((r) => r.perr != null && r.octave === 0 && r.status !== "wrong");
      const errs = placed.map((r) => r.perr as number);
      const drifts = rs.filter((r) => r.drift != null).map((r) => r.drift as number);
      const subs = new Map<number, number>();
      for (const r of rs) if (r.status === "wrong" && r.sungDeg != null) subs.set(r.sungDeg, (subs.get(r.sungDeg) || 0) + 1);
      const num = (f: (d: NoteDetail) => number | null): number[] => ds.map(f).filter((x): x is number => x != null);
      return {
        deg,
        n: rs.length,
        sung: rs.filter((r) => r.status !== "missing").length,
        ok: rs.filter((r) => r.status === "ok").length,
        near: rs.filter((r) => r.status === "near").length,
        wrong: rs.filter((r) => r.status === "wrong").length,
        octave: rs.filter((r) => r.status === "octave").length,
        missing: rs.filter((r) => r.status === "missing").length,
        mean: nz(errs, mean),
        median: nz(errs, median),
        sd: errs.length > 1 ? sdev(errs) : null,
        wobble: nz(rs.filter((r) => r.wobble != null).map((r) => r.wobble as number), median),
        drift: nz(drifts, mean),
        nDrift: drifts.length,
        start: nz(num((d) => d.start), median),
        end: nz(num((d) => d.end), median),
        inTol: nz(num((d) => d.inTol), mean),
        settle: nz(num((d) => d.settle), median),
        onset: nz(rs.filter((r) => r.on != null).map((r) => r.on as number), mean),
        instead: [...subs.entries()].sort((a, b) => b[1] - a[1]).map(([d, n]) => ({ deg: d, n })),
      };
    });
}

/* ---------- words ---------- */
const sg = (x: number | null, u = " ц"): string => {
  if (x == null) return "—";
  const r = Math.round(x);
  return (r > 0 ? "+" : r < 0 ? "−" : "") + Math.abs(r) + u;
};
const pc = (x: number | null): string => (x == null ? "—" : Math.round(100 * x) + "%");

/** One line in plain words about a degree: what to work on. */
export function degVerdict(s: DegStats, ptol: number): { text: string; cls: "g" | "y" | "r" } {
  if (!s.sung) return { text: "не се чу", cls: "r" };
  if (s.octave >= Math.max(1, 0.3 * s.sung)) return { text: "често в друга октава", cls: "r" };
  if (s.wrong >= Math.max(1, 0.3 * s.sung)) return { text: "често пееш " + s.instead.map((x) => degName(x.deg)).slice(0, 2).join(" или ") + " вместо нея", cls: "r" };
  const out: string[] = [];
  if (s.median != null && Math.abs(s.median) > ptol) out.push(s.median > 0 ? "високо" : "ниско");
  if (s.sd != null && s.sd > ptol) out.push("непостоянно");
  if (s.drift != null && Math.abs(s.drift) > 15) out.push(s.drift < 0 ? "пада, докато я държиш" : "качва се, докато я държиш");
  if (s.wobble != null && s.wobble > 1.5 * ptol) out.push("трепери");
  if (s.start != null && s.median != null && s.start - s.median < -2 * ptol) out.push("влизаш отдолу");
  if (s.start != null && s.median != null && s.start - s.median > 2 * ptol) out.push("влизаш отгоре");
  if (!out.length) return { text: "точно и постоянно", cls: "g" };
  return { text: out.join(", "), cls: out.length > 1 || (s.median != null && Math.abs(s.median) > 2 * ptol) ? "r" : "y" };
}

const when = (ms: number): string => {
  const d = new Date(ms);
  const p = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

/** A short text with all the numbers, to paste into a chat or a note. */
export function summaryText(takes: TakeRec[]): string {
  if (!takes.length) return "Няма записани опити.";
  const t0 = takes[0];
  const ptol = t0.ptol;
  const L: string[] = [];
  L.push(`Псалтика: ${takes.length} ${takes.length === 1 ? "опит" : "опита"}, ${when(Math.min(...takes.map((t) => t.at)))} до ${when(Math.max(...takes.map((t) => t.at)))}`);
  L.push(`Ни = ${t0.ni} Hz, звукоред ${t0.steps.join("-")} мории, допуск ±${ptol} ц. Отклоненията са в цента спрямо целта (+ = високо).`);
  L.push("");
  L.push("По ноти: пъти | точни | медиана | средно | разсейване | треперене | при държане | начало→край | в целта | до точен тон | грешки");
  for (const s of degreeStats(takes)) {
    const errs = [s.wrong ? `${s.wrong}× друга нота (${s.instead.map((x) => degName(x.deg) + "×" + x.n).join(", ")})` : "", s.octave ? `${s.octave}× друга октава` : "", s.missing ? `${s.missing}× не се чу` : ""].filter(Boolean).join("; ");
    L.push(
      `${degName(s.deg)}: ${s.n} | ${s.sung ? Math.round((100 * s.ok) / s.sung) : 0}% | ${sg(s.median)} | ${sg(s.mean)} | ${s.sd == null ? "—" : "±" + Math.round(s.sd) + " ц"} | ${s.wobble == null ? "—" : "±" + Math.round(s.wobble) + " ц"} | ${s.nDrift ? sg(s.drift) + " (" + s.nDrift + (s.nDrift === 1 ? " дълга нота" : " дълги ноти") + ")" : "—"} | ${sg(s.start)}→${sg(s.end)} | ${pc(s.inTol)} | ${s.settle == null ? "—" : Math.round(s.settle * 1000) + " ms"} | ${errs || "—"} → ${degVerdict(s, ptol).text}`,
    );
  }
  L.push("");
  L.push("Опити:");
  takes.forEach((tk, i) => {
    const bad = tk.res.filter((r) => r.status !== "ok");
    const worst = bad
      .slice()
      .sort((a, b) => Math.abs(b.perr ?? 999) - Math.abs(a.perr ?? 999))
      .slice(0, 6)
      .map((r) => `${r.k + 1}.${degName(r.deg)} ${r.status === "missing" ? "не се чу" : r.status === "octave" ? "октава" : r.status === "wrong" && r.sungDeg != null ? "→" + degName(r.sungDeg) : sg(r.perr)}`);
    L.push(
      `${i + 1}. ${when(tk.at)} ${tk.name}, ${tk.mode}, ${Math.round(60 / tk.spb)} уд/мин, ноти ${tk.k0 + 1}–${tk.k1}: ` +
        `точност ${tk.pct == null ? "—" : Math.round(tk.pct) + "%"}, ${tk.res.filter((r) => r.status === "ok").length} от ${tk.res.length} точни` +
        (worst.length ? `; най-слаби: ${worst.join(", ")}` : ""),
    );
  });
  return L.join("\n");
}

/* ---------- export and import ---------- */
export const FORMAT = "psaltika-takes";
const r1 = (x: number): number => Math.round(x * 10) / 10;
const r3 = (x: number): number => Math.round(x * 1000) / 1000;

/** Everything, for the app itself or for any other analysis (frames in columns). */
export function toJSON(takes: TakeRec[]): string {
  const out = {
    format: FORMAT,
    v: 1,
    exported: new Date().toISOString(),
    units: { t: "seconds on the exercise timeline, 0 = first beat", c: "cents above Ни (null = no voice)", r: "level (RMS)", deg: "scale degree, 0 = Ни, 7 = Ни′, -1 = Зо below" },
    takes: takes.map((tk) => ({
      id: tk.id,
      name: tk.name,
      mode: tk.mode,
      at: new Date(tk.at).toISOString(),
      bpm: tk.bpm,
      spb: r3(tk.spb),
      ni: tk.ni,
      steps: tk.steps,
      ptol: tk.ptol,
      ttol: tk.ttol,
      k0: tk.k0,
      k1: tk.k1,
      pct: tk.pct,
      notes: tk.notes.map((n) => [n.deg, r3(n.t), r3(n.beats)]),
      frames: { t: tk.frames.map((f) => r3(f.t)), c: tk.frames.map((f) => (f.c == null ? null : r1(f.c))), r: tk.frames.map((f) => r3(f.r)) },
      res: tk.res.map((r) => ({ k: r.k, deg: r.deg, status: r.status, sungDeg: r.sungDeg, err: r.perr == null ? null : r1(r.perr), wobble: r.wobble == null ? null : r1(r.wobble), drift: r.drift == null ? null : r1(r.drift), onset: r.on == null ? null : r3(r.on) })),
    })),
    stats: degreeStats(takes).map((s) => ({ ...s, name: degName(s.deg) })),
  };
  return JSON.stringify(out);
}

const csvCell = (x: unknown): string => {
  const s = x == null ? "" : String(x);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
const csv = (rows: unknown[][]): string => "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\n") + "\n";

/** One row per sung note. */
export function notesCSV(takes: TakeRec[]): string {
  const rows: unknown[][] = [["take", "time", "exercise", "mode", "bpm", "note", "degree", "name", "target_cents", "start_s", "beats", "status", "sung_name", "error_cents", "wobble_cents", "drift_cents", "start_err", "mid_err", "end_err", "in_tol_pct", "settle_ms", "onset_ms"]];
  takes.forEach((tk, i) => {
    for (const r of tk.res) {
      const d = noteDetail(tk, r.k);
      const n = tk.notes[r.k];
      const v = (x: number | null, f = r1): number | null => (x == null ? null : f(x));
      rows.push([i + 1, when(tk.at), tk.name, tk.mode, Math.round(60 / tk.spb), r.k + 1, r.deg, degName(r.deg), r1(degCents(r.deg, tk.steps)), r3(n.t * tk.spb), r3(n.beats), r.status, r.sungDeg == null ? null : degName(r.sungDeg), v(r.perr), v(r.wobble), v(r.drift), v(d.start), v(d.mid), v(d.end), d.inTol == null ? null : Math.round(100 * d.inTol), d.settle == null ? null : Math.round(1000 * d.settle), r.on == null ? null : Math.round(1000 * r.on)]);
    }
  });
  return csv(rows);
}

/** One row per pitch frame (100 per second). */
export function framesCSV(takes: TakeRec[]): string {
  const rows: unknown[][] = [["take", "t_s", "cents", "hz", "level", "note", "name", "target_cents", "error_cents"]];
  takes.forEach((tk, i) => {
    let k = -1;
    for (const f of tk.frames) {
      while (k + 1 < tk.notes.length && tk.notes[k + 1].t * tk.spb <= f.t) k++;
      const inside = k >= tk.k0 && k < tk.k1 && f.t < (tk.notes[k].t + tk.notes[k].beats) * tk.spb;
      const tc = inside ? degCents(tk.notes[k].deg, tk.steps) : null;
      rows.push([i + 1, r3(f.t), f.c == null ? null : r1(f.c), f.c == null ? null : r1(hzOfCents(f.c, tk.ni)), r3(f.r), inside ? k + 1 : null, inside ? degName(tk.notes[k].deg) : null, tc == null ? null : r1(tc), tc == null || f.c == null ? null : r1(f.c - tc)]);
    }
  });
  return csv(rows);
}

const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/** Takes from an exported file, scored again with the current rules. Throws on a file that is not an export. */
export function fromJSON(text: string): TakeRec[] {
  const o = JSON.parse(text) as { format?: string; takes?: unknown[] };
  if (!o || o.format !== FORMAT || !Array.isArray(o.takes)) throw new Error("not a Psaltika export");
  const out: TakeRec[] = [];
  for (const x of o.takes as Record<string, unknown>[]) {
    const steps = x.steps as number[];
    const notes = x.notes as number[][];
    const fr = x.frames as { t: number[]; c: (number | null)[]; r: number[] };
    if (!Array.isArray(steps) || steps.length !== 7 || !steps.every(isNum)) continue;
    if (!Array.isArray(notes) || !notes.every((n) => Array.isArray(n) && n.length === 3 && n.every(isNum))) continue;
    if (!fr || !Array.isArray(fr.t) || !Array.isArray(fr.c) || !Array.isArray(fr.r) || fr.c.length !== fr.t.length) continue;
    if (![x.spb, x.ni, x.ptol, x.k0, x.k1].every(isNum)) continue;
    const tk: TakeRec = {
      id: String(x.id ?? ""),
      name: String(x.name ?? ""),
      mode: String(x.mode ?? ""),
      at: Date.parse(String(x.at)) || 0,
      bpm: isNum(x.bpm) ? x.bpm : Math.round(60 / (x.spb as number)),
      spb: x.spb as number,
      ni: x.ni as number,
      steps,
      ptol: x.ptol as number,
      ttol: isNum(x.ttol) ? x.ttol : 120,
      k0: Math.max(0, x.k0 as number),
      k1: Math.min(notes.length, x.k1 as number),
      notes: notes.map(([deg, t, beats]) => ({ deg, t, beats })),
      frames: fr.t.map((t, i) => ({ t, c: isNum(fr.c[i]) ? (fr.c[i] as number) : null, r: isNum(fr.r[i]) ? fr.r[i] : 0 })),
      res: [],
      pct: isNum(x.pct) ? x.pct : null,
    };
    if (tk.k1 <= tk.k0) continue;
    rescore(tk);
    out.push(tk);
  }
  return out;
}

/** Score a take (again) from its frames. */
export function rescore(tk: TakeRec): void {
  tk.res = scoreNotes(tk.frames, tk.notes, { spb: tk.spb, steps: tk.steps, ptol: tk.ptol, ttol: tk.ttol }, tk.k0, tk.k1);
}

/** The degree nearest to a pitch, for labels in the zoomed view. */
export const nearestName = (c: number, steps: Steps): string => {
  const n = nearestDeg(c, steps);
  return degName(n.deg) + " " + sg(n.err);
};
