/**
 * Suppress electrical hum only after hearing it in isolation. Each 100 ms spans
 * exactly five 50 Hz and six 60 Hz cycles. Project onto both frequencies and their
 * second harmonics, then subtract only a matching background template. In contrast
 * to permanent notch filters this leaves a singer's own 100 / 120 Hz intact.
 */
export class MainsFilter {
  private readonly size: number;
  private readonly basis: Float32Array[];
  private readonly sums = new Float64Array(8);
  private readonly model = new Float64Array(4);
  private pos = 0;
  private power = 0;
  private active = -1;

  constructor(sr: number) {
    this.size = Math.round(sr / 10);
    this.basis = [50, 100, 60, 120].flatMap(hz => {
      const w = 2 * Math.PI * hz / sr;
      return [Math.sin, Math.cos].map(fn => Float32Array.from({ length: this.size }, (_, i) => fn(i * w)));
    });
  }

  process(x: number): number {
    const i = this.pos++;
    this.power += x * x;
    for (let k = 0; k < 8; k++) this.sums[k] += this.basis[k][i] * x;
    if (this.active >= 0) {
      for (let k = 0; k < 4; k++) x -= this.model[k] * this.basis[this.active + k][i];
    }
    if (this.pos === this.size) this.update();
    return x;
  }

  private update(): void {
    const scale = 2 / this.size;
    const s = this.sums;
    for (let k = 0; k < 8; k++) s[k] *= scale;
    const energy = this.power * scale;
    let match = -1;
    for (let j = 0; j < 8; j += 4) {
      const fundamental = s[j] ** 2 + s[j + 1] ** 2;
      const total = fundamental + s[j + 2] ** 2 + s[j + 3] ** 2;
      if (fundamental > 1e-6 && fundamental > energy * 0.3 && total > energy * 0.85) match = j;
    }
    if (match >= 0) {
      this.active = match;
      for (let k = 0; k < 4; k++) this.model[k] = s[match + k];
    } else if (this.active >= 0) {
      // Keep the template under a voice, but discard it if the hum disappears.
      const a = this.model[0], b = this.model[1];
      if (a * s[this.active] + b * s[this.active + 1] < 0.5 * (a * a + b * b)) this.active = -1;
    }
    this.pos = this.power = 0;
    s.fill(0);
  }
}
