/** Turning a pitch into words for the singer, and the needle. */
import { degCents, degName, nearestDeg, octaveLabel } from "../core/scale";
import { boxSize, COL } from "./dom";
import { S } from "./state";

export interface Hint {
  /** HTML-safe text. */
  text: string;
  cls: "" | "g" | "y" | "r";
  /** Error to show on the needle (cents), or null. */
  needle: number | null;
  /** +1 / -1 when the right note is sung in the wrong octave. */
  octave: number;
}

/** What to say about a pitch (cents above Ни) when the note to sing is `deg`. */
export function liveHint(cents: number | null, deg: number): Hint {
  if (cents == null) return { text: "&nbsp;", cls: "", needle: null, octave: 0 };
  const e = cents - degCents(deg, S.steps);
  const oct = Math.round(e / 1200);
  if (oct !== 0 && Math.abs(e - oct * 1200) < 150) {
    return { text: oct < 0 ? "октава по-ниско си: качи се ⬆" : "октава по-високо си: слез ⬇", cls: "r", needle: null, octave: oct < 0 ? -1 : 1 };
  }
  if (Math.abs(e) <= S.ptol) return { text: "точно ✓", cls: "g", needle: e, octave: 0 };
  if (Math.abs(e) <= 150) {
    return { text: e < 0 ? "по-високо ↑ " + Math.round(-e) + " ц" : "по-ниско ↓ " + Math.round(e) + " ц", cls: "y", needle: e, octave: 0 };
  }
  const sung = nearestDeg(cents, S.steps).deg;
  return { text: "пееш " + degName(sung) + (e < 0 ? ": по-високо ↑" : ": по-ниско ↓"), cls: "r", needle: Math.abs(e) < 300 ? e : null, octave: 0 };
}

/** For free singing: the nearest note, how far, and which octave of the scale it is in. */
export function freeHint(cents: number): { deg: number; err: number; where: string } {
  const n = nearestDeg(cents, S.steps);
  return { deg: n.deg, err: n.err, where: octaveLabel(n.deg) };
}

export function setNeedle(el: HTMLElement, err: number | null): void {
  if (err == null) {
    if (el.style.opacity !== "0") el.style.opacity = "0";
    return;
  }
  const box = el.parentNode as HTMLElement;
  // the green band is the tolerance (the needle spans ±100 cents)
  const band = box.firstElementChild as HTMLElement | null;
  const bw = Math.min(100, S.ptol) + "%";
  if (band && band.tagName === "B" && band.style.width !== bw) {
    band.style.width = bw;
    band.style.left = 50 - Math.min(100, S.ptol) / 2 + "%";
  }
  el.style.opacity = "1";
  const x = Math.max(-100, Math.min(100, err));
  el.style.transform = `translateX(${((x / 100) * (boxSize(box)[0] / 2)).toFixed(1)}px)`;
  el.style.background = Math.abs(err) <= S.ptol ? COL.ok : Math.abs(err) <= 2 * S.ptol ? COL.warn : COL.red;
}

export const setLevel = (el: HTMLElement, rms: number): void => {
  const t = `scaleX(${Math.min(1, rms * 8).toFixed(3)})`;
  if (el.style.transform !== t) el.style.transform = t;
};
