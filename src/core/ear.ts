/**
 * Ear training without singing: hearing small differences, and naming a note after the ison.
 *
 * The pitch game is a staircase: the difference shrinks after a right answer and grows
 * after a wrong one, so it settles where the ear is no longer sure. The level it settles on
 * (mean of the last turning points) is the result.
 */
export class Staircase {
  cents: number;
  readonly turns: number[] = [];
  private lastDir = 0;
  right = 0;
  asked = 0;

  constructor(
    start = 100,
    private readonly lo = 4,
    private readonly hi = 200,
  ) {
    this.cents = start;
  }

  answer(ok: boolean): void {
    this.asked++;
    if (ok) this.right++;
    const dir = ok ? -1 : 1;
    if (this.lastDir && dir !== this.lastDir) this.turns.push(this.cents);
    this.lastDir = dir;
    this.cents = Math.max(this.lo, Math.min(this.hi, ok ? this.cents * 0.75 : this.cents * 1.5));
  }

  /** Smallest difference heard reliably, cents. */
  threshold(): number {
    const t = this.turns.slice(-4);
    if (!t.length) return this.cents;
    return t.reduce((a, b) => a + b, 0) / t.length;
  }
}

/** A question for "higher or lower": the second tone is `cents` above (+) or below (−) the first. */
export function pitchQuestion(cents: number, rnd: () => number = Math.random): { base: number; diff: number } {
  // the first tone is somewhere in the main octave, so it is not always the same reference
  const base = Math.round(rnd() * 900);
  return { base, diff: rnd() < 0.5 ? -cents : cents };
}

/**
 * Notes for "which note is it", from Ни to Ни′. Early rounds keep to Ни, Га, Ди, Ни′ (the
 * pillars), then the whole octave. No note twice in a row.
 */
export function noteQuestions(n: number, rnd: () => number = Math.random, review: number[] = []): number[] {
  const out: number[] = [];
  const easy = [0, 3, 4, 7];
  while (out.length < n) {
    const pool = out.length < Math.min(4, n / 2) ? easy : [0, 1, 2, 3, 4, 5, 6, 7];
    const choices = pool.filter(d => d !== out.at(-1));
    const due = review.find(d => choices.includes(d) && !out.includes(d));
    out.push(due ?? choices[Math.floor(rnd() * choices.length)]);
  }
  return out;
}
