/** Miniature designs inspired by the Orthodox tradition. The dedication
 * is a title, not a claim that the pictured building or object is a relic.
 * Bulgarian names: https://bg-patriarshia.bg/calendar/2026
 * https://bg-patriarshia.bg/bul-saints and https://bg-patriarshia.bg/news/izleze-ot-pechat-broy-21-na-tsarkoven-vestnik--5
 * https://www.oca.org/saints/lives/2025/09/07/100454-venerable-cassiani-the-hymnographer
 */
const saints = [
  "Йоан Кукузел", "Роман Сладкопевец", "Касия Песнописка", "Йоан Дамаскин",
  "Козма Маюмски", "Андрей Критски", "Йосиф Песнописец", "Ефрем Сириец",
  "Теодор Студит", "Теофан Начертани", "Йоан Златоуст", "Василий Велики",
  "Григорий Богослов", "Йоан Рилски", "Петка Търновска", "Климент Охридски",
  "Наум Охридски", "Кирил Философ", "Методий", "Борис-Михаил",
  "Евтимий Търновски", "Софроний Врачански", "Гавриил Лесновски", "Злата Мъгленска",
  "Николай Мирликийски", "Спиридон Тримитунтски", "Атанасий Велики", "Игнатий Богоносец",
  "Йоан Кръстител", "ап. Петър", "ап. Павел", "ап. Андрей Първозвани",
  "ев. Лука", "ев. Марк", "ев. Матей", "Йоан Богослов",
  "Мария Магдалина", "Нина", "Елена", "Константин Велики",
  "Екатерина", "Варвара", "Марина", "Татяна Римска",
  "Георги Победоносец", "Димитър Солунски", "Пантелеймон", "Трифон",
] as const;
export type Saint = typeof saints[number];
export const SYMBOLS = ["Кандило", "Камбана", "Гълъб", "Трисвещник", "Лилия", "Кръст", "Лоза", "Звезда"] as const;

export interface Dedication {
  saint: Saint;
  motif: string;
  index: number;
}

/** Each of the 48 saints appears once in each type of miniature. Offset the
 * cycles so that completing one activity reveals five different dedications.
 * These indices only affect art. Records are keyed by activity and goal. */
export function dedication(family: number, tier: number): Dedication {
  const index = (family + [0, 11, 23, 35, 44][tier]) % saints.length;
  const motif = ["Медальон", SYMBOLS[index % SYMBOLS.length], "Параклис", "Ръкопис", "Мозайка"][tier];
  return { saint: saints[index], motif, index };
}
