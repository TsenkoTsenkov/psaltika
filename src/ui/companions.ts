/** Original vector miniatures. The grey seal is a separate drawing so a
 * locked illustration never enters the DOM, even in the enlarged preview. */
import type { Achievement } from "../core/achievements";
import type { Dedication } from "../core/dedications";
import { saintPortrait } from "./saints";

const palettes = [
  ["#173c51", "#812637", "#d96344"], ["#762c32", "#1a5264", "#48988e"],
  ["#353056", "#7d274a", "#b25877"], ["#274c50", "#393051", "#8067a3"],
  ["#893c2e", "#174240", "#5a9e85"], ["#24375d", "#8d4127", "#e58941"],
  ["#15505c", "#294970", "#588cbb"], ["#663240", "#804120", "#d88a48"],
  ["#343f2e", "#6f1c29", "#be5140"], ["#312f57", "#29616d", "#5cb4af"],
  ["#5d2739", "#502948", "#a14c74"], ["#263358", "#74222b", "#d94c3e"],
];
const mirror = (s: string) => s + `<g transform="translate(120 0) scale(-1 1)">${s}</g>`;
const star = (x: number, y: number, r: number) =>
  `<path transform="translate(${x} ${y}) scale(${r})" d="M0-1Q.1-.1.8 0Q.1.1 0 1Q-.1.1-.8 0Q-.1-.1 0-1" fill="#ffffcf"/>`;
const seal = `<svg class="companion sealed" viewBox="0 0 120 120" aria-hidden="true">
  <circle cx="60" cy="60" r="55" fill="#a5a6ab" stroke="#7e8087" stroke-width="2"/>
  <circle cx="60" cy="60" r="50" stroke="#f4f4f5" stroke-dasharray="2 4.28" stroke-width="3" fill="none"/>
  <circle cx="60" cy="60" r="45" fill="#808188" stroke="#f5f5f5" stroke-width="2"/>
  <path d="M60 18Q71 32 86 31Q87 47 102 60Q87 73 86 89Q71 88 60 102Q49 88 34 89Q33 73 18 60Q33 47 34 31Q49 32 60 18Z" fill="#96989e" stroke="#cacbd1" stroke-width="1.5"/>
  <path d="M48 56V46a12 12 0 0 1 24 0v10" fill="none" stroke="#ededef" stroke-width="6"/>
  <rect x="39" y="52" width="42" height="32" rx="6" fill="#f3f3f4" stroke="#777880" stroke-width="1.5"/>
  <path d="M58 69a5 5 0 1 1 4 0l2 7h-8Z" fill="#777981"/>
  </svg>`;

const cross = `<path d="M60 17V34M55 21H65M51 26H69" stroke="#ffda7c" fill="none" stroke-width="2.7"/>`;
const flame = `<path class="flame" fill="#ffb448" d="M60 25C58 37 44 43 60 52Q74 45 60 25"/>
  <path fill="#fff3ac" d="M60 36Q52 47 60 51Q68 48 60 36"/>`;
const symbols = [
  // Vigil lamp
  `<path d="M46 15L33 52M74 15L87 52M60 79v10" stroke="#ffd681" stroke-width="2.7" stroke-dasharray="4 2"/>
   ${flame}<path d="M30 50H90L81 72 60 84 39 72Z" fill="var(--silk)" stroke="#d8913a" stroke-width="3"/>
   <path d="M30 53H90L60 79Z" fill="var(--cloth)" stroke="#ffe597" stroke-width="3"/>
   <path d="M60 56l7 8-7 9-7-9Z" fill="#ffe677"/><circle cx="60" cy="91" r="5" fill="#e69442" stroke="#ffeeb2" stroke-width="2"/>`,
  // Bell
  `<path d="M60 18V32" stroke="#ffdf90" stroke-width="5"/><circle cx="60" cy="79" r="10" fill="#dc9542"/>
   <path d="M28 80Q39 70 40 48Q40 30 60 30T80 48Q81 70 92 80Z" fill="#c47a32" stroke="#ffdd8d" stroke-width="3"/>
   <path d="M39 76Q44 66 46 50Q47 37 57 34L51 75Z" fill="#ffe49a"/>
   <path d="M40 48H80M35 69H85M60 50V66M54 56H66" stroke="var(--cloth)" stroke-width="3"/>`,
  // Dove and olive branch
  `<path d="M76 65Q83 48 97 48Q95 57 86 56Q92 59 92 70Q81 70 76 65Z" fill="#bdd88e"/>
   <path fill="#f9dda2" d="M44 70Q32 44 51 24L60 53 73 49 67 69Z"/>
   <path fill="#fff4d3" stroke="#b87732" stroke-width="1.5" d="M86 62Q78 48 67 57Q45 57 29 32Q28 52 38 55Q26 57 46 66L25 84 44 84 50 91 58 79Q74 80 78 66Z"/>
   <path d="M34 47Q47 60 60 61M39 56Q50 64 58 65" stroke="#dca354" stroke-width="2" fill="none"/><circle cx="75" cy="60" r="2" fill="#352239"/>`,
  // Three candles
  `${flame}${mirror(`<g transform="translate(-19 9)">${flame}</g>`)}
   <path d="M60 50v34M41 59v18M79 59v18" stroke="#fff1bc" stroke-width="8"/>
   <path d="M34 75Q60 89 86 75M60 80v12M45 94h30" fill="none" stroke="#daa250" stroke-width="6"/>`,
  // Lily
  `<path fill="#91b379" d="M58 97Q61 75 28 68Q30 84 56 85L57 97H62Q63 80 91 70Q79 67 62 77L61 55H57Z"/>
   <path fill="#fff2ba" stroke="#e2a04b" stroke-width="2" d="M60 67Q46 60 26 58Q34 46 49 51Q32 41 34 30Q46 30 55 42Q49 33 60 20Q71 33 65 42Q74 30 86 30Q88 41 71 51Q86 46 94 58Q74 60 60 67Z"/>
   <path d="M60 40L66 54 60 64 54 54Z" fill="#e39830"/>`,
  // Processional cross
  `<path d="M50 25H70L66 44 92 40V60L66 56 71 92H49L54 56 28 60V40L54 44Z" fill="#cc7e39" stroke="#ffe492" stroke-width="4"/>
   <path d="M60 28V87M30 50H90" stroke="#ffe99c" stroke-width="3"/><path d="M60 38L72 50 60 62 48 50Z" fill="var(--cloth)" stroke="#fff0a5" stroke-width="2"/>`,
  // Vine
  `<path d="M60 47Q55 26 78 25M60 41Q38 20 24 46Q39 51 60 41Q80 28 93 47Q74 55 60 41" fill="#92bb83" stroke="#edce78" stroke-width="3"/>
   ${[4,3,2,1].map((k,j) => Array.from({length:k},(_,i) =>
    `<circle cx="${60+(i-(k-1)/2)*13}" cy="${54+j*12}" r="8" fill="var(--silk)" stroke="#ffdd80" stroke-width="2"/>`).join("")).join("")}`,
  // Eight-pointed star
  `<path d="M60 15L67 40 88 31 79 53 104 60 79 67 88 89 67 80 60 105 53 80 32 89 41 67 16 60 41 53 32 31 53 40Z" fill="#e7a349" stroke="#ffed99" stroke-width="2"/>
   <path d="M60 20L65 55 98 60 65 65 60 100 55 65 22 60 55 55Z" fill="#fff4c4"/>
   <circle cx="60" cy="60" r="10" fill="var(--cloth)" stroke="#ffe486" stroke-width="3"/>`,
];

function chapel(n: number): string {
  const skyline = (n + Math.floor(n / 12)) % 3;
  const night = n % 5 < 2;
  const hillside = n % 4;
  const sky = night ? '<path d="M37 24a11 11 0 1 0 10 16A13 13 0 0 1 37 24" fill="#fff1b3"/>' + star(85, 32, 5)
    : `<circle cx="${n % 3 === 0 ? 34 : 86}" cy="38" r="9" fill="#ffedac"/>`;
  const trees = '<path fill="#183c40" d="M22 78Q20 59 26 45Q32 61 29 78ZM30 79Q27 64 34 56Q38 66 36 79Z"/>';
  const roof = ["#d46839", "#499a9b", "#d69336", "#7a90ba"][Math.floor(n / 2) % 4];
  const tower = `<path fill="#ffe0a2" d="M45 80V43H75V80Z"/><path d="M60 45H75V77H60" fill="#db9956"/>
    <path d="M41 46Q43 34 60 30Q77 34 79 46Z" fill="${roof}" stroke="#ffde8c" stroke-width="2"/>
    <path d="M60 32Q52 38 53 44" fill="none" stroke="#fff4ac" stroke-width="2.5"/>
    <path d="M49 61V52Q51 48 53 52V61ZM58 61V52Q60 48 62 52V61ZM67 61V52Q69 48 71 52V61Z" fill="#422d39"/>`;
  return `${sky}
    <path d="M17 72L33 49 50 75 79 51 103 75Q97 92 60 102Q28 97 17 72" fill="var(--silk)" opacity=".8"/>
    ${hillside < 2 ? mirror(trees) : ""}
    ${skyline === 1 ? mirror(`<g transform="translate(-1 37) scale(.61)">${cross}${tower}</g>`)
      : skyline === 2 ? `<g transform="translate(-8 17) scale(.72)">${cross}${tower}</g>` : ""}
    ${skyline === 2 ? `<g transform="translate(22 11) scale(.8)">${cross}${tower}</g>`
      : skyline === 0 ? `${cross}<path fill="#fff1b3" d="M46 69V50A14 14 0 0 1 74 50V69"/><path d="M40 49L60 30 80 49Z" fill="${roof}" stroke="#ffda83" stroke-width="2"/><path d="M55 60V56A5 5 0 0 1 65 56V60Z" fill="#502d2e"/>`
      : cross + tower}
    <path d="M33 87V73L60 58 87 73V87Q60 104 33 87" fill="#ffe5ab"/>
    <path d="M33 73L60 58 87 73" fill="none" stroke="${roof}" stroke-width="6"/>
    <path d="M51 95V80A9 9 0 0 1 69 80V95" fill="#4a2d32" stroke="#d18645" stroke-width="3"/>
    ${mirror('<rect x="39" y="77" width="6" height="11" rx="3" fill="#99512d"/>')}
    <path d="M39 95H81L72 101H48Z" fill="#ffca71"/>`;
}

function manuscript(a: Dedication): string {
  const initial = a.saint.split(" ").find(word => !word.endsWith("."))?.[0];
  const type = (a.index + Math.floor(a.index / 12)) % 4;
  if (type === 1) return `<g transform="rotate(10 60 60)">
    <path d="M31 33Q31 24 40 24H85V95H38Q31 95 31 88Z" fill="#f3cb7e" stroke="#44232a" stroke-width="2"/>
    <rect x="31" y="24" width="57" height="66" rx="4" fill="var(--cloth)" stroke="#ffdd8e" stroke-width="3"/>
    <path d="M41 25V89M47 31H82V83H47Z" fill="none" stroke="#d58a45" stroke-width="2.5"/>
    <path d="M65 36V77M51 53H79" stroke="#ffe290" stroke-width="6"/><path d="M65 45L73 53 65 61 57 53Z" fill="#62cbb2" stroke="#ffeac1" stroke-width="2"/>
    <path d="M31 33H41M31 48H41M31 65H41M31 79H41" stroke="#fff1c1" stroke-width="3"/></g>`;
  if (type === 2) return `<g transform="rotate(8 60 60)">
    <path d="M34 30H90L81 90H25Z" fill="#ffe5ab"/>
    <path d="M30 31H86M25 90H82" stroke="#cf884d" stroke-width="11" stroke-linecap="round"/>
    <path d="M30 29H86M25 88H82" stroke="#ffda80" stroke-width="3"/>
    <text x="49" y="63" text-anchor="middle" font-family="Georgia,serif" font-size="29" font-weight="bold" fill="#a83426">${initial}</text>
    <path d="M38 69H69M36 76H57" stroke="#813e2f" stroke-width="2.5"/>
    <path d="M62 65Q65 26 95 26Q93 53 62 65" fill="var(--silk)" stroke="var(--cloth)" stroke-width="2"/>
    <path d="M57 72L86 35" stroke="var(--cloth)" stroke-width="2"/></g>`;
  if (type === 3) return `<path fill="#f9dda0" stroke="#bd7733" stroke-width="2" d="M33 25H87V95H33Z"/>
    <path d="M39 36H81M39 86H81" stroke="var(--cloth)" stroke-width="8"/>
    <path d="M39 36H81M39 86H81" stroke="#ffa94c" stroke-dasharray="3 4" stroke-width="5"/>
    <text x="60" y="73" font-family="Georgia,serif" text-anchor="middle" font-size="41" font-weight="bold" fill="var(--cloth)">${initial}</text>
    ${star(42,49,6)}${star(77,72,5)}`;
  return `<g transform="rotate(-8 60 60)">
    <path d="M29 36Q45 22 61 34Q77 22 93 36V91Q78 82 60 96Q42 82 26 91Z" fill="var(--cloth)" stroke="#ffcd73" stroke-width="3"/>
    <path d="M31 31Q45 23 60 32Q75 23 89 31V85Q76 78 60 89Q44 78 31 85Z" fill="#fff1be"/>
    <path d="M60 32V89" stroke="#cc8a42" stroke-width="3"/>
    <text x="45" y="58" font-family="Georgia,serif" text-anchor="middle" font-weight="bold" font-size="24" fill="#a2372a">${initial}</text>
    <path d="M35 65H55M35 71H52M66 41H84M66 56H80M66 70H84" stroke="#71412f" stroke-width="2.5"/>
    <path d="M66 50q6-5 18-3M66 65q2-9 10-4h8M66 78l6-3h9" fill="none" stroke="#ac4130" stroke-width="2.2"/>
    <path fill="#b53f31" d="M70 81L78 80V99L74 96 70 99Z"/></g>`;
}

function medallion(art: Dedication, tier: number): string {
  const n = art.index;
  const core = tier === 1 ? symbols[n % symbols.length] : tier === 2 ? chapel(n)
    : tier === 3 ? manuscript(art) : saintPortrait(art.saint, n);
  const family = Math.floor(n / 12);
  const beads = [24, 16, 20, 32][family];
  const gems = Array.from({ length: beads }, (_, i) =>
    `<g transform="rotate(${360*i/beads} 60 60)" fill="${i % 2 ? "#ffe59a" : "var(--silk)"}">${[
      '<path d="M60 4L64 8 60 12 56 8Z"/>',
      '<circle cx="60" cy="8" r="3" stroke="#ffe5aa"/>',
      '<path d="M53 6L60 10 67 6" fill="none" stroke="#ffe9a4" stroke-width="2.8"/>',
      '<rect x="57" y="5" width="6" height="6" rx="1"/>',
    ][family]}</g>`).join("");
  if (tier === 4) {
    const arch = "M10 109V55a50 50 0 0 1 100 0V109Q60 119 10 109Z";
    return `<path d="${arch}" fill="var(--field)" stroke="#bd7733" stroke-width="8"/>
      <path d="${arch}" fill="none" stroke="#fff0a0" stroke-width="4" stroke-dasharray="${4 + family} 2"/>
      <path d="M19 97V53A41 41 0 0 1 101 53V97" fill="var(--cloth)" stroke="#ffdb7c" stroke-width="3"/>
      <path d="M21 98V55A39 39 0 0 1 99 55V98" fill="var(--field)" stroke="#d87a41" stroke-width="4" stroke-dasharray="2 3"/>
      ${mirror('<rect x="14" y="62" width="10" height="41" rx="3" fill="#e69b4c" stroke="#ffe8a6" stroke-width="2"/><path d="M18 65V99" stroke="#fff2b0" stroke-width="3"/>')}
      <g transform="translate(0 3)">${core}</g>
      <path d="M14 106Q60 116 106 106" stroke="#ffe197" stroke-width="4" fill="none"/>
      <g class="shine">${star(18,55,7)}${star(102,55,7)}${star(60,108,5)}</g>`;
  }
  return `<circle cx="60" cy="60" r="57" stroke="#e9a443" stroke-width="3" fill="var(--field)"/>
    <g class="orbit">${gems}</g>
    <circle cx="60" cy="60" r="47" fill="var(--field)" stroke="#ffdf90" stroke-width="2"/>
    <circle cx="60" cy="60" r="44" stroke="#f7be65" stroke-width="2" fill="none" opacity=".55" stroke-dasharray="1 3"/>
    ${core}
    <g class="shine">${star(16, 52, 6)}${star(103, 68, 6)}${star(88, 17, 5)}</g>`;
}

export function portrait(a: Achievement): string {
  if (!a.earned || !a.dedication) return seal;
  const i = a.dedication.index;
  const [field, cloth, silk] = palettes[(i + 5 * Math.floor(i / palettes.length)) % palettes.length];
  const glow = ["#ffd479","#ffae59","#8bdbd8","#ffb483","#fff3a4"][a.tier];
  return `<svg aria-hidden="true" class="companion tier-${a.tier}" viewBox="0 0 120 120"
    style="--field:${field};--cloth:${cloth};--silk:${silk};--rim:#e9a846;--aura:${glow};--tempo:${2400 + 29 * a.family + a.tier * 110}ms">
    ${medallion(a.dedication, a.tier)}
  </svg>`;
}
