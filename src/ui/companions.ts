/** Original animal portraits. A family gets its own coat and outfit, and each
 * tier adds a different headdress and motion. No external images or fonts. */
import type { Achievement } from "../core/achievements";

const palettes = [
  ["#963d42", "#ec8852", "#fcce73", "#a53944"],
  ["#174c52", "#69b9a2", "#cfe78a", "#116354"],
  ["#533467", "#df7aa3", "#ffd29d", "#8d426e"],
  ["#202752", "#6285d6", "#a6f1ff", "#385394"],
];
const coats = ["#ae774c","#ea793a","#c98c5c","#efb350","#ab6e46","#fae2cf","#876049","#8498aa","#ae6941","#e99936","#fff3d6","#d69244"];
const ink = "#322339";
const pair = (shape: string) => shape + `<g transform="translate(120) scale(-1 1)">${shape}</g>`;
const gem = '<path d="M60 26l5 7-5 7-5-7Z" fill="var(--aura)"/>';
const hats = [
  '<path d="M39 38q21-11 42 0l-2 5q-19-9-38 0Z" fill="var(--robe)"/><circle cx="60" cy="36" r="4" fill="#ffdb72"/>',
  '<path d="M42 37Q37 19 62 24t16 14Q60 33 42 37Z" fill="var(--robe)"/><path d="M54 23q-4-10-17-9 5 14 17 9" fill="#ffe89e"/><path d="M40 39q19-7 40 0" fill="none" stroke="#ffca65" stroke-width="4"/>',
  '<path d="M37 39Q39 25 60 17q20 9 23 22Q60 32 37 39Z" fill="var(--robe)"/><circle cx="60" cy="17" r="4" fill="#ffe197"/><path d="M37 40q22-7 46 0" fill="none" stroke="#ffe197" stroke-width="4"/>' + gem,
  pair('<path d="M57 35Q45 21 32 21l8 7-5 1 11 8Z" fill="#ffda75"/>') + '<path d="M60 15l4 9 10 1-8 7 3 10-9-6-9 6 3-10-8-7 10-1Z" fill="#ffd767"/>',
  '<path d="M40 38l-5-20 15 10 10-16 10 16 15-10-5 20Q60 34 40 38Z" fill="#ffc34e"/>' + pair('<circle cx="35" cy="18" r="3" fill="#fff5a6"/>') + '<circle cx="60" cy="12" r="3" fill="#fff5a6"/>' + gem,
];
const costumes = [
  '<path d="M36 78l24 21 24-21-9 26-15 6-16-6Z" fill="#e36545"/><path d="M39 83l21 22 21-22" fill="none" stroke="#fff1b1"/>',
  '<path d="M60 101Q28 94 32 77q13 1 28 24ZM60 101Q92 94 88 77q-13 1-28 24Z" fill="#7faf5b"/><path d="M60 90l7 8-7 9-7-9Z" fill="#ffc960"/>',
  pair('<path d="M60 96Q32 78 39 105l21-7" fill="#ed6796"/>') + '<circle cx="60" cy="96" r="6" fill="#ffcd69"/>',
  '<path d="M34 79Q27 95 59 99T86 80Q59 88 34 79Z" fill="#497ec0"/><path d="M38 92q16 13 40 8" stroke="#90d5db" fill="none"/><path d="M60 87a9 9 0 1 0 9 11Q57 102 60 87" fill="#fff5b4"/>',
];

function animal(i: number): string {
  const bird = i === 0 || i === 6;
  const pointed = [1,3,7,11].includes(i);
  const ears = pointed
    ? '<path d="M27 58Q18 36 24 21L50 37" fill="var(--coat)"/><path d="M30 46l-2-16 12 9" fill="#ed937a"/>'
    : i === 5
      ? '<path d="M36 52Q10 10 27 9q13 0 21 32" fill="var(--coat)"/><path d="M38 39Q27 14 26 20t8 21" fill="#f2a88f" stroke="none"/>'
      : i === 2
        ? '<path d="M40 40Q22 27 30 13M28 27l-9-5" fill="none" stroke="#6b4137" stroke-width="6"/><path d="M37 56Q18 55 17 36q15-2 22 12" fill="var(--coat)"/>'
        : i === 8 ? "" : '<circle cx="33" cy="38" r="14" fill="' + (i === 10 ? ink : 'var(--coat)') + '"/><circle cx="33" cy="38" r="7" fill="#e8977f"/>';
  const mask = bird
    ? pair('<ellipse cx="46" cy="60" rx="19" ry="20" fill="#fff4cc"/><path d="M26 41l1-15 32 18-3 8-25-10Z" fill="var(--coat)"/>')
    : i === 10
      ? pair('<ellipse transform="rotate(30 43 59)" cx="43" cy="59" rx="11" ry="14" fill="#493949" stroke="none"/>')
      : [1,7,8,11].includes(i)
        ? '<path d="M24 59Q42 47 60 68 78 47 96 59 87 90 60 89 33 88 24 59Z" fill="#fff2d6" stroke="none"/>'
        : '<ellipse cx="60" cy="72" rx="19" ry="14" fill="#fff2d6" stroke="none"/>';
  const mouth = bird
    ? '<path d="M53 68q7-6 14 0l-7 10Z" fill="#ffae32"/>'
    : '<path d="M54 67Q60 63 66 67L60 72Z" fill="#3c2739"/><path d="M52 73q4 6 8 0 4 6 8 0" fill="none"/>';
  const details = [
    "", "", pair('<path d="M36 51l2-4m6 2 2-4" stroke="#fff3cd" stroke-width="3"/>'),
    pair('<path d="M34 71l-14-2m15 6-12 3M43 42l4 6" fill="none"/>'), "", "", "",
    '<path d="M50 40l10 14 10-14" fill="#c1ccdc" stroke="none"/>', "",
    pair('<path d="M40 42l4 6m5-7 2 4" stroke="#b75b31"/>'), "",
    pair('<path d="M37 49l-9-6m8 11-9-2m-2-29-4-9M44 76l-14 3" fill="none"/>'),
  ][i];
  const mane = i === 9 ? '<path d="M24 79Q8 74 19 58 8 36 30 35 33 17 50 24 60 9 70 24 90 17 90 35 112 36 101 58 112 76 96 79 90 105 60 92 30 105 24 79Z" fill="#b55028"/>'
    : i === 8 ? '<path d="M21 86l-7-26 8 1-7-22 13 4-2-17 16 5 5-12 11 8 12-10 5 12 16-6-2 14 14-4-6 24 9-2-9 32Z" fill="#714436"/>' : "";
  return mane + (bird ? "" : pair(ears)) +
    '<path d="M24 60Q26 29 60 30T96 60Q98 88 60 90 22 88 24 60Z" fill="var(--coat)"/>' +
    mask + details + pair('<ellipse cx="37" cy="70" rx="6" ry="3" fill="#ed8180" opacity=".6" stroke="none"/><g class="eyes"><ellipse cx="45" cy="59" rx="5.5" ry="7" fill="#302239"/><circle cx="47" cy="56" r="2.4" fill="white" stroke="none"/></g>') + mouth;
}

export function portrait(a: Achievement): string {
  const species = a.family % 12;
  const series = Math.floor(a.family / 12);
  const [sky, rim, glow, robe] = palettes[series];
  const accent = ["#dd9364","#e4e6f4","#ffce62","#80eee5","#ff9cfc"][a.tier];
  const stars = Array.from({ length: 10 + a.tier * 2 }, (_, n) =>
    `<path transform="rotate(${n * 360 / (10 + 2 * a.tier)} 60 60)" d="M60 2l2 5-2 5-2-5Z"/>`).join("");
  return `<svg aria-hidden="true" class="companion tier-${a.tier}" viewBox="0 0 120 120"
    style="--coat:${coats[species]};--aura:${glow};--robe:${robe};--rim:${accent};--tempo:${2400 + 29 * a.family + a.tier * 110}ms">
    <circle cx="60" cy="60" r="57" fill="${sky}" stroke="${accent}" stroke-width="3"/>
    <g class="orbit" fill="${accent}">${stars}</g>
    <circle cx="60" cy="60" r="47" fill="${rim}" stroke="${glow}" stroke-width="2"/>
    <g class="character" stroke="${ink}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
      <path d="M26 91Q60 52 94 91Q60 124 26 91Z" fill="${robe}"/>
      ${animal(species)}${costumes[series]}${hats[a.tier]}
    </g>
    <g class="shine" fill="#fffacd">${pair('<path d="M15 64l2 7 6 2-6 2-2 8-2-8-6-2 6-2Z"/>')}</g>
  </svg>`;
}
