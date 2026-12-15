/**
 * Accuracy benchmark of the pitch tracker on synthetic singing with exact ground truth,
 * next to the tracker of the old single-file app. Run: npm run bench
 */
import { PitchEngine, type PitchFrame } from "../src/core/pitch/engine";
import { legacyTrack } from "./legacy";
import { synthVoice, type Seg, type Vowel, type VoiceOpts } from "./voice";

export interface Stats {
  frames: number;
  /** Voiced frames reported unvoiced, %. */
  miss: number;
  /** Frames more than 50 cents off, % of the voiced frames detected. */
  gross: number;
  /** Frames within 100 cents of an octave above/below, %. */
  octave: number;
  /** Median |error| in cents over non-gross frames. */
  med: number;
  p95: number;
  /** Silent frames reported voiced, %. */
  falseAlarm: number;
}

export function evaluate(frames: { t: number; hz: number }[], f0: Float32Array, sr: number, guard = 0.06): Stats {
  let voiced = 0;
  let miss = 0;
  let gross = 0;
  let oct = 0;
  let silent = 0;
  let fa = 0;
  const errs: number[] = [];
  const g = Math.round(guard * sr);
  for (const f of frames) {
    const i = Math.round(f.t * sr);
    if (i < g || i >= f0.length - g) continue;
    // the tracker reports the average pitch over its window: compare with the local mean
    let truth = f0[i];
    if (truth > 0) {
      const h = Math.round(0.012 * sr);
      let acc = 0;
      let n = 0;
      for (let j = i - h; j <= i + h; j += 16) {
        if (f0[j] > 0) {
          acc += Math.log2(f0[j]);
          n++;
        }
      }
      truth = 2 ** (acc / n);
    }
    // skip frames near a note boundary or onset: the truth is ambiguous there
    const a = f0[i - g];
    const b = f0[i + g];
    const steady = truth > 0 ? a > 0 && b > 0 && Math.abs(1200 * Math.log2(a / b)) < 60 : a === 0 && b === 0;
    if (!steady) continue;
    if (truth > 0) {
      voiced++;
      if (f.hz <= 0) {
        miss++;
        continue;
      }
      const e = 1200 * Math.log2(f.hz / truth);
      if (Math.abs(Math.abs(e) - 1200) < 100) oct++;
      if (Math.abs(e) > 50) gross++;
      else errs.push(Math.abs(e));
    } else {
      silent++;
      if (f.hz > 0) fa++;
    }
  }
  errs.sort((x, y) => x - y);
  const q = (p: number) => (errs.length ? errs[Math.min(errs.length - 1, Math.floor(p * errs.length))] : NaN);
  return {
    frames: voiced,
    miss: (100 * miss) / Math.max(1, voiced),
    gross: (100 * gross) / Math.max(1, voiced - miss),
    octave: (100 * oct) / Math.max(1, voiced - miss),
    med: q(0.5),
    p95: q(0.95),
    falseAlarm: (100 * fa) / Math.max(1, silent),
  };
}

/** Track as the app does: search around Ни, optionally knowing the singer's range. */
export function track(x: Float32Array, sr: number, ni: number, range?: boolean): PitchFrame[] {
  const eng = new PitchEngine(sr, { fmin: ni * 0.45, fmax: ni * 4.6 });
  if (range) eng.setRange(ni * 0.7, ni * 2.4);
  const out: PitchFrame[] = [];
  eng.onSettled = (f) => out.push(f);
  eng.push(x);
  eng.flush();
  return out;
}

const VOWELS: Vowel[] = ["a", "o", "e", "i", "u"];
/** A diatonic ladder up and down from Ни with every vowel, separated by short rests. */
export function ladder(ni: number, noteDur = 0.5): Seg[] {
  const cents = [0, 200, 366.7, 500, 700, 900, 1066.7, 1200];
  const order = [...cents, ...cents.slice(0, -1).reverse()];
  const segs: Seg[] = [{ hz: 0, dur: 0.4 }];
  order.forEach((c, k) => {
    segs.push({ hz: ni * 2 ** (c / 1200), dur: noteDur, vowel: VOWELS[k % 5] });
    if (k % 4 === 3) segs.push({ hz: 0, dur: 0.25 });
  });
  segs.push({ hz: 0, dur: 0.5 });
  return segs;
}

export const CASES: { name: string; ni: number; opts: VoiceOpts; range?: boolean }[] = [
  { name: "бас, Ни=98 Hz, чисто", ni: 98, opts: { noiseDb: -40 } },
  { name: "баритон, Ни=138.6 Hz, чисто", ni: 138.6, opts: { noiseDb: -40 } },
  { name: "баритон, стаен шум −20 dB", ni: 138.6, opts: { noiseDb: -20 } },
  { name: "баритон, силен шум −10 dB", ni: 138.6, opts: { noiseDb: -10 } },
  { name: "баритон, вибрато ±35 ц", ni: 138.6, opts: { noiseDb: -30, vibratoCents: 35 } },
  { name: "баритон, брум 50 Hz", ni: 138.6, opts: { noiseDb: -30, hum: 0.004 } },
  { name: "тенор, Ни=185 Hz, шум −20 dB", ni: 185, opts: { noiseDb: -20 } },
  { name: "женски, Ни=262 Hz, шум −20 dB", ni: 262, opts: { noiseDb: -20 } },
  { name: "висок женски, Ни=330 Hz", ni: 330, opts: { noiseDb: -25 } },
  { name: "тих глас, пик 0.003", ni: 138.6, opts: { level: 0.003, noiseDb: -25 } },
  { name: "силен брум 50 + 100 Hz", ni: 138.6, opts: { level: 0.1, hum: 0.025 } },
  // the traps
  { name: "срички (съгласни в началото)", ni: 138.6, opts: { noiseDb: -25, syllables: true } },
  { name: "силен втори хармоник (F1 = 2·f0)", ni: 138.6, opts: { noiseDb: -25, f1Track: 2 } },
  { name: "слаби нечетни хармоници −8 dB, известен обхват", ni: 138.6, opts: { noiseDb: -25, oddDb: 8 }, range: true },
  { name: "микрофон без бас (основен тон −12 dB)", ni: 110, opts: { noiseDb: -25, h1Db: 12 }, range: true },
  { name: "скърцащ глас (всеки втори цикъл −20%)", ni: 138.6, opts: { noiseDb: -25, subharm: 0.2 } },
  { name: "телефон: 16 kHz, шум −15 dB", ni: 138.6, opts: { noiseDb: -15, sr: 16000 } },
  { name: "44.1 kHz, срички, шум −15 dB", ni: 185, opts: { noiseDb: -15, sr: 44100, syllables: true } },
];

function fmt(s: Stats): string {
  return `пропуснати ${s.miss.toFixed(1).padStart(5)}%  груби ${s.gross.toFixed(2).padStart(6)}%  октавни ${s.octave.toFixed(2).padStart(5)}%  медиана ${s.med.toFixed(1).padStart(4)} ц  p95 ${s.p95.toFixed(1).padStart(5)} ц  лъжливи ${s.falseAlarm.toFixed(1).padStart(5)}%`;
}

if (process.argv[1] && process.argv[1].endsWith("bench-pitch.ts")) {
  for (const c of CASES) {
    const { x, f0, sr } = synthVoice(ladder(c.ni), { ...c.opts, seed: 11 });
    const t0 = performance.now();
    const neu = track(x, sr, c.ni, c.range);
    const ms = performance.now() - t0;
    const old = legacyTrack(x, sr, c.ni);
    console.log(`\n${c.name}   (${((ms / (x.length / sr)) / 10).toFixed(2)}% от реално време)`);
    console.log("  нов : " + fmt(evaluate(neu, f0, sr)));
    console.log("  стар: " + fmt(evaluate(old, f0, sr)));
  }
}
