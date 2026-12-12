/** Small DOM, canvas and number helpers shared by the tabs. */
export const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

export const esc = (s: unknown): string =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

export const mean = (a: number[]): number => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
export const sdev = (a: number[]): number => {
  const m = mean(a);
  return a.length > 1 ? Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)) : 0;
};
export const median = (a: number[]): number => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[s.length >> 1] : 0;
};
/** "+12 ц" */
export const signed = (x: number, unit = ""): string => (x > 0 ? "+" : "") + Math.round(x) + unit;

let popTimer = 0;
export function pop(t: string): void {
  const p = $("pop");
  p.textContent = t;
  p.style.display = "block";
  clearTimeout(popTimer);
  popTimer = window.setTimeout(() => (p.style.display = "none"), 5000);
}

export function msg(t: string, id = "msg", ok = false): void {
  const m = $(id);
  m.textContent = t;
  m.style.display = t ? "block" : "none";
  m.classList.toggle("ok", ok);
}

/** Colours resolved from the CSS variables, for canvas drawing. */
export const COL: Record<string, string> = {};
export function colours(): void {
  const probe = document.createElement("span");
  probe.style.cssText = "position:absolute;visibility:hidden";
  document.body.appendChild(probe);
  for (const k of ["bg", "ink", "mut", "line", "card", "gold", "ok", "warn"]) {
    probe.style.color = "var(--" + k + ")";
    COL[k] = getComputedStyle(probe).color;
  }
  COL.red = "#c23b22";
  probe.remove();
}

/**
 * Box sizes, kept up to date by a ResizeObserver. Reading clientWidth inside an animation
 * frame, right after the frame changed some text, forces the browser to lay out the whole
 * page again: on a phone that alone made the moving parts stutter.
 */
const sizes = new WeakMap<Element, [number, number]>();
const watcher =
  typeof ResizeObserver === "function"
    ? new ResizeObserver((es) => {
        for (const e of es) {
          const el = e.target as HTMLElement;
          sizes.set(el, [el.clientWidth, el.clientHeight]);
        }
      })
    : null;

/** Width and height (CSS pixels) of an element, without forcing a layout when it is known. */
export function boxSize(el: HTMLElement): [number, number] {
  let s = sizes.get(el);
  // unknown, or measured while hidden: measure now (cheap while nothing is animating)
  if (!s || !s[0] || !s[1]) {
    s = [el.clientWidth, el.clientHeight];
    sizes.set(el, s);
    if (watcher && !watched.has(el)) {
      watched.add(el);
      watcher.observe(el);
    }
  }
  return s;
}
const watched = new WeakSet<Element>();

/** Set text only when it changed: rewriting the same text every frame still costs a layout. */
export function setText(el: HTMLElement, t: string): void {
  if (el.textContent !== t) el.textContent = t;
}
export function setHtml(el: HTMLElement, h: string, cls?: string): void {
  if (el.innerHTML !== h) el.innerHTML = h;
  if (cls != null && el.className !== cls) el.className = cls;
}

/** Size a canvas to its box at device resolution; returns the context and CSS size. */
export function fit(cv: HTMLCanvasElement): [CanvasRenderingContext2D, number, number] {
  const dpr = Math.min(2, devicePixelRatio || 1);
  const [w, h] = boxSize(cv);
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
  }
  const g = cv.getContext("2d") as CanvasRenderingContext2D;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  return [g, w, h];
}

export const FONT = '"Manrope Variable",Manrope,sans-serif';
