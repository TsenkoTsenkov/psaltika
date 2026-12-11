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

/** Size a canvas to its box at device resolution; returns the context and CSS size. */
export function fit(cv: HTMLCanvasElement): [CanvasRenderingContext2D, number, number] {
  const dpr = Math.min(2, devicePixelRatio || 1);
  const w = cv.clientWidth;
  const h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
  }
  const g = cv.getContext("2d") as CanvasRenderingContext2D;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  return [g, w, h];
}

export const FONT = '"Manrope Variable",Manrope,sans-serif';
