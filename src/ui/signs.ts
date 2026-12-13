/** The sign reference: what each neume means, with a sound example. */
import { ctx, hush, tone } from "../audio/synth";
import { neume, parse, SIGNS } from "../core/notation";
import { degName, hzOfDeg } from "../core/scale";
import { $, esc, pop } from "./dom";
import { beatPts } from "./draw";
import { S } from "./state";

const item = (key: string, mods: string, name: string, text: string, demo: string): string =>
  `<div class="it"><div class="nm">${neume(key, mods)}</div><div><b>${esc(name)}</b><p>${esc(text)}</p><button data-demo="${esc(demo)}">▶ Чуй</button></div></div>`;

type Row = [key: string, mods: string, name: string, text: string, demo: string];
const sign = (k: string, demo: string, mods = "", text?: string): Row => [k, mods, SIGNS[k].n, text ?? SIGNS[k].t, demo];

/** Bulgarian name, Greek name, what it does; for the glossary at the bottom of the page. */
const GLOSSARY: [key: string, mods: string, bg: string, gr: string, what: string][] = [
  ["I", "", "Равнение", "исон", "същата нота"],
  ["O", "", "Малко", "олигон", "+1"],
  ["P", "", "Летящо", "петасти", "+1 с тласък; под друг знак е подложка"],
  ["K", "", "Бодения", "кендимата", "+1, меко; до малкото се броят отделно"],
  ["KE", "", "Бодение (върху малко)", "кендима", "+2"],
  ["Y4", "", "Високо", "ипсили", "+4 вдясно, +5 вляво на малкото"],
  ["A", "", "Възвръщател", "апостроф", "−1"],
  ["H", "", "Подтечение", "ипорои", "−1 −1, две ноти свързано"],
  ["E", "", "Леко", "елафрон", "−2; с възвръщател −3"],
  ["C", "", "Ниско", "хамили", "−4"],
  ["O", ":", "Клазма", "клазма", "+1 удар"],
  ["O", ".", "Апли (единично забавяне)", "апли", "+1 удар"],
  ["O", "_", "Дипли (двойно забавяне)", "дипли", "+2 удара"],
  ["O", "t", "Трипли (тройно забавяне)", "трипли", "+3 удара"],
  ["O", "g", "Скорение", "горгон", "две ноти в един удар"],
  ["O", "d", "Двойно скорение", "дигоргон", "три ноти в един удар"],
  ["R", "", "Тежко", "вария", "ударение; с точка е пауза"],
];

export function initSigns(): void {
  const put = (id: string, rows: Row[]) => ($(id).innerHTML = rows.map((x) => item(...x)).join(""));
  put("ref-up", ["I", "O", "P", "K", "KO", "OK", "KE", "Y4", "Y5"].map((k) => sign(k, "[Па] I " + k)));
  put("ref-down", ["A", "H", "E", "EA", "C"].map((k) => sign(k, "[Ди] I " + k)));
  put("ref-comb", [
    sign("KE", "[Ни] I KE", "", "Бодението върху малкото отменя стъпката му: пее се само скокът +2 (Ни→Ву), една нота."),
    sign("Y4", "[Ни] I Y4", "", "Високото вдясно на малкото: само скокът +4 (Ни→Ди). Вляво е +5."),
    sign("EA", "[Ди] I EA", "", "Леко и възвръщател се събират: −2 −1 = −3 (Ди→Па), една нота."),
    sign("KO", "[Ни] I KO", "", "Боденията под малкото се пеят първи: две ноти по +1."),
    sign("OK", "[Ни] I OK", "", "Боденията над малкото се пеят след него: пак две ноти по +1."),
    sign("PI", "[Па] I PI", "", "Летящото е подложка и не се пее: остава равнението, същата нота."),
    sign("PO", "[Па] I PO", "", "Летящото е подложка: пее се малкото, +1, с тласък."),
    sign("IK", "[Ни] I IK", "", "Равнение, после бодения: същата нота, после +1."),
  ]);
  put("ref-slow", [
    ["O", ":", "Клазма", "+1 удар към нотата..", "[Ни] I O: O"],
    ["O", ".", "Апли (единично забавяне)", "+1 удар. Една точка до знака.", "[Ни] I O. O"],
    ["O", "_", "Дипли (двойно забавяне)", "+2 удара: нотата трае общо 3. Две точки.", "[Ни] I O_ O"],
    ["O", "t", "Трипли (тройно забавяне)", "+3 удара: нотата трае общо 4. Три точки.", "[Ни] I Ot O"],
    sign("R", "[Ни] I O R O", "", "Тежко с точка: мълчиш един удар, ръката продължава. Тежкото без точка е само ударение."),
  ]);
  put("ref-fast", [
    ["O", "g", "Скорение (горгон)", "Тази и предишната нота делят един удар, по половина. Ударът пада на предишната.", "[Ни] I O Og O"],
    ["O", "d", "Двойно скорение (дигоргон)", "Три ноти в един удар: двете преди и тази.", "[Ни] I O O Od O"],
    ["O", "x", "Скорение с точка преди", "Предишната нота 2/3 от удара, тази 1/3.", "[Ни] I O Ox O"],
    ["O", "y", "Скорение с точка след", "Предишната нота 1/3 от удара, тази 2/3.", "[Ни] I O Oy O"],
    sign("S", "[Ди] I S I"),
    sign("KO", "[Ни] I KOg A", "g", "Бодения под малкото със скорение: нотата преди и боденията в един удар, малкото — в следващия."),
    sign("OK", "[Ни] I OKg A", "g", "Бодения над малкото със скорение: малкото и боденията заедно в един удар."),
    sign("H", "[Ди] I Hg. I", "g.", "Подтечение със скорение и апли: нотата преди и първата нота на подтечението са в един удар, втората се държи 2 удара."),
  ]);
  $("ref-gl").innerHTML = GLOSSARY.map(
    ([k, m, bg, gr, what]) => `<tr><td class="tl"><span class="nm">${neume(k, m)}</span></td><td class="tl"><b>${esc(bg)}</b></td><td class="tl">${esc(gr)}</td><td class="tl">${esc(what)}</td></tr>`,
  ).join("");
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
