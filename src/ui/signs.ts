/** The sign reference: what each neume means, with a sound example. */
import { ctx, hush, tone } from "../audio/synth";
import { neume, parse, SIGNS } from "../core/notation";
import { degName, hzOfDeg } from "../core/scale";
import { $, esc, pop } from "./dom";
import { beatPts } from "./draw";
import { S } from "./state";

const item = (key: string, mods: string, name: string, text: string, demo: string): string =>
  `<div class="it"><div class="nm">${neume(key, mods)}</div><div><b>${esc(name)}</b><p>${esc(text)}</p><button data-demo="${esc(demo)}">▶ Чуй</button></div></div>`;

export function initSigns(): void {
  $("ref-up").innerHTML = ["I", "O", "P", "K", "KO", "OK", "KE", "Y4", "Y5"].map((k) => item(k, "", SIGNS[k].n, SIGNS[k].t, "[Па] I " + k)).join("");
  $("ref-down").innerHTML = ["A", "H", "E", "EA", "C"].map((k) => item(k, "", SIGNS[k].n, SIGNS[k].t, "[Ди] I " + k)).join("");
  const time: [string, string, string, string, string][] = [
    ["O", ":", "Клазма", "+1 удар към нотата.", "[Ни] I O: O"],
    ["O", ".", "Апли", "+1 удар към нотата.", "[Ни] I O. O"],
    ["O", "_", "Дипли", "+2 удара към нотата.", "[Ни] I O_ O"],
    ["O", "g", "Горгон (ускорение)", "Тази и предишната нота делят един удар.", "[Ни] I O Og O"],
    ["O", "d", "Дигоргон", "Три ноти в един удар.", "[Ни] I O O Od O"],
  ];
  $("ref-time").innerHTML = time.map((x) => item(...x)).join("");
  const pats: [number, string][] = [
    [2, "Двоен: долу, горе"],
    [3, "Троен: долу, дясно, горе"],
    [4, "Четворен: долу, ляво, дясно, горе"],
  ];
  $("pats").innerHTML = pats
    .map(([L, t]) => {
      const p = beatPts(L);
      const X = (x: number) => 10 + x * 110;
      const Y = (y: number) => 10 + y * 110;
      return `<div class="card"><svg viewBox="0 0 130 130"><polygon points="${p.map((q) => X(q[0]) + "," + Y(q[1])).join(" ")}" fill="none" stroke="var(--line)" stroke-width="2" stroke-dasharray="4 5"/>${p
        .map(
          (q, i) =>
            `<circle cx="${X(q[0])}" cy="${Y(q[1])}" r="13" fill="var(--bg)" stroke="${i ? "var(--mut)" : "var(--gold)"}" stroke-width="${i ? 1.5 : 2.5}"/><text x="${X(q[0])}" y="${Y(q[1]) + 5}" text-anchor="middle" font-size="14" font-weight="800" fill="currentColor">${i + 1}</text>`,
        )
        .join("")}</svg><div><b>${t}</b></div></div>`;
    })
    .join("");
  $("t-signs").addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-demo]");
    if (!b) return;
    const p = parse(b.dataset.demo as string);
    const spb = 0.6;
    hush(); // a new example replaces the one still sounding
    const t0 = ctx(true).currentTime + 0.1;
    p.notes.forEach((n) => tone(hzOfDeg(n.deg, S.ni, S.steps), t0 + n.t * spb, n.beats * spb - 0.03, 0.12));
    pop(p.notes.map((n) => degName(n.deg) + (n.beats !== 1 ? " (" + Math.round(n.beats * 100) / 100 + ")" : "")).join(" → "));
  });
}
