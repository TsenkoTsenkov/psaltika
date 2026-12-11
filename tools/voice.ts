/**
 * A small singing-voice synthesiser with exact ground truth, for tests and benchmarks.
 * Additive harmonics shaped by vowel formants, with jitter, shimmer, breath and room noise.
 */
export type Vowel = "a" | "o" | "e" | "i" | "u";
export interface Seg {
  /** 0 = silence. */
  hz: number;
  dur: number;
  vowel?: Vowel;
  amp?: number;
}
export interface VoiceOpts {
  sr?: number;
  /** Seconds to slide between two consecutive voiced notes. */
  glide?: number;
  /** Cycle-to-cycle pitch perturbation, fraction (0.004 = 0.4 %). */
  jitter?: number;
  shimmer?: number;
  vibratoCents?: number;
  vibratoHz?: number;
  /** Background noise level relative to the voice, dB (e.g. -30). */
  noiseDb?: number;
  /** Mains hum amplitude (50 Hz + 100 Hz). */
  hum?: number;
  /** Breath noise mixed into the voice, fraction. */
  breath?: number;
  seed?: number;
  level?: number;
  /** First formant follows this multiple of the pitch (2 = a loud second harmonic: the octave-up trap). */
  f1Track?: number;
  /** Odd harmonics above the first attenuated by this many dB (signal looks periodic at half the period). */
  oddDb?: number;
  /** Fundamental attenuated by this many dB (small microphones roll off the bass). */
  h1Db?: number;
  /** Every second glottal cycle weaker by this fraction (creaky voice: the octave-down trap). */
  subharm?: number;
  /** Each note starts with a consonant: 55 ms of noise (unvoiced) or a quiet murmur (voiced), alternating. */
  syllables?: boolean;
}

const FORMANTS: Record<Vowel, [number, number][]> = {
  a: [[730, 90], [1090, 110], [2440, 160], [3400, 200]],
  o: [[570, 80], [840, 100], [2410, 160], [3300, 200]],
  e: [[530, 70], [1840, 120], [2480, 160], [3400, 200]],
  i: [[270, 60], [2290, 130], [3010, 180], [3600, 220]],
  u: [[300, 60], [870, 100], [2240, 160], [3300, 200]],
};

function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) / 4294967296) * 2 - 1;
  };
}

function formantGain(f: number, v: Vowel, f1?: number): number {
  let g = 1;
  for (const [F0, B0] of FORMANTS[v]) {
    const first = F0 === FORMANTS[v][0][0];
    const F = first && f1 ? f1 : F0;
    const B = first && f1 ? 60 : B0;
    const r = f / F;
    g *= 1 / Math.sqrt((1 - r * r) ** 2 + ((f * B) / (F * F)) ** 2);
  }
  return g;
}

export function synthVoice(segs: Seg[], o: VoiceOpts = {}): { x: Float32Array; f0: Float32Array; sr: number } {
  const sr = o.sr ?? 48000;
  const glide = o.glide ?? 0.05;
  const total = segs.reduce((a, s) => a + s.dur, 0);
  const N = Math.round(total * sr);
  const x = new Float32Array(N);
  const f0 = new Float32Array(N);
  const amp = new Float32Array(N);
  const vow: Vowel[] = [];
  // target pitch and amplitude per sample
  let n = 0;
  const bounds: { a: number; b: number; s: Seg }[] = [];
  for (const s of segs) {
    const len = Math.round(s.dur * sr);
    bounds.push({ a: n, b: Math.min(N, n + len), s });
    n += len;
  }
  bounds.forEach((bd, k) => {
    const prev = k > 0 ? bounds[k - 1].s : null;
    const g = Math.round(glide * sr);
    for (let i = bd.a; i < bd.b; i++) {
      if (bd.s.hz <= 0) continue;
      let f = bd.s.hz;
      if (prev && prev.hz > 0 && i - bd.a < g) {
        const u = (i - bd.a) / g;
        const w = 0.5 - 0.5 * Math.cos(Math.PI * u);
        f = prev.hz * (bd.s.hz / prev.hz) ** w;
      }
      f0[i] = f;
      // 25 ms attack after silence, 40 ms release before silence
      let a = bd.s.amp ?? 1;
      const next = k + 1 < bounds.length ? bounds[k + 1].s : null;
      if (!prev || prev.hz <= 0) a *= Math.min(1, (i - bd.a) / (0.025 * sr));
      if (!next || next.hz <= 0) a *= Math.min(1, (bd.b - i) / (0.04 * sr));
      amp[i] = a;
    }
    vow.push(bd.s.vowel ?? "a");
  });
  const rnd = rng(o.seed ?? 7);
  const jit = o.jitter ?? 0.002;
  const shim = o.shimmer ?? 0.03;
  const vibC = o.vibratoCents ?? 0;
  const vibF = o.vibratoHz ?? 5.5;
  let phase = 0;
  let jf = 0;
  let sh = 0;
  let seg = 0;
  let peak = 0;
  let gains: number[] = [];
  let gainsFor = -1;
  let cycle = 0;
  for (let i = 0; i < N; i++) {
    while (seg + 1 < bounds.length && i >= bounds[seg].b) seg++;
    if (f0[i] <= 0) {
      phase = 0;
      continue;
    }
    // slow random walk for jitter and shimmer
    jf = 0.9995 * jf + 0.0005 * rnd() * 110;
    sh = 0.99 * sh + 0.01 * rnd() * 20;
    let f = f0[i] * (1 + jit * jf);
    if (vibC) f *= 2 ** ((vibC * Math.sin((2 * Math.PI * vibF * i) / sr)) / 1200);
    f0[i] = f;
    phase += f / sr;
    if (phase > 1) {
      phase -= 1;
      cycle++;
    }
    const v = vow[seg];
    const H = Math.min(60, Math.floor((0.45 * sr) / f));
    // formant gains change slowly: recompute every 64 samples
    if ((i & 63) === 0 || gainsFor !== seg || gains.length < H) {
      gains = [];
      let norm = 0;
      for (let h = 1; h <= H; h++) {
        let g = formantGain(h * f, v, o.f1Track ? o.f1Track * f : undefined) / h;
        if (o.oddDb && h % 2 === 1) g *= 10 ** (-o.oddDb / 20);
        if (o.h1Db && h === 1) g *= 10 ** (-o.h1Db / 20);
        gains.push(g);
        norm += g * g;
      }
      // vowels differ in colour, not much in loudness
      norm = Math.sqrt(norm);
      for (let h = 0; h < H; h++) gains[h] /= norm;
      gainsFor = seg;
    }
    let s = 0;
    const tp = 2 * Math.PI * phase;
    for (let h = 1; h <= H; h++) s += gains[h - 1] * Math.sin(h * tp + h * 0.7);
    s *= amp[i] * (1 + shim * sh);
    if (o.subharm && cycle % 2) s *= 1 - o.subharm;
    if (o.syllables) {
      const into = i - bounds[seg].a;
      const cons = Math.round(0.055 * sr);
      if (into < cons) {
        if (seg % 2) {
          // unvoiced consonant: noise only, and no pitch to report
          s = 0.25 * rnd();
          f0[i] = 0;
        } else s *= 0.25; // voiced consonant: a quiet murmur at the same pitch
      }
    }
    x[i] = s;
    if (Math.abs(s) > peak) peak = Math.abs(s);
  }
  const level = o.level ?? 0.25;
  const k = peak > 0 ? level / peak : 1;
  let pow = 0;
  let cnt = 0;
  for (let i = 0; i < N; i++) {
    x[i] *= k;
    if (f0[i] > 0) {
      pow += x[i] * x[i];
      cnt++;
    }
  }
  const vrms = Math.sqrt(pow / Math.max(1, cnt));
  const breath = o.breath ?? 0.02;
  const nz = o.noiseDb == null ? 0 : vrms * 10 ** (o.noiseDb / 20);
  const hum = o.hum ?? 0;
  let lp = 0;
  for (let i = 0; i < N; i++) {
    const w = rnd();
    lp = 0.7 * lp + 0.3 * w;
    if (f0[i] > 0) x[i] += breath * vrms * 3 * lp * amp[i];
    x[i] += nz * 1.73 * w; // uniform noise: rms = amplitude / sqrt(3)
    if (hum) x[i] += hum * (Math.sin((2 * Math.PI * 50 * i) / sr) + 0.5 * Math.sin((2 * Math.PI * 100 * i) / sr + 1));
  }
  return { x, f0, sr };
}

/** 16-bit mono WAV bytes. */
export function wavBytes(x: Float32Array, sr: number): Uint8Array {
  const buf = new ArrayBuffer(44 + x.length * 2);
  const dv = new DataView(buf);
  const w = (o: number, s: string) => [...s].forEach((c, i) => dv.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF");
  dv.setUint32(4, 36 + x.length * 2, true);
  w(8, "WAVEfmt ");
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true);
  dv.setUint16(22, 1, true);
  dv.setUint32(24, sr, true);
  dv.setUint32(28, sr * 2, true);
  dv.setUint16(32, 2, true);
  dv.setUint16(34, 16, true);
  w(36, "data");
  dv.setUint32(40, x.length * 2, true);
  for (let i = 0; i < x.length; i++) dv.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x[i])) * 32767, true);
  return new Uint8Array(buf);
}
