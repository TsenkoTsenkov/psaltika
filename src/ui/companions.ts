import type { Achievement } from "../core/achievements";

const seal = `<svg class="companion sealed" viewBox="0 0 120 120" aria-hidden="true">
  <circle cx="60" cy="60" r="55" fill="#a5a6ab" stroke="#7e8087" stroke-width="2"/>
  <circle cx="60" cy="60" r="50" stroke="#f4f4f5" stroke-dasharray="2 4.28" stroke-width="3" fill="none"/>
  <circle cx="60" cy="60" r="45" fill="#808188" stroke="#f5f5f5" stroke-width="2"/>
  <path d="M60 18Q71 32 86 31Q87 47 102 60Q87 73 86 89Q71 88 60 102Q49 88 34 89Q33 73 18 60Q33 47 34 31Q49 32 60 18Z" fill="#96989e" stroke="#cacbd1" stroke-width="1.5"/>
  <path d="M48 56V46a12 12 0 0 1 24 0v10" fill="none" stroke="#ededef" stroke-width="6"/>
  <rect x="39" y="52" width="42" height="32" rx="6" fill="#f3f3f4" stroke="#777880" stroke-width="1.5"/>
  <path d="M58 69a5 5 0 1 1 4 0l2 7h-8Z" fill="#777981"/>
  </svg>`;

const ornaments = [
  '<circle cx="80" cy="10" r="1.8"/>',
  '<path d="M75 12Q76 5 85 8Q84 14 75 12Z"/>',
  '<path d="M80 5L85 10 80 15 75 10Z"/>',
  '<path d="M80 2L82 8 89 10 82 12 80 18 78 12 71 10 78 8Z"/>',
  '<path d="M72 12L66 2 76 8 80 0 84 8 94 2 88 12 80 15Z"/>',
];

const sparkle = '<path d="M0-10Q1-1 8 0Q1 1 0 10Q-1 1-8 0Q-1-1 0-10"/>';
const rings = ornaments.map((shape, tier) => {
  const count = [24, 20, 12, 8, 6][tier];
  const trim = Array.from({ length: count }, (_, n) =>
    `<g transform="rotate(${360*n/count} 80 80)">${shape}</g>`).join("");
  return `<svg viewBox="0 0 160 160" fill="none">
    <circle cx="80" cy="80" r="74.5" stroke="var(--edge)" stroke-width="2.5"/>
    <circle cx="80" cy="80" r="73" stroke="var(--light)" stroke-width="1.4"/>
    <circle cx="80" cy="80" r="66" stroke="var(--edge)" stroke-width="3.5"/>
    <circle cx="80" cy="80" r="65.5" stroke="var(--light)" stroke-width="1.5"/>
    <g class="orbit" fill="var(--light)" stroke="var(--edge)" stroke-width=".7">${trim}</g>
    <path d="M59 145L70 144 80 139 90 144 101 145 93 151 80 158 67 151Z"
      fill="var(--edge)" stroke="var(--light)" stroke-width="1.5"/>
    <path d="M71 148L80 140 89 148 80 156Z" fill="var(--rim)" stroke="var(--light)" stroke-width="1.6"/>
    <path d="M71 148L80 140V148Z" fill="white" opacity=".8"/>
    <g class="glints" fill="#ffffec">
      <g transform="translate(24 37)">${sparkle}</g>
      <g transform="translate(133 127) scale(.8)">${sparkle}</g>
      <g transform="translate(142 116) scale(.36)">${sparkle}</g>
    </g>
  </svg>`;
});

/** One WebP sheet per twelve characters. The browser only requests a sheet
 * when a visible portrait uses it. No artwork or metadata on sealed tiles. */
export function portrait(a: Achievement): string {
  if (!a.earned || !a.hero) return seal;
  const { index } = a.hero;
  const sheet = Math.floor(index / 12);
  const x = index % 4;
  const y = Math.floor((index % 12) / 4);
  return `<span class="companion framed tier-${a.tier}" aria-hidden="true">
    <span class="painting panel-${sheet}" style="background-position:${100*x/3}% ${50*y}%"></span>
    ${rings[a.tier]}
  </span>`;
}
