/**
 * The sign notation: a line of neume keys ("I O | O: [Ни′]") parsed into notes with
 * scale degrees and beat positions. Ported unchanged in behaviour from the single-file app.
 */
import { degName, nameDeg } from "./scale";

export interface SignDef {
  /** Name. */
  n: string;
  /** Degree movement of each note the sign produces. */
  d: number[];
  /** Explanation. */
  t: string;
  /** Index of the note that carries the sign's own timing modifiers. */
  gi?: number;
  /** Indices of the notes a gorgon applies to. */
  gs?: number[];
  /** Beats per note when not 1. */
  b?: number[];
  rest?: number;
}
export interface ModDef {
  n: string;
  t: string;
  b?: number;
}

export const SIGNS: Record<string, SignDef> = {
 I:{n:"Равнение (исон)",d:[0],t:"Повтаря същата нота."},
 O:{n:"Малко (олигон)",d:[1],t:"Една стъпка нагоре."},
 P:{n:"Летящо (петасти)",d:[1],t:"Една стъпка нагоре, с лек тласък."},
 K:{n:"Бодения (кендимата)",d:[1],t:"Една стъпка нагоре, меко и свързано с предишната нота."},
 KO:{n:"Бодения под малкото",d:[1,1],t:"Две ноти нагоре: първо боденията, после малкото."},
 OK:{n:"Бодения над малкото",d:[1,1],gi:1,t:"Две ноти нагоре: първо малкото, после боденията."},
 KE:{n:"Малко с бодение",d:[2],t:"Скок 2 стъпки нагоре (Ни→Ву)."},
 Y4:{n:"Високо вдясно на малкото",d:[4],t:"Скок 4 стъпки нагоре (Ни→Ди)."},
 Y5:{n:"Високо вляво на малкото",d:[5],t:"Скок 5 стъпки нагоре (Ни→Ке)."},
 A:{n:"Възвръщател (апостроф)",d:[-1],t:"Една стъпка надолу."},
 H:{n:"Подтечение (ипорои)",d:[-1,-1],t:"Две ноти надолу, свързано."},
 E:{n:"Леко (елафрон)",d:[-2],t:"Скок 2 стъпки надолу."},
 EA:{n:"Леко с възвръщател",d:[-3],t:"Скок 3 стъпки надолу."},
 C:{n:"Ниско (хамили)",d:[-4],t:"Скок 4 стъпки надолу."},
 PI:{n:"Равнение над летящо",d:[0],t:"Летящото е подложка и не се пее: остава равнението, същата нота."},
 PO:{n:"Малко над летящо",d:[1],t:"Летящото е подложка: една стъпка нагоре, с тласък."},
 IK:{n:"Равнение с бодения над малкото",d:[0,1],gi:1,t:"Две ноти: първо равнението (същата нота), после боденията една стъпка нагоре."},
 R:{n:"Пауза (тежко с точка)",d:[],rest:1,t:"Мълчание за един удар."},
 AK:{n:"Възвръщател с бодения над малкото",d:[-1,1],gi:1,t:"Две ноти: една стъпка надолу, после една нагоре."},
 HK:{n:"Подтечение с бодения над малкото",d:[-1,-1,1],gs:[0,2],t:"Три ноти: две стъпки надолу една след друга, после една нагоре."},
 KP:{n:"Бодения под малкото, над летящо",d:[1,1],t:"Две ноти нагоре, летящото е подложка."},
 OP:{n:"Малко над летящо (действително)",d:[2],t:"Скок 2 стъпки нагоре."},
 EA2:{n:"Леко с възвръщател (действително)",d:[-3],t:"Скок 3 стъпки надолу."},
 BP:{n:"Летящо с възвръщатели",d:[2,-1],gi:1,t:"НЕПОТВЪРДЕНО: две ноти, общо една стъпка нагоре (така излизат мартириите). Провери с учителя."},
 S:{n:"Скрито скорение",d:[-1,-1],b:[.5,.5],t:"Възвръщател с леко: две стъпки надолу, двете в един удар."}
};

export const MODS: Record<string, ModDef> = {":":{n:"Клазма",b:1,t:"+1 удар."},".":{n:"Апли (единично забавяне)",b:1,t:"+1 удар."},"_":{n:"Дипли (двойно забавяне)",b:2,t:"+2 удара."},"g":{n:"Скорение (горгон)",t:"дели един удар с предишната нота."},"d":{n:"Двойно скорение (дигоргон)",t:"три ноти в един удар."},"t":{n:"Трипли (тройно забавяне)",b:3,t:"+3 удара."},"x":{n:"Скорение с точка преди",t:"предишната нота 2/3 от удара, тази 1/3."},"y":{n:"Скорение с точка след",t:"предишната нота 1/3 от удара, тази 2/3."}};

export interface Note {
  /** Scale degree, 0 = Ни. */
  deg: number;
  beats: number;
  /** Index into items of the sign that produced it. */
  item: number;
  /** Index within the sign. */
  sub: number;
  /** Rest beats before the note. */
  lead: number;
  /** Start, in beats from the beginning. */
  t: number;
}
export type Item =
  | { type: "bar"; next?: number }
  | { type: "mart"; deg: number; ok: boolean }
  | { type: "sign"; key: string; mods: string; notes: number[]; rest?: number };

export interface Measure {
  start: number;
  len: number;
}
export interface Parsed {
  items: Item[];
  notes: Note[];
  errs: string[];
  /** Total beats. */
  total: number;
  measures: number[];
  meas: Measure[];
  /** Beat positions of the downbeats. */
  down: number[];
}

export function parse(src: string): Parsed {
  const items: Item[] = [];
  const notes: Note[] = [];
  const errs: string[] = [];
  let deg: number | null = null;
  let pend = 0;
  const toks = src.replace(/\[/g, " [").replace(/\]/g, "] ").replace(/\|/g, " | ").split(/\s+/).filter(Boolean);
  for (const tk of toks) {
    if (tk === "|") {
      items.push({ type: "bar" });
      continue;
    }
    const mm = tk.match(/^\[(.+)\]$/);
    if (mm) {
      const d = nameDeg(mm[1]);
      if (d == null) {
        errs.push("Непозната мартирия " + tk);
        continue;
      }
      if (deg == null) {
        deg = d;
        items.push({ type: "mart", deg: d, ok: true });
      } else {
        const ok = d === deg;
        if (!ok) errs.push("Мартирия " + mm[1] + " след нота " + notes.length + ", а сметката дава " + degName(deg));
        items.push({ type: "mart", deg: d, ok });
      }
      continue;
    }
    const m = tk.match(/^([A-Z]+\d?)([:._gdtxy]*)$/);
    if (!m || !SIGNS[m[1]]) {
      errs.push("Непознат знак „" + tk + "“");
      continue;
    }
    if (deg == null) {
      deg = 0;
      items.push({ type: "mart", deg: 0, ok: true });
    }
    const sg = SIGNS[m[1]];
    const mods = m[2];
    const it: Item & { type: "sign" } = { type: "sign", key: m[1], mods, notes: [] };
    if (sg.rest) {
      it.rest = sg.rest;
      pend += sg.rest;
      items.push(it);
      continue;
    }
    for (let j = 0; j < sg.d.length; j++) {
      deg += sg.d[j];
      it.notes.push(notes.length);
      notes.push({ deg, beats: sg.b ? sg.b[j] : 1, item: items.length, sub: j, lead: j ? 0 : pend, t: 0 });
    }
    pend = 0;
    const last = notes[notes.length - 1];
    for (const c of mods) {
      const md = MODS[c];
      if (md && md.b) last.beats += md.b;
    }
    const fi = it.notes[sg.gi || 0];
    const first = notes[fi];
    if (mods.includes("g")) {
      for (const gi of sg.gs || [sg.gi || 0]) {
        const k = it.notes[gi];
        if (k > 0) {
          notes[k - 1].beats = Math.max(0.5, notes[k - 1].beats - 0.5);
          notes[k].beats -= 0.5;
        }
      }
    }
    if (mods.includes("x") && fi > 0) {
      notes[fi - 1].beats = Math.max(2 / 3, notes[fi - 1].beats - 1 / 3);
      first.beats -= 2 / 3;
    }
    if (mods.includes("y") && fi > 0) {
      notes[fi - 1].beats = Math.max(1 / 3, notes[fi - 1].beats - 2 / 3);
      first.beats -= 1 / 3;
    }
    if (mods.includes("d") && fi > 1) {
      notes[fi - 2].beats = Math.max(1 / 3, notes[fi - 2].beats - 2 / 3);
      notes[fi - 1].beats = 1 / 3;
      first.beats -= 2 / 3;
    }
    items.push(it);
  }
  let t = 0;
  for (const n of notes) {
    t += n.lead || 0;
    n.t = t;
    t += n.beats;
  }
  t += pend;
  let acc = 0;
  const measures: number[] = [];
  for (const it of items) {
    if (it.type === "sign") {
      acc += it.rest || 0;
      for (const k of it.notes) acc += notes[k].beats;
    }
    if (it.type === "bar") {
      measures.push(acc);
      acc = 0;
    }
  }
  if (acc > 0) measures.push(acc);
  const bars = items.filter((it): it is Item & { type: "bar" } => it.type === "bar");
  bars.forEach((it, k) => {
    it.next = measures[k + 1];
  });
  const meas: Measure[] = [];
  let pos = 0;
  for (const L of measures) {
    if (L > 0) meas.push({ start: pos, len: L });
    pos += L;
  }
  return { items, notes, errs, total: t, measures: measures.filter((x) => x > 0), meas, down: meas.map((m) => m.start) };
}

/** The measure that contains beat b (negative b = count-in, in the first measure's length). */
export function measureAt(P: Parsed, b: number): Measure {
  const M = P.meas;
  if (!M.length) return { start: 0, len: 2 };
  if (b < 0) {
    const L = M[0].len;
    const k = Math.floor(b / L);
    return { start: k * L, len: L };
  }
  let lo = 0;
  let hi = M.length - 1;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (M[m].start <= b) lo = m;
    else hi = m - 1;
  }
  return M[lo];
}

/** Index of the note sounding at beat b, or -1 before the first note. */
export function noteIndexAt(P: Parsed, b: number): number {
  if (b < 0 || !P.notes.length) return -1;
  let lo = 0;
  let hi = P.notes.length - 1;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (P.notes[m].t <= b) lo = m;
    else hi = m - 1;
  }
  return lo;
}

/* ---------- neume glyphs (Neanes font, private-use code points) ---------- */
const BASE: Record<string, string> = {I:"\uE000",O:"\uE001",P:"\uE041",K:"\uE081",KO:"\uE082",OK:"\uE083",KE:"\uE002",PI:"\uE040",PO:"\uE042",IK:"\uE084",S:"\uE025",R:"\uE0A0\uE0D2",AK:"\uE088",HK:"\uE089",KP:"\uE082\uE041",OP:"\uE042",EA2:"\uE026",BP:"\uE063",Y4:"\uE005",Y5:"\uE006",A:"\uE021",H:"\uE023",E:"\uE024",EA:"\uE026",C:"\uE027"};

export function neume(key: string, mods?: string): string {
  let s = BASE[key] || "";
  for (const c of mods || "") {
    s +=
      c === ":" ? (key === "P" ? "" : "")
      : c === "." ? ""
      : c === "_" ? ""
      : c === "g" ? ""
      : c === "d" ? ""
      : c === "t" ? ""
      : c === "x" ? ""
      : c === "y" ? ""
      : "";
  }
  return s;
}

export function martGlyph(d: number): string {
  if (d < -8 || d > 13) return "";
  const note = String.fromCharCode(0xe130 + d + 8);
  const below: Record<number, number> = { [-1]: 0, 0: 1, 1: 2, 2: 3, 3: 4, 4: 5, 5: 6, 6: 3, 7: 4, 8: 2, 9: 3, 10: 4, 11: 5, 12: 6, 13: 3 };
  const above: Record<number, number> = { [-2]: 6, [-3]: 5, [-4]: 4, [-5]: 3, [-6]: 2, [-7]: 1, [-8]: 0 };
  return note + (d >= -1 ? String.fromCharCode(0xe150 + below[d]) : String.fromCharCode(0xe170 + above[d]));
}
