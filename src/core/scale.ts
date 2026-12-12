/**
 * The scale: seven steps measured in moria (72 per octave), degree 0 = Ни.
 * A degree is an integer; 7 = Ни′ (upper), -1 = Зо₋ (below the base Ни).
 */
export const NAMES = ["Ни", "Па", "Ву", "Га", "Ди", "Ке", "Зо"] as const;
export type Steps = number[];
export const DIATONIC: Steps = [12, 10, 8, 12, 12, 10, 8];

/**
 * The scales of the Patriarchal Commission (1881), all written from Ни to Ни′ so that the
 * same degree names keep their place. The chromatic and enharmonic ones are usually sung
 * from another base (2nd mode on Ди, 6th on Па, 3rd on Га); the moria between the
 * degrees are what matters here.
 */
export interface ScaleDef {
  id: string;
  n: string;
  steps: Steps;
}
export const SCALES: ScaleDef[] = [
  { id: "diatonic", n: "Диатоничен (1, 4, 5, 8 глас)", steps: DIATONIC },
  { id: "soft", n: "Мек хроматичен (2 глас)", steps: [8, 14, 8, 12, 8, 14, 8] },
  { id: "hard", n: "Твърд хроматичен (6 глас)", steps: [4, 6, 20, 4, 12, 6, 20] },
  { id: "enh", n: "Енхармоничен (3 глас, Зо с ифеса)", steps: [12, 12, 6, 12, 12, 6, 12] },
];

export const mod7 = (d: number): number => ((d % 7) + 7) % 7;
export const octaveOf = (d: number): number => Math.floor(d / 7);

export function degName(d: number): string {
  const o = octaveOf(d);
  return NAMES[mod7(d)] + (o > 0 ? "′".repeat(o) : o < 0 ? "₋".repeat(-o) : "");
}

export function nameDeg(s: string): number | null {
  s = s.trim();
  const base = s.replace(/[′'₋\-]/g, "");
  const i = (NAMES as readonly string[]).indexOf(base);
  if (i < 0) return null;
  const up = (s.match(/[′']/g) || []).length;
  const down = (s.match(/[₋\-]/g) || []).length;
  return (up - down) * 7 + i;
}

/** Cents above Ни (degree 0) for a degree. */
export function degCents(deg: number, steps: Steps): number {
  let c = 0;
  const o = octaveOf(deg);
  const i = mod7(deg);
  for (let k = 0; k < i; k++) c += steps[k];
  return ((o * 72 + c) * 1200) / 72;
}

export const centsOf = (hz: number, ni: number): number => 1200 * Math.log2(hz / ni);
export const hzOfCents = (cents: number, ni: number): number => ni * 2 ** (cents / 1200);
export const hzOfDeg = (deg: number, ni: number, steps: Steps): number => hzOfCents(degCents(deg, steps), ni);

/** The scale degree closest to a pitch given in cents above Ни. */
export function nearestDeg(cents: number, steps: Steps): { deg: number; err: number } {
  const o = Math.floor(cents / 1200);
  let best = o * 7;
  let bestErr = Infinity;
  for (let d = o * 7 - 1; d <= o * 7 + 8; d++) {
    const e = Math.abs(cents - degCents(d, steps));
    if (e < bestErr) {
      bestErr = e;
      best = d;
    }
  }
  return { deg: best, err: cents - degCents(best, steps) };
}

/** Which octave of the scale a degree is in, as the singer should think of it. */
export function octaveLabel(deg: number): string {
  const o = octaveOf(deg);
  if (deg === 7) return "горно Ни′";
  if (o === 0) return "основна октава";
  if (o === 1) return "горна октава";
  if (o === -1) return "под долното Ни";
  return o > 0 ? `${o} октави нагоре` : `${-o} октави надолу`;
}

const W_NAMES = ["до", "до♯", "ре", "ре♯", "ми", "фа", "фа♯", "сол", "сол♯", "ла", "ла♯", "си"];
const W_LETTERS = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
const W_OCT: Record<number, string> = {
  1: "контраоктава",
  2: "голяма октава",
  3: "малка октава",
  4: "първа октава",
  5: "втора октава",
  6: "трета октава",
};

export const hzToMidi = (hz: number): number => 69 + 12 * Math.log2(hz / 440);
export const midiToHz = (m: number): number => 440 * 2 ** ((m - 69) / 12);

/**
 * Fixed heights for Ни to choose from and try: piano semitones from a low bass to a
 * soprano. The label names the voice the height usually suits.
 */
export const NI_PRESETS: { midi: number; voice: string }[] = [
  { midi: 45, voice: "бас" },
  { midi: 46, voice: "" },
  { midi: 47, voice: "баритон" },
  { midi: 48, voice: "" },
  { midi: 49, voice: "по подразбиране" },
  { midi: 50, voice: "тенор" },
  { midi: 51, voice: "" },
  { midi: 52, voice: "висок тенор" },
  { midi: 57, voice: "алт, детски" },
  { midi: 59, voice: "" },
  { midi: 60, voice: "сопран" },
  { midi: 62, voice: "" },
];

/** The preset Ни closest to hz, if hz is within 10 cents of it. */
export function niPresetOf(hz: number): number | null {
  const m = hzToMidi(hz);
  const p = NI_PRESETS.find((x) => Math.abs(x.midi - m) < 0.1);
  return p ? p.midi : null;
}

/** Western (piano) name of a frequency, for orientation: "C♯3", "до♯ на малка октава". */
export function western(hz: number): { letter: string; bg: string; cents: number; midi: number } {
  const m = hzToMidi(hz);
  const r = Math.round(m);
  const pc = ((r % 12) + 12) % 12;
  const oct = Math.floor(r / 12) - 1;
  return {
    letter: W_LETTERS[pc] + oct,
    bg: W_NAMES[pc] + " на " + (W_OCT[oct] || oct + "-та октава"),
    cents: (m - r) * 100,
    midi: m,
  };
}
