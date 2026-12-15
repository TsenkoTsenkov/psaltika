import type { Saint } from "../core/dedications";

type Dress = "monk" | "veil" | "bishop" | "deacon" | "wrap" | "crown" | "queen" | "cloak" | "cap";
type Hair = "umber" | "silver" | "white" | "chestnut" | "black" | "ochre";
type Beard = "long" | "split" | "round" | "short" | "none";
const hair: Record<Hair, [string, string]> = {
  umber: ["#482722", "#9d603d"], silver: ["#695854", "#c5b7a2"], white: ["#968673", "#fff2cc"],
  chestnut: ["#783725", "#c47442"], black: ["#292131", "#685056"], ochre: ["#a05a27", "#e7ae56"],
};

// A key for every dedication keeps portrait choices independent of badge order.
const portraits: Record<Saint, [Dress, Hair, Beard]> = {
  "Йоан Кукузел": ["monk", "umber", "split"],
  "Роман Сладкопевец": ["deacon", "chestnut", "none"],
  "Касия Песнописка": ["veil", "black", "none"],
  "Йоан Дамаскин": ["wrap", "white", "split"],
  "Козма Маюмски": ["bishop", "umber", "long"],
  "Андрей Критски": ["bishop", "silver", "split"],
  "Йосиф Песнописец": ["monk", "silver", "long"],
  "Ефрем Сириец": ["wrap", "umber", "long"],
  "Теодор Студит": ["monk", "chestnut", "split"],
  "Теофан Начертани": ["monk", "white", "round"],
  "Йоан Златоуст": ["bishop", "umber", "short"],
  "Василий Велики": ["bishop", "black", "split"],
  "Григорий Богослов": ["bishop", "white", "round"],
  "Йоан Рилски": ["monk", "white", "long"],
  "Петка Търновска": ["veil", "umber", "none"],
  "Климент Охридски": ["bishop", "silver", "long"],
  "Наум Охридски": ["monk", "silver", "split"],
  "Кирил Философ": ["monk", "black", "round"],
  "Методий": ["bishop", "white", "split"],
  "Борис-Михаил": ["crown", "chestnut", "short"],
  "Евтимий Търновски": ["bishop", "white", "long"],
  "Софроний Врачански": ["bishop", "silver", "round"],
  "Гавриил Лесновски": ["monk", "white", "split"],
  "Злата Мъгленска": ["veil", "chestnut", "none"],
  "Николай Мирликийски": ["bishop", "white", "short"],
  "Спиридон Тримитунтски": ["cap", "white", "split"],
  "Атанасий Велики": ["bishop", "white", "round"],
  "Игнатий Богоносец": ["bishop", "silver", "short"],
  "Йоан Кръстител": ["cloak", "umber", "long"],
  "ап. Петър": ["cloak", "white", "round"],
  "ап. Павел": ["cloak", "black", "long"],
  "ап. Андрей Първозвани": ["cloak", "silver", "split"],
  "ев. Лука": ["cloak", "chestnut", "short"],
  "ев. Марк": ["cloak", "black", "round"],
  "ев. Матей": ["cloak", "silver", "long"],
  "Йоан Богослов": ["cloak", "white", "long"],
  "Мария Магдалина": ["veil", "ochre", "none"],
  "Нина": ["veil", "black", "none"],
  "Елена": ["queen", "umber", "none"],
  "Константин Велики": ["crown", "umber", "none"],
  "Екатерина": ["queen", "chestnut", "none"],
  "Варвара": ["veil", "ochre", "none"],
  "Марина": ["veil", "chestnut", "none"],
  "Татяна Римска": ["veil", "black", "none"],
  "Георги Победоносец": ["cloak", "chestnut", "none"],
  "Димитър Солунски": ["cloak", "umber", "none"],
  "Пантелеймон": ["cloak", "black", "none"],
  "Трифон": ["cloak", "ochre", "none"],
};

const mirror = (s: string) => s + `<g transform="translate(120 0) scale(-1 1)">${s}</g>`;

function crown(): string {
  return `<path fill="#c67c31" stroke="#743b22" d="M37 24l12 5 11-11 11 11 12-5-3 17q-20-6-40 0Z"/>
    <path d="M40 37Q60 30 80 37M60 14v10M56 18h8" stroke="#ffe494" fill="none" stroke-width="3"/>
    <path fill="#b43130" stroke="#fff2b0" d="M60 23l5 8-5 5-5-5Z"/>
    ${mirror('<circle cx="45" cy="33" r="3" fill="#227c7b" stroke="#ffe793"/><path d="M40 41v17" stroke="#ffe8b1" stroke-width="3" stroke-dasharray="2 2"/>')}`;
}

function headwear(d: Dress): string {
  if (d === "crown") return crown();
  if (d === "wrap" || d === "cap") return `<path d="M37 42Q37 19 60 19T83 42Q60 31 37 42" fill="${d === "cap" ? "#ce9254" : "#fcf2d2"}" stroke="#854526"/>
    <path d="M40 36Q59 34 71 24M48 30Q53 28 61 21M57 35Q70 29 80 33" stroke="#b37f47" fill="none" stroke-width="2"/>`;
  if (d !== "monk" && d !== "veil" && d !== "queen") return "";
  return `<path d="M26 85Q33 74 34 48Q34 25 60 17Q86 25 86 48Q87 74 94 85L74 79L79 46Q75 32 60 32Q45 32 41 46L46 79Z"
      fill="${d === "monk" ? "#302837" : "var(--cloth)"}" stroke="#39212a"/>
    ${mirror('<path d="M30 80L40 58 38 73M37 46Q37 30 54 24Q42 35 37 46" fill="var(--silk)" opacity=".55"/>')}
    <path d="M42 71Q38 50 42 41Q47 31 60 31T78 41Q82 50 78 71" fill="none" stroke="#f8c56d" stroke-width="1.7"/>
    ${d === "queen" ? crown() : '<path d="M60 20v9m-4-5h8" stroke="#f9da8d" stroke-width="2"/>'}`;
}

function beard(kind: Beard): string {
  if (kind === "none") return '<path d="M54 68q6-3 12 0-5 5-12 0" fill="#9a4734"/><path d="M58 71h4" stroke="#ffd99b"/>';
  const lower = {
    short: "Q74 79 60 80Q46 79 43 62",
    round: "Q80 82 60 88Q40 82 43 62",
    long: "Q79 84 60 99Q41 84 43 62",
    split: "Q81 82 65 96L60 87 55 96Q39 82 43 62",
  }[kind];
  const tip = { short: 77, round: 83, long: 91, split: 90 }[kind];
  return `<path fill="var(--hair)" stroke="#4b2a25" d="M43 62L42 52Q49 70 60 66Q71 70 78 52L77 62${lower}Z"/>
    ${mirror(`<path d="M45 62Q48 ${tip - 7} 55 ${tip - 3}M52 72L57 ${tip}M57 73L59 ${tip - 3}" fill="none" stroke="var(--locks)" stroke-width="1.7"/>`)}
    <path d="M55 68Q60 66 65 68Q60 72 55 68" fill="#d38861"/>
    ${mirror('<path fill="var(--hair)" d="M60 63Q51 62 47 73L60 66Z"/><path d="M58 65Q51 65 49 70" fill="none" stroke="var(--locks)"/>')}`;
}

export function saintPortrait(saint: Saint, n: number): string {
  const [dress, colour, cut] = portraits[saint];
  const [shade, light] = hair[colour];
  const bishop = dress === "bishop" || dress === "cap";
  const high = ["ап. Павел", "Николай Мирликийски", "Йоан Златоуст", "Григорий Богослов"].includes(saint);
  const female = dress === "veil" || dress === "queen";
  const locks = n % 3 === 1 ? "M42 44Q56 42 63 29Q70 38 78 43" : "M43 43Q47 35 60 34Q70 35 77 43";
  return `<g stroke-linejoin="round" stroke-linecap="round" style="--hair:${shade};--locks:${light}">
    <circle cx="60" cy="49" r="36" fill="#dfa24a" stroke="#853a20" stroke-width="2"/>
    <circle cx="60" cy="49" r="33" fill="#ffdb78" stroke="#fff2ae" stroke-width="2"/>
    <circle cx="60" cy="49" r="30" fill="none" stroke="#c27f37" stroke-width="2.4" stroke-dasharray="1 5"/>
    <path d="M22 86Q25 76 48 71L60 64 72 71Q95 76 98 86Q60 128 22 86" fill="var(--cloth)" stroke="#402536" stroke-width="2"/>
    ${mirror('<path fill="var(--silk)" d="M27 86L46 75 37 93 38 84ZM40 97L49 80 44 99Z"/>')}
    <path d="M51 62L46 74 60 89 74 74 69 62" fill="#aa6447" stroke="#4b2a25"/>
    <path d="M44 74L60 94 76 74M44 100L73 77" stroke="#facd7a" fill="none" stroke-width="2"/>
    ${bishop || dress === "deacon" ? mirror('<path d="M39 74L46 72 56 103 45 102Z" fill="#fff3cd"/><path d="M46 81l4 14M43 89l10-3" stroke="#502f3b" stroke-width="3"/>') : ""}
    <path d="M39 54Q31 20 60 22Q89 20 81 54L78 69 42 67Z" fill="var(--hair)" stroke="#452521"/>
    ${mirror('<ellipse cx="42" cy="54" rx="4" ry="7" fill="#bf7350" stroke="#5d332a"/>')}
    <path d="M41 47Q42 ${high ? 24 : 30} 60 ${high ? 24 : 30}Q78 ${high ? 24 : 30} 79 47L76 61Q71 74 60 76Q49 74 44 61Z" fill="#b86c42" stroke="#5e362b"/>
    <path d="M45 45Q48 33 60 33Q72 33 75 44L69 45 60 43 51 46ZM46 53L57 56 55 64 50 63ZM64 56L75 53 70 63 63 64ZM58 48L61 47 63 61 58 61Z" fill="#edb879"/>
    <path d="M51 41L61 38 71 40M47 54L51 57M73 54L69 57" fill="none" stroke="#ffe3a1" stroke-width="1.4"/>
    ${!high ? `<path d="${locks}L74 26H47Z" fill="var(--hair)"/><path d="${locks}" fill="none" stroke="var(--locks)" stroke-width="1.7"/>` : ""}
    ${mirror(`<path d="M44 48Q49 ${female ? 41 : 42} 57 47" fill="none" stroke="#482426" stroke-width="2.2"/>
      <path d="M45 51Q50 46 56 51Q51 56 45 51" fill="#ffeac4" stroke="#532f29" stroke-width="1.2"/>
      <circle cx="51" cy="51" r="2.5" fill="#281e28"/><circle cx="50.4" cy="50.4" r=".75" fill="white"/>`)}
    <path d="M58 49L57 60 60 62 63 61" fill="none" stroke="#94482e" stroke-width="1.7"/>
    ${headwear(dress)}${beard(cut)}
    </g>`;
}
