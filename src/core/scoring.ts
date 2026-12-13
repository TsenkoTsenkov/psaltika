/**
 * Scoring of a sung take against the notes of an exercise: what was sung for every note
 * (right, near, another note, the right note in the wrong octave, nothing), how steady it
 * was, and a verdict for a phrase with feedback in words.
 */
import type { Note } from "./notation";
import { degCents, degName, mod7, nearestDeg, type Steps } from "./scale";

export interface Frame {
  /** Seconds on the exercise timeline (0 = first beat). */
  t: number;
  /** Cents above Ни, null when unvoiced. */
  c: number | null;
  /** Level. */
  r: number;
}

export type NoteStatus = "ok" | "near" | "off" | "wrong" | "octave" | "missing";

export interface NoteResult {
  k: number;
  deg: number;
  /** Median error in cents (after removing a whole octave when `octave` is set); null = not sung. */
  perr: number | null;
  status: NoteStatus;
  /** +1 / -1: the right note, sung an octave above / below. */
  octave: number;
  /** The scale degree that was actually sung. */
  sungDeg: number | null;
  /** Change of pitch from the start to the end of the note, cents (+ = rising). Long notes only. */
  drift: number | null;
  /** Spread of the pitch inside the note, cents. */
  wobble: number | null;
  /** Onset relative to the beat, seconds (+ = late). */
  on: number | null;
  pok: boolean;
  tok: boolean;
}

const median = (a: number[]): number => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[s.length >> 1] : 0;
};

function slice(fr: Frame[], t0: number, t1: number): Frame[] {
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

export interface ScoreCfg {
  /** Seconds per beat. */
  spb: number;
  steps: Steps;
  /** Pitch tolerance, cents. */
  ptol: number;
  /** Onset tolerance, ms. */
  ttol: number;
}

/** What scoring needs of a note. */
export type ScoredNote = Pick<Note, "deg" | "t" | "beats">;

/** Score notes[from..to) against the frames. */
export function scoreNotes(frames: Frame[], notes: ScoredNote[], cfg: ScoreCfg, from = 0, to = notes.length): NoteResult[] {
  const { spb, steps, ptol, ttol } = cfg;
  const res: NoteResult[] = [];
  for (let k = from; k < to; k++) {
    const n = notes[k];
    const t0 = n.t * spb;
    const d = n.beats * spb;
    const tc = degCents(n.deg, steps);
    // the settled part of the note: after the slide in, before the slide out
    const mid = slice(frames, t0 + 0.25 * d, t0 + 0.85 * d);
    const v = mid.filter((f) => f.c != null).map((f) => f.c as number);
    const r: NoteResult = { k, deg: n.deg, perr: null, status: "missing", octave: 0, sungDeg: null, drift: null, wobble: null, on: null, pok: false, tok: false };
    if (mid.length && v.length >= Math.max(2, 0.3 * mid.length)) {
      const m = median(v);
      let e = m - tc;
      r.sungDeg = nearestDeg(m, steps).deg;
      r.wobble = 1.4826 * median(v.map((x) => Math.abs(x - m)));
      const oct = Math.round(e / 1200);
      if (oct !== 0 && Math.abs(e - oct * 1200) < 150) {
        r.octave = oct > 0 ? 1 : -1;
        e -= oct * 1200;
        r.status = "octave";
      } else if (Math.abs(e) <= ptol) r.status = "ok";
      else if (Math.abs(e) <= 2 * ptol) r.status = "near";
      else r.status = r.sungDeg !== n.deg && Math.abs(nearestDeg(m, steps).err) < Math.abs(e) / 2 ? "wrong" : "off";
      r.perr = e;
      r.pok = r.status === "ok";
      if (d >= 0.8) {
        const all = slice(frames, t0 + 0.15 * d, t0 + 0.95 * d).filter((f) => f.c != null);
        const third = Math.floor(all.length / 3);
        if (third >= 5) {
          r.drift = median(all.slice(-third).map((f) => f.c as number)) - median(all.slice(0, third).map((f) => f.c as number));
        }
      }
    }
    // onset: when the voice arrives on the note (pitch change), or the dip in level (repeated note)
    const prev = k > 0 ? notes[k - 1] : null;
    const pd = prev ? prev.beats * spb : spb;
    const want = tc + r.octave * 1200;
    if (!prev || prev.deg !== n.deg) {
      const w = slice(frames, t0 - Math.min(0.5 * pd, 0.45), t0 + Math.min(0.6 * d, 0.5));
      const ok = (j: number) => w[j].c != null && Math.abs((w[j].c as number) - want) < 60;
      for (let i = 0; i + 2 < w.length; i++) {
        if (ok(i) && ok(i + 1) && ok(i + 2)) {
          r.on = w[i].t - t0;
          break;
        }
      }
    } else {
      const w = slice(frames, t0 - Math.min(0.35 * pd, 0.35), t0 + Math.min(0.35 * d, 0.35));
      if (w.length > 4) {
        let mi = 0;
        for (let i = 1; i < w.length; i++) if (w[i].r < w[mi].r) mi = i;
        const med = median(w.map((f) => f.r));
        if (w[mi].r < 0.7 * med) r.on = w[mi].t - t0;
      }
    }
    r.tok = r.on != null && Math.abs(r.on * 1000) <= ttol;
    res.push(r);
  }
  return res;
}

export interface Verdict {
  pass: boolean;
  /** Note indices (k) that have to be sung again. */
  bad: number[];
  /** The whole phrase sits this many cents off (the singer lost Ни), or null. */
  shift: number | null;
  /** What to tell the singer, most important first. */
  say: string[];
}

export interface JudgeCfg {
  ptol: number;
  /** true: every note within the tolerance; false: up to twice the tolerance still passes. */
  strict: boolean;
  /** Long-note exercise: a held note that moves more than this many cents fails. */
  hold?: number;
}

const stepWord = (n: number): string => (Math.abs(n) === 1 ? "една стъпка" : Math.abs(n) + " стъпки");

/** Decide whether a phrase was sung well enough, and say what was wrong. */
export function judge(res: NoteResult[], cfg: JudgeCfg): Verdict {
  const bad: number[] = [];
  const say: string[] = [];
  const sung = res.filter((r) => r.perr != null && r.octave === 0);
  const errs = sung.map((r) => r.perr as number);
  let shift: number | null = null;
  if (errs.length >= 3) {
    const m = median(errs);
    const spread = 1.4826 * median(errs.map((e) => Math.abs(e - m)));
    if (Math.abs(m) > cfg.ptol && spread < cfg.ptol) shift = m;
  }
  const octs = res.filter((r) => r.status === "octave");
  if (octs.length && octs.length >= 0.6 * res.length) {
    say.push(octs[0].octave < 0 ? "Пееш цялата фраза една октава по-ниско. Чуй началния тон и започни от него." : "Пееш цялата фраза една октава по-високо. Чуй началния тон и започни от него.");
  }
  if (shift != null) {
    say.push(`Целият ред е с около ${Math.round(Math.abs(shift))} цента по-${shift > 0 ? "високо" : "ниско"}: изгубил си основата. Слушай исона, преди да започнеш.`);
  }
  for (const r of res) {
    const good = r.status === "ok" || (!cfg.strict && r.status === "near");
    const sag = cfg.hold != null && r.drift != null && Math.abs(r.drift) > cfg.hold;
    if (good && !sag) continue;
    bad.push(r.k);
    if (say.length >= 4) continue;
    const name = degName(r.deg);
    const no = `Нота ${r.k + 1} (${name})`;
    if (good) {
      const d = r.drift as number;
      say.push(`${no}: тонът ${d < 0 ? "пада" : "се качва"} с ${Math.round(Math.abs(d))} цента, докато го държиш. Целта е под ${cfg.hold}. Дръж опората до края.`);
    } else if (r.status === "missing") say.push(`${no} не се чу.`);
    else if (r.status === "octave") {
      if (!(octs.length >= 0.6 * res.length)) say.push(`${no}: вярна нота, но една октава по-${r.octave < 0 ? "ниско" : "високо"}.`);
    } else if (r.status === "wrong" && r.sungDeg != null) {
      const diff = r.sungDeg - r.deg;
      say.push(`${no}: изпя ${degName(r.sungDeg)}, ${stepWord(diff)} по-${diff > 0 ? "високо" : "ниско"}.`);
    } else if (shift == null && r.perr != null) {
      const extra = mod7(r.deg) === 2 || mod7(r.deg) === 6 ? ` ${degName(r.deg)} е по-ниско, отколкото на пианото.` : "";
      say.push(`${no}: с ${Math.round(Math.abs(r.perr))} цента по-${r.perr > 0 ? "високо" : "ниско"}.${r.perr > 0 ? extra : ""}`);
    }
  }
  if (cfg.hold != null) {
    const shaky = res.filter((r) => r.wobble != null && r.drift != null && r.wobble > 1.5 * cfg.ptol);
    if (shaky.length && say.length < 4) {
      const r = shaky.reduce((a, b) => ((b.wobble as number) > (a.wobble as number) ? b : a));
      say.push(`${degName(r.deg)} трепери с ±${Math.round(r.wobble as number)} цента. Пей по-тихо и с отпусната челюст.`);
    }
  }
  const drifting = cfg.hold != null ? [] : res.filter((r) => r.drift != null && Math.abs(r.drift) > 1.5 * cfg.ptol);
  if (drifting.length && say.length < 4) {
    const r = drifting[0];
    say.push(`${degName(r.deg)}: тонът ${(r.drift as number) < 0 ? "пада" : "се качва"} с ${Math.round(Math.abs(r.drift as number))} цента, докато го държиш.`);
  }
  return { pass: bad.length === 0, bad, shift, say };
}

/**
 * Line up a free recording with the exercise: find the start offset (seconds) and the
 * tempo scale that put most of the sung pitch on the written notes.
 */
export function align(frames: Frame[], notes: Note[], spb: number, steps: Steps): { off: number; sc: number; q: number } {
  const v = frames.filter((f, i) => f.c != null && i % 4 === 0);
  if (!v.length || !notes.length) return { off: 0, sc: 1, q: 0 };
  const tgt = notes.map((n) => ({ a: n.t, b: n.t + n.beats, c: degCents(n.deg, steps) }));
  const total = tgt[tgt.length - 1].b;
  const T = (x: number): number | null => {
    if (x < 0 || x > total) return null;
    let lo = 0;
    let hi = tgt.length - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (tgt[m].a <= x) lo = m;
      else hi = m - 1;
    }
    return tgt[lo].c;
  };
  let best = { q: -1, off: 0, sc: 1 };
  const tmax = v[v.length - 1].t;
  for (let sc = 0.8; sc <= 1.251; sc += 0.025) {
    const s2 = spb * sc;
    for (let off = -1; off <= Math.max(1, tmax - 1); off += 0.05) {
      let q = 0;
      for (const f of v) {
        const c = T((f.t - off) / s2);
        if (c != null && Math.abs((f.c as number) - c) < 50) q++;
      }
      if (q > best.q) best = { q, off, sc };
    }
  }
  return best;
}
