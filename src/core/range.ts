/**
 * The singer's range and the base pitch (Ни) that suits it.
 * Feed it the pitch of a few seconds of singing from the lowest to the highest
 * comfortable note; it answers where the voice sits and where Ни should be.
 */
import { hzToMidi, midiToHz, western } from "./scale";

export interface VoiceRange {
  lowHz: number;
  highHz: number;
  /** Semitones between them. */
  span: number;
}

/** Range from tracked pitch: only steady, confident frames count; the extremes are trimmed. */
export function measureRange(frames: { hz: number; conf: number }[]): VoiceRange | null {
  const m: number[] = [];
  for (let i = 2; i < frames.length; i++) {
    const a = frames[i - 2];
    const b = frames[i - 1];
    const c = frames[i];
    if (a.hz <= 0 || b.hz <= 0 || c.hz <= 0 || c.conf < 0.8) continue;
    // a held or slowly gliding tone, not a crack or a consonant
    if (Math.abs(1200 * Math.log2(c.hz / b.hz)) > 40 || Math.abs(1200 * Math.log2(b.hz / a.hz)) > 40) continue;
    m.push(hzToMidi(c.hz));
  }
  if (m.length < 60) return null;
  m.sort((x, y) => x - y);
  const lo = m[Math.floor(0.03 * m.length)];
  const hi = m[Math.floor(0.97 * m.length)];
  return { lowHz: midiToHz(lo), highHz: midiToHz(hi), span: hi - lo };
}

const TYPES: [string, number][] = [
  ["бас", 52],
  ["баритон", 57],
  ["тенор", 60],
  ["алт", 65],
  ["мецосопран", 69],
  ["сопран", 72],
];

export interface NiAdvice {
  niHz: number;
  /** "C♯3", "до♯ на малка октава". */
  letter: string;
  bg: string;
  voice: string;
  /** Plain-language notes and warnings. */
  notes: string[];
  /** Does the range hold the whole octave Ни–Ни′, and the notes around it? */
  fitsOctave: boolean;
  fitsAll: boolean;
}

/** Where Ни should be so that Ни–Ни′ (and a little below and above) sits inside the voice. */
export function adviseNi(r: VoiceRange): NiAdvice {
  const lo = hzToMidi(r.lowHz);
  const hi = hzToMidi(r.highHz);
  const S = hi - lo;
  const BELOW = 3; // the exercises go down to Ке₋
  const ABOVE = 14; // and up to Па′
  let ni: number;
  const notes: string[] = [];
  const fitsAll = S >= BELOW + ABOVE;
  const fitsOctave = S >= 12;
  if (fitsAll) {
    // leave more room above than below: the upper notes tire the voice first
    ni = lo + BELOW + 0.35 * (S - BELOW - ABOVE);
  } else if (fitsOctave) {
    ni = lo + 0.5 * (S - 12);
    notes.push("Октавата Ни–Ни′ се събира, но нотите под Ни (Зо₋, Ке₋) и над Ни′ ще са на ръба на гласа ти. Не ги форсирай.");
  } else {
    ni = lo + 1;
    notes.push(`Измереният обхват е ${S.toFixed(0)} полутона, под една октава. Започни с Ни–Ди и измери пак, след като се разпееш: плъзни гласа от най-ниското до най-високото.`);
  }
  ni = Math.round(ni);
  const center = (lo + hi) / 2;
  const voice = TYPES.reduce((b, t) => (Math.abs(t[1] - center) < Math.abs(b[1] - center) ? t : b))[0];
  const niHz = midiToHz(ni);
  const w = western(niHz);
  if (niHz < 123) notes.push("Това е ниска основа. Ако на клироса пеете по-високо, попитай учителя кой тон да е Ни.");
  return { niHz: Math.round(niHz * 10) / 10, letter: w.letter, bg: w.bg, voice, notes, fitsOctave, fitsAll };
}

/** The low-voice drill aims one note below the lowest note reached so far (start: Ке₋). */
export function lowGoal(low: number | null): number {
  return low == null ? -2 : Math.max(-7, Math.min(-1, low - 1));
}

/** Three-note steps down, Ву Па Ни, Па Ни Зо₋, … to the goal, then back to Ни. */
export function lowDrill(goal: number): number[] {
  const out: number[] = [];
  for (let s = 0; s >= goal; s--) out.push(s + 2, s + 1, s);
  for (let d = goal + 1; d <= 0; d++) out.push(d);
  return out;
}

/** A single sustained Ни. Ignore brief dropouts and a few outliers but never
 * average together different notes or join singing across a long pause. */
export function stableNi(frames: { hz: number; t: number; conf: number }[]): number | null {
  if (!frames.length) return null;
  const end = frames[frames.length - 1].t;
  const voiced = frames.filter(f => f.t >= end - 1.8 && f.hz > 0 && f.conf >= 0.8);
  if (!voiced.length || end - voiced.at(-1)!.t > 0.08 || end - voiced[0].t < 1.6) return null;
  if (voiced.some((f, i) => i > 0 && f.t - voiced[i - 1].t > 0.12)) return null;
  const hz = voiced.map(f => f.hz).sort((a, b) => a - b);
  const mid = hz[hz.length >> 1];
  const span = 1200 * Math.log2(hz[Math.floor(0.9 * hz.length)] / hz[Math.floor(0.1 * hz.length)]);
  return span <= 90 && mid >= 60 && mid <= 400 ? Math.round(mid * 10) / 10 : null;
}
