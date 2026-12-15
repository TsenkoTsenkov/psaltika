import { EXERCISES } from "./exercises";
import { longestStreak, starsOf, type Progress } from "./game";

export const GROUPS = { path: "Напредък", ex: "Упражнения", lad: "Стълбица", ear: "Слух" };
export type Group = keyof typeof GROUPS;
export const TIERS = ["Искра", "Блясък", "Сияние", "Звезда", "Корона"];
const ANIMALS = ["Бухал", "Лисица", "Елен", "Коте", "Мече", "Заек", "Сокол", "Вълк", "Таралеж", "Лъв", "Панда", "Рис"];
const PLACES = ["на зората", "на гората", "на залеза", "на нощта"];

export interface Achievement {
  id: string;
  group: Group;
  name: string;
  family: number;
  tier: number;
  objective: string;
  current: number;
  goal: number;
  earned: boolean;
}

const DRILLS: Record<string, string> = {
  up: "Стълбица с водещ глас", solo: "Стълбица сам", hold: "Дълъг тон", oct: "Долно и горно Ни",
  thirds: "През стъпка", rand: "Изпей нотата", weak: "Слабите ми ноти", wide: "Под Ни и над Ни′", low: "Слизане към ниските ноти",
};

/** All goals use personal records or cumulative counters, so an earned companion
 * can never be lost. IDs depend only on the activity and threshold. */
export function achievements(p: Progress): Achievement[] {
  const result: Achievement[] = [];
  const f = p.feats;
  const ex = EXERCISES.map(e => p.best["ex:" + e.id] ?? 0);
  const ladder = Object.keys(DRILLS).map(k => p.best["lad:" + k] ?? 0);
  const stars = Object.values(p.best).reduce((sum, score) => sum + starsOf(score), 0);
  function family(index: number, group: Group, key: string, value: number, goals: number[], title: string) {
    const name = ANIMALS[index % 12] + " " + PLACES[Math.floor(index / 12)];
    goals.forEach((goal, tier) => {
      result.push({
        id: key + "/" + goal, group, name: name + " · " + TIERS[tier], family: index, tier,
        objective: title.replace("{}", String(goal)), current: Math.min(goal, value), goal, earned: value >= goal,
      });
    });
  }
  family(0, "path", "points", p.total, [50, 300, 1200, 3000, 10000], "Събери общо {} точки.");
  family(1, "path", "days", Math.max(f?.longest ?? 0, longestStreak(p.days)), [2, 3, 7, 14, 30], "Тренирай {} дни поред.");
  family(2, "path", "missions", f?.missions ?? 0, [1, 3, 7, 15, 30], "Изпълнени дневни мисии · {}");
  family(3, "path", "stars", stars, [6, 12, 30, 60, 105], "Спечели общо {} звезди от личните си рекорди.");
  family(4, "path", "runs", f?.sessions ?? 0, [3, 10, 25, 50, 100], "Завършени тренировки · {}");
  family(5, "path", "better", f?.improved ?? 0, [1, 5, 10, 20, 40], "Подобрени лични рекорди · {}");
  family(6, "path", "perfect", f?.perfect ?? 0, [1, 3, 10, 20, 50], "Изпълнения с пълен резултат от 100 точки · {}");
  family(7, "ear", "combo", f?.combo ?? 0, [3, 5, 8, 10, 16], "Познай {} звука поред в една игра за слух.");
  family(8, "ear", "answers", f?.answers ?? 0, [10, 25, 50, 100, 250], "Верни отговори в игрите за слух · {}");
  family(9, "lad", "direct", f?.landings ?? 0, [10, 30, 100, 250, 500], "Уцели {} ноти от първия път в завършени упражнения от стълбицата или нота по нота.");
  family(10, "lad", "ladders", ladder.filter(s => s >= 90).length, [1, 2, 4, 6, 9], "Стълбица · различни упражнения с три звезди · {}");
  family(11, "ex", "explore", ex.filter(s => s >= 50).length, [2, 4, 8, 16, 24], "Спечели звезда в {} различни вградени упражнения.");
  family(12, "ex", "master", ex.filter(s => s >= 90).length, [1, 3, 6, 12, 24], "Вградени упражнения с три звезди · {}");

  function activity(index: number, group: Group, id: string, name: string) {
    const key = group + ":" + id;
    family(index, group, key, p.best[key] ?? 0, [50, 75, 90, 95, 100], `Постигни {} т. в „${name}“.`);
  }
  EXERCISES.forEach((e, i) => activity(13 + i, "ex", e.id, e.n));
  Object.entries(DRILLS).forEach(([id, name], i) => activity(37 + i, "lad", id, name));
  activity(46, "ear", "note", "Коя нота е?");
  activity(47, "ear", "pitch", "По-високо или по-ниско?");
  return result;
}
