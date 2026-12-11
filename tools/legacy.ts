/** The pitch code of the single-file app, kept verbatim as the baseline for benchmarks. */
export function yin(buf: Float32Array, sr: number, fmin = 60, fmax = 700): [number, number, number] {
  let x = buf;
  let r = sr;
  if (sr >= 32000) {
    const n = buf.length >> 1;
    x = new Float32Array(n);
    for (let i = 0; i < n; i++) x[i] = (buf[2 * i] + buf[2 * i + 1]) * 0.5;
    r = sr / 2;
  }
  const N = x.length;
  let rms = 0;
  for (let i = 0; i < N; i++) rms += x[i] * x[i];
  rms = Math.sqrt(rms / N);
  if (rms < 0.004) return [0, rms, 1];
  const maxT = Math.min((N >> 1) - 2, Math.ceil(r / fmin));
  const minT = Math.max(2, Math.floor(r / fmax));
  const W = N - maxT - 2;
  const cm = new Float32Array(maxT + 2);
  cm[0] = 1;
  let run = 0;
  for (let t = 1; t <= maxT + 1; t++) {
    let s = 0;
    for (let i = 0; i < W; i++) {
      const d = x[i] - x[i + t];
      s += d * d;
    }
    run += s;
    cm[t] = run ? (s * t) / run : 1;
  }
  let T = -1;
  for (let t = minT; t < maxT; t++) {
    if (cm[t] < 0.12) {
      while (t + 1 < maxT && cm[t + 1] < cm[t]) t++;
      T = t;
      break;
    }
  }
  if (T < 0) {
    let b = minT;
    for (let t = minT; t < maxT; t++) if (cm[t] < cm[b]) b = t;
    if (cm[b] < 0.3 && b > minT) T = b;
    else return [0, rms, cm[b]];
  }
  const a = cm[T - 1];
  const b = cm[T];
  const c = cm[T + 1];
  const den = a - 2 * b + c;
  const sh = den ? (0.5 * (a - c)) / den : 0;
  return [r / (T + sh), rms, b];
}

export function smoother(): (c: number | null) => number | null {
  const h: (number | null)[] = [];
  let slip = 0;
  const med = (a: number[]) => {
    const s = [...a].sort((x, y) => x - y);
    return s[s.length >> 1];
  };
  return (c) => {
    if (c != null) {
      const v = h.filter((x): x is number => x != null);
      if (v.length >= 2) {
        const m = med(v);
        const up = Math.abs(c - m - 1200) < 150;
        const dn = Math.abs(c - m + 1200) < 150;
        if ((up || dn) && slip < 8) {
          c += up ? -1200 : 1200;
          slip++;
        } else slip = 0;
      }
    }
    h.push(c);
    if (h.length > 5) h.shift();
    const l = h.slice(-3).filter((x): x is number => x != null);
    return l.length >= 2 ? med(l) : null;
  };
}

/** The old live path: a 4096-sample snapshot read on every animation frame (60 Hz), then smoothed. */
export function legacyTrack(x: Float32Array, sr: number, ni: number): { t: number; hz: number }[] {
  const out: { t: number; hz: number }[] = [];
  const sm = smoother();
  const N = 4096;
  for (let tt = N / sr; tt < x.length / sr; tt += 1 / 60) {
    const e = Math.floor(tt * sr);
    const [f] = yin(x.subarray(e - N, e), sr, ni * 0.42, ni * 4.6);
    const c = sm(f ? 1200 * Math.log2(f / ni) : null);
    // the old code stamped frames with half the window plus 20 ms
    out.push({ t: tt - N / 2 / sr, hz: c == null ? 0 : ni * 2 ** (c / 1200) });
  }
  return out;
}
