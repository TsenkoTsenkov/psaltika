import type { Dedication } from "../core/dedications";

/** Ornament stays outside the painted field. The different settings are
 * decorative variants of the same portrait, never ranks of the saints. */
const fourSides = (s: string) => [0, 90, 180, 270].map(deg =>
  `<g transform="rotate(${deg} 80 80)">${s}</g>`).join("");

const vine = fourSides(`<path d="M12 9Q22 1 32 9T52 9T72 9T92 9T112 9T132 9T152 9"
  fill="none" stroke="#fdd28a" stroke-width="1.5"/>
  ${[22,62,102].map(x => `<path transform="translate(${x} 0)" d="M0 5Q-6 10-1 13L4 7ZM20 13L15 10Q19 3 22 5Z" fill="#e1bb6e"/>`).join("")}
  <path d="M9 3L15 9 9 15 3 9Z" fill="#b73e24" stroke="#ffd889" stroke-width="1.5"/>`);

const silver = fourSides(`<path d="M7 8H153" stroke="#deded0" stroke-width="6" stroke-dasharray="2 5"/>
  <path d="M5 5H25Q19 14 9 9Q14 19 5 25Z" fill="#d2cdba" stroke="#fff9dc"/>
  <path d="M69 8L80 2 91 8 80 14Z" fill="#597c86" stroke="#fff8d8" stroke-width="1.5"/>`);

const gold = fourSides(`<path d="M14 8H146" stroke="#ffedac" stroke-width="4" stroke-linecap="round" stroke-dasharray="0.5 7"/>
  <path d="M3 3H25L15 15 3 25ZM66 8L80 2 94 8 80 14Z" fill="#ba7228" stroke="#ffe59e" stroke-width="1.8"/>
  <circle cx="9" cy="9" r="4.3" fill="#932725" stroke="#ffe397" stroke-width="1.5"/>
  <ellipse cx="80" cy="8" rx="6" ry="3.5" fill="#235459" stroke="#f6ce80"/>`);

const arch = `<path d="M8 152V39Q9 23 25 23H32Q80-12 128 23H135Q151 23 152 39V152Z"
  fill="#72241a" stroke="#3b1b16" stroke-width="4"/>
  <path d="M11 149V40Q12 26 26 26H34Q80-8 126 26H134Q148 26 149 40V149Z"
  fill="none" stroke="#f5cd79" stroke-width="2.5"/>
  <path d="M40 27Q80-2 120 27" fill="none" stroke="#ecb65c" stroke-dasharray="2 4" stroke-width="4"/>
  <path d="M80 13V28M74 18H86" stroke="#fff0b0" stroke-width="3"/>
  ${[16,144].map(x => `<path d="M${x} 35v108" stroke="#e4ab52" stroke-width="5"/>
    <path d="M${x} 35v108" stroke="#ffe5a0" stroke-width="5" stroke-dasharray="2 6"/>`).join("")}`;

const frames = [
  ["#80251e", "#d7994b", fourSides('<path d="M11 5H33M5 11V33M9 9L14 14" stroke="#f7cf80" stroke-width="2"/>')],
  ["#173d3a", "#d89e4a", vine],
  ["#575052", "#d1d1c5", silver],
  ["none", "none", arch],
  ["#78401d", "#efa945", gold],
].map(([base, trim, decor], tier) => {
  const panel = tier === 3 ? "" :
    `<rect x="1" y="1" width="158" height="158" rx="4" fill="${base}" stroke="#542618" stroke-width="2"/>
     <rect x="3" y="3" width="154" height="154" rx="2" fill="none" stroke="${trim}" stroke-width="1.5"/>`;
  return `<svg viewBox="0 0 160 160" aria-hidden="true">${panel}${decor}
    <rect x="${tier === 3 ? 20 : 15}" y="${tier === 3 ? 25 : 15}" width="${tier === 3 ? 120 : 130}" height="${tier === 3 ? 120 : 130}"
      fill="#d8a44d" stroke="#ffdd8c" stroke-width="2.5"/></svg>`;
});

/** One WebP sheet per twelve paintings. The gallery doesn't request a sheet
 * until a revealed portrait on it is displayed. The title is set separately. */
export function framedPortrait(art: Dedication, tier: number): string {
  const sheet = Math.floor(art.index / 12);
  const x = art.index % 4;
  const y = Math.floor((art.index % 12) / 4);
  return `<span class="companion framed tier-${tier}" aria-hidden="true">${frames[tier]}
    <span class="painting panel-${sheet}" style="background-position:${100*x/3}% ${50*y}%"></span>
  </span>`;
}
