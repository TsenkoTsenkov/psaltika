/**
 * Anonymous usage events: what was opened and sung, how it went, what broke. Nothing here
 * touches the DOM or the network; src/ui/telemetry.ts sends the batches to /api/events
 * (infra/events.cjs). No names, no recordings, no addresses: a random id per device.
 */
import type { NoteResult } from "./scoring";

export interface UsageEvent {
  /** Kind: open, tab, take, lesson, ladder, mic, err, bye. */
  k: string;
  /** Number of the event in this visit (keeps events apart that share a millisecond). */
  n: number;
  /** When, ms since 1970. */
  at: number;
  d: Record<string, unknown>;
}

/** The server takes at most this many events per request. */
export const BATCH = 50;
/** Events kept while the network is away; older ones are dropped. */
export const KEEP = 200;
/** The same error is reported at most this many times per visit. */
const SAME_ERROR = 3;

/** A random id of lowercase letters and digits, as the server expects. */
export function newId(rand: (n: number) => Uint8Array, len = 16): string {
  const abc = "abcdefghijklmnopqrstuvwxyz0123456789";
  return [...rand(len)].map((b) => abc[b % abc.length]).join("");
}

export class EventQueue {
  private q: UsageEvent[] = [];
  private n = 0;
  private errs = new Map<string, number>();

  push(k: string, d: Record<string, unknown> = {}, at = Date.now()): void {
    if (k === "err") {
      const sig = String(d.m ?? "");
      const seen = this.errs.get(sig) ?? 0;
      if (seen >= SAME_ERROR) return;
      this.errs.set(sig, seen + 1);
    }
    this.q.push({ k, n: this.n++, at, d });
    if (this.q.length > KEEP) this.q.splice(0, this.q.length - KEEP);
  }

  get size(): number {
    return this.q.length;
  }

  /** The next batch to send; give it back with `requeue` if sending failed. */
  take(): UsageEvent[] {
    return this.q.splice(0, BATCH);
  }

  requeue(batch: UsageEvent[]): void {
    this.q.unshift(...batch);
    if (this.q.length > KEEP) this.q.length = KEEP;
  }

  clear(): void {
    this.q.length = 0;
  }
}

const r1 = (x: number | null | undefined): number | null => (x == null ? null : Math.round(x * 10) / 10);

/**
 * A scored take, short: the notes that were missed as [degree, degree sung, cents off,
 * octave], at most 16, so that the weak degrees show across singers.
 */
export function takeSummary(res: NoteResult[]): Record<string, unknown> {
  const sung = res.filter((r) => r.perr != null);
  const miss = res
    .filter((r) => !r.pok || r.octave)
    .slice(0, 16)
    .map((r) => [r.deg, r.sungDeg, r.perr == null ? null : Math.round(r.perr), r.octave]);
  const drifts = sung.map((r) => r.drift).filter((x): x is number => x != null);
  const wobbles = sung.map((r) => r.wobble).filter((x): x is number => x != null);
  const avg = (a: number[]): number | null => (a.length ? r1(a.reduce((s, x) => s + x, 0) / a.length) : null);
  return {
    notes: res.length,
    sung: sung.length,
    inTune: sung.filter((r) => r.pok).length,
    onTime: sung.filter((r) => r.tok).length,
    octave: sung.filter((r) => r.octave).length,
    drift: avg(drifts),
    wobble: avg(wobbles),
    miss,
  };
}

/** An error, without anything that could be long or personal. */
export function errorSummary(message: unknown, where?: string, stack?: unknown): Record<string, unknown> {
  const m = String(message ?? "").slice(0, 300);
  const w = String(where ?? "").replace(/^https?:\/\/[^/]+/, "").slice(0, 120);
  const s = String(stack ?? "")
    .replace(/https?:\/\/[^/\s)]+/g, "")
    .split("\n")
    .slice(0, 6)
    .join("\n")
    .slice(0, 800);
  return { m, w, s };
}
