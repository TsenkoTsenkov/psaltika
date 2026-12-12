/**
 * The lesson: sing the exercise phrase by phrase, and repeat a phrase until it is right.
 *
 *  - a phrase must be sung clean `passes` times in a row before the next one;
 *  - after `slowAfter` failed tries the tempo drops and the guiding voice comes on,
 *    then the phrase has to be sung clean at full tempo again;
 *  - after `giveUp` failed tries the phrase is marked as a weak spot and the lesson moves on;
 *  - at the end the whole exercise is sung through; phrases that fail there are drilled again.
 */
export interface CoachCfg {
  passes: number;
  slowAfter: number;
  giveUp: number;
  slowFactor: number;
}
export const COACH_DEFAULT: CoachCfg = { passes: 2, slowAfter: 3, giveUp: 7, slowFactor: 0.8 };

export interface CoachTask {
  kind: "phrase" | "final";
  /** Phrase index, or -1 for the final run-through. */
  phrase: number;
  /** Multiplier on the tempo. */
  tempo: number;
  /** The guiding voice is forced on. */
  guide: boolean;
  /** Clean takes so far, and how many are needed. */
  streak: number;
  need: number;
  /** Tries on this phrase so far. */
  tries: number;
}

export type CoachAction = "repeat" | "slower" | "faster" | "next" | "skip" | "final" | "drill" | "done";

export interface CoachReport {
  action: CoachAction;
  /** One line for the singer. */
  text: string;
}

/** Everything a lesson needs to go on after the page is reloaded (plain JSON). */
export interface CoachSnap {
  n: number;
  queue: number[];
  streak: number;
  fails: number;
  tries: number;
  slow: boolean;
  finals: number;
  finalNow: boolean;
  weak: number[];
  attempts: number[];
}

export class Coach {
  private queue: number[];
  private streak = 0;
  private fails = 0;
  private tries = 0;
  private slow = false;
  private finals = 0;
  private finalNow = false;
  finished = false;
  /** Phrases the singer could not get right. */
  readonly weak = new Set<number>();
  /** Tries it took per phrase. */
  readonly attempts: number[];

  constructor(
    private readonly nPhrases: number,
    private readonly cfg: CoachCfg = COACH_DEFAULT,
  ) {
    this.queue = Array.from({ length: nPhrases }, (_, i) => i);
    this.attempts = new Array(nPhrases).fill(0);
    if (nPhrases <= 1) {
      this.queue = [];
      this.finalNow = true;
    }
  }

  snapshot(): CoachSnap {
    return {
      n: this.nPhrases,
      queue: [...this.queue],
      streak: this.streak,
      fails: this.fails,
      tries: this.tries,
      slow: this.slow,
      finals: this.finals,
      finalNow: this.finalNow,
      weak: [...this.weak],
      attempts: [...this.attempts],
    };
  }

  /** A lesson from a snapshot, or null when it does not fit (another exercise, a damaged value). */
  static restore(s: CoachSnap | null | undefined, nPhrases: number, cfg: CoachCfg = COACH_DEFAULT): Coach | null {
    if (!s || s.n !== nPhrases || !Array.isArray(s.queue) || !Array.isArray(s.attempts) || s.attempts.length !== nPhrases) return null;
    const ok = (i: unknown): boolean => Number.isInteger(i) && (i as number) >= 0 && (i as number) < nPhrases;
    if (!s.queue.every(ok) || !(s.weak || []).every(ok)) return null;
    if (!s.finalNow && !s.queue.length) return null;
    const c = new Coach(nPhrases, cfg);
    c.queue = [...s.queue];
    c.streak = s.streak | 0;
    c.fails = s.fails | 0;
    c.tries = s.tries | 0;
    c.slow = !!s.slow;
    c.finals = s.finals | 0;
    c.finalNow = !!s.finalNow;
    for (const w of s.weak || []) c.weak.add(w);
    s.attempts.forEach((a, i) => (c.attempts[i] = a | 0));
    return c;
  }

  task(): CoachTask {
    if (this.finalNow) return { kind: "final", phrase: -1, tempo: 1, guide: false, streak: 0, need: 1, tries: this.finals };
    return { kind: "phrase", phrase: this.queue[0], tempo: this.slow ? this.cfg.slowFactor : 1, guide: this.slow, streak: this.streak, need: this.cfg.passes, tries: this.tries };
  }

  /** Report a take. `badPhrases` matters for the final run-through: the phrases that had wrong notes. */
  report(pass: boolean, badPhrases: number[] = []): CoachReport {
    if (this.finalNow) {
      this.finals++;
      if (pass) {
        this.finished = true;
        return { action: "done", text: "Цялото упражнение е чисто. Браво!" };
      }
      if (this.finals >= 3 || !badPhrases.length) {
        this.finished = true;
        badPhrases.forEach((p) => this.weak.add(p));
        return { action: "done", text: "Край на урока. Слабите места са отбелязани, започни с тях следващия път." };
      }
      this.finalNow = false;
      this.queue = [...badPhrases];
      this.reset();
      return { action: "drill", text: "В цялото упражнение имаше грешки. Връщаме се на тези редове." };
    }
    const p = this.queue[0];
    this.tries++;
    this.attempts[p]++;
    if (pass) {
      this.fails = 0;
      this.streak++;
      if (this.slow) {
        this.slow = false;
        this.streak = 0;
        return { action: "faster", text: "Чисто на бавно темпо. Сега същото в нормалното темпо." };
      }
      if (this.streak < this.cfg.passes) return { action: "repeat", text: `Чисто! Още ${this.cfg.passes - this.streak === 1 ? "веднъж" : this.cfg.passes - this.streak + " пъти"} за затвърждаване.` };
      this.weak.delete(p);
      return this.advance("Чисто. Продължаваме със следващия ред.");
    }
    this.streak = 0;
    this.fails++;
    if (this.fails >= this.cfg.giveUp) {
      this.weak.add(p);
      const r = this.advance("Този ред остава за следващия път. Продължаваме.");
      return { action: r.action === "next" ? "skip" : r.action, text: r.text };
    }
    if (this.fails === this.cfg.slowAfter && !this.slow) {
      this.slow = true;
      return { action: "slower", text: "Пробваме по-бавно и с водещ глас." };
    }
    return { action: "repeat", text: "Още веднъж същия ред." };
  }

  /** The singer asks to leave the current phrase for later. */
  skip(): CoachReport {
    if (this.finalNow) {
      this.finished = true;
      return { action: "done", text: "Край на урока." };
    }
    this.weak.add(this.queue[0]);
    const r = this.advance("Пропуснат ред. Отбелязан е като слабо място.");
    return { action: r.action === "next" ? "skip" : r.action, text: r.text };
  }

  private reset(): void {
    this.streak = 0;
    this.fails = 0;
    this.tries = 0;
    this.slow = false;
  }

  private advance(text: string): CoachReport {
    this.queue.shift();
    this.reset();
    if (!this.queue.length) {
      this.finalNow = true;
      return { action: "final", text: this.nPhrases > 1 ? "Всички редове минаха. Сега цялото упражнение наведнъж." : text };
    }
    return { action: "next", text };
  }
}
