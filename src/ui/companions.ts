import type { Achievement } from "../core/achievements";
import { framedPortrait } from "./saints";

const seal = `<svg class="companion sealed" viewBox="0 0 120 120" aria-hidden="true">
  <circle cx="60" cy="60" r="55" fill="#a5a6ab" stroke="#7e8087" stroke-width="2"/>
  <circle cx="60" cy="60" r="50" stroke="#f4f4f5" stroke-dasharray="2 4.28" stroke-width="3" fill="none"/>
  <circle cx="60" cy="60" r="45" fill="#808188" stroke="#f5f5f5" stroke-width="2"/>
  <path d="M60 18Q71 32 86 31Q87 47 102 60Q87 73 86 89Q71 88 60 102Q49 88 34 89Q33 73 18 60Q33 47 34 31Q49 32 60 18Z" fill="#96989e" stroke="#cacbd1" stroke-width="1.5"/>
  <path d="M48 56V46a12 12 0 0 1 24 0v10" fill="none" stroke="#ededef" stroke-width="6"/>
  <rect x="39" y="52" width="42" height="32" rx="6" fill="#f3f3f4" stroke="#777880" stroke-width="1.5"/>
  <path d="M58 69a5 5 0 1 1 4 0l2 7h-8Z" fill="#777981"/>
  </svg>`;

/** Locked cells contain only the grey seal. */
export function portrait(a: Achievement): string {
  return a.earned && a.dedication ? framedPortrait(a.dedication, a.tier) : seal;
}
