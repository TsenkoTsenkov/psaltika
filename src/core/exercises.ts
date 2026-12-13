export interface Exercise {
  id: string;
  /** Display name. */
  n: string;
  /** Source in the sign notation understood by parse(). */
  s: string;
  info?: string;
  custom?: boolean;
  /** Long notes whose pitch moves more than this many cents while held have to be sung again. */
  hold?: number;
}

export const EXERCISES: Exercise[] = [
 {id:"lad1",n:"Стълбица нагоре и надолу, по 1 удар",s:"[Ни] I O | O O | O O | O O: [Ни′] | I A | A A | A A | A A: [Ни]",info:"Всяка стъпка е 1 удар, последната нота е 2. Ву и Зо са по-ниски от пианото."},
 {id:"lad2",n:"Стълбица, по 2 удара на нота",s:"[Ни] I: | O: | O: | O: | O: | O: | O: | O: [Ни′] | A: | A: | A: | A: | A: | A: | A: [Ни]",info:"Задръж всяка нота два удара, без тонът да пада."},
 {id:"lad3",n:"Стълбица в такт 3",s:"[Ни] I O O | O: O | O O: | O: I [Ни′] | A A A | A: A | A: A | I: I [Ни]",info:"Троен такт: долу, дясно, горе."},
 {id:"lad4",n:"Стълбица в такт 4",s:"[Ни] I O O O | O: O O | O_ I [Ни′] | I A A A | A: A A | A_ I [Ни]",info:"Четворен такт: долу, ляво, дясно, горе."},
 {id:"hold",n:"Дълъг тон с исон (дръж равно)",s:"[Ни] I_: R [Ни] | O_t R [Па] | O_t R [Ву] | O_t R [Га] | A_t R [Ву] | A_t R [Па] | A_t [Ни]",hold:15,info:"Всяка нота е дълга 4 или 6 удара, после 1 удар за дъх. Дръж тона равно до края: ако падне или се качи с повече от 15 цента, редът се повтаря. Пей тихо до средно силно."},
 {id:"vuzo",n:"Ву и Зо по тетрахорди",s:"[Ни] I O | O_ | A A: [Ни] | I O | O O | A: A | A: [Ни] | Y4 O | O_ | A A: [Ди] | I O | O O | A: A | A: [Ди] | C O | O: O | O O | O: O [Ни′] | A: A | A A | A: A | A: [Ни]",info:"Ни–Ву и Ди–Зо са един и същ строеж (12–10–8 мории): Ву е близо до Га, Зо е близо до Ни′. Задръж Ву и Зо и слушай исона. И двете са по-ниски, отколкото на пианото."},
 {id:"thirds",n:"Терци (бодение и възвръщател)",s:"[Ни] I KE | A KE | A KE | A KE | A KE | A KE: [Ни′] | I E | O E | O E | O E | O E | O E: [Ни]",info:"Скок +2 и стъпка −1, после обратно."},
 {id:"jumps",n:"Скокове от Ни",s:"[Ни] I O | A: | I KE | E: | I KE | O EA: | I Y4 | C: | I Y5 | C A: [Ни]",info:"Чуй наум целевата нота, преди да скочиш."},
 {id:"gorg",n:"Скорение (горгон)",s:"[Ни] I O | O Og O | O Og O | I: [Ни′] | A Ag A | A Ag A | A: [Ни]",info:"Нотата със скорение и предишната делят един удар. Ръката не променя хода си."},
 {id:"kend",n:"Бодения под и над малкото",s:"[Ни] I KO | A OK | A KO: [Ди] | A A | A A: [Ни]",info:"Под малкото боденията се пеят първи, над него втори."},
 {id:"t1",n:"Тетрадка: Упражнение I",s:"[Ни] I O | O O | O O O | O: [Ни′] | I A | A A | A A A | A: [Ни] | I I | O I | O I | O I | O I | O I | O I | O I: [Ни′] | I I | A I | A I | A I | A I | A I | A I | A I: [Ни]",info:"Малко, равнение, възвръщател, клазма."},
 {id:"t2",n:"Тетрадка: Упражнение II",s:"[Ни] I O | O I | A O | I O | A O | O I | A O | I O | A O | O I | A O | I O | I: [Ни′] | I A | A I | O A | I A | O A | A I | O A | I A | O A | A I | O A | I A | I: [Ни]",info:"Стъпка напред, връщане, повторение."},
 {id:"t3",n:"Тетрадка: Упражнение III",s:"[Ни] I A | A O | O O | A A | O O | O A | A O | O O | O A | A A | O O | O O | O A | A A | O O O | O: [Ни′] | I A | A A | A A | O O | A A | A A | O O | O A | A A | A O | O O | A A | A A O | O: [Ни]",info:"Слиза под Ни до Зо₋ и Ке₋."},
 {id:"t4",n:"Тетрадка: Упражнение IV",s:"[Ни] I O | O K | I A | P: | A A | O I | A K | I K | I: [Га] | P A | O I | O A | A: [Га] | A O | O A | A A | O: [Ву] | A O | O A | A A | O: [Па] | I O | A A | O: | A: [Ни]",info:"Нови знаци: бодения и летящо."},
 {id:"t5",n:"Тетрадка: Упражнение V",s:"[Ди] I A | A A | O O | A A | O K | I: [Га] | A I | A A | O O | A I | O A | A: [Ни] | P: | A E [Ке₋] | O I | O I | O I | P A: [Па] | A I | O O K | I A | A A | O I | O A | A: [Ни]",info:"Започва от Ди. Нов знак: леко."},
 {id:"t6a",n:"Тетрадка: Упражнение VI (изкачване)",s:"[Ни] I KO A | I KO I | A KO I | A KO I | A KO A | I KO: [Ни′]",info:"Тактове по 4 удара."},
 {id:"t15",n:"Тетрадка: Упражнение XV",s:"[Ни] I Kg O | I: | A Kg O | I: | A Kg O | I: [Ди] | A Kg O | I: | A Kg O | I: | A Kg O | I: [Ни′] | PI Ag A | I: | PO Ag A | I: [Ди] | PO Ag A | I: | PO Ag A | I: | PO Ag A | I: | PO Ag A | I: [Ни]",info:"Бодения със скорение, малко и равнение над летящо. Тактове по 2 удара."},
 {id:"t16",n:"Тетрадка: Упражнение XVI",s:"[Ни] I KOg A: | I KOg A: | I KOg A: | I KOg A: [Ди] | I KOg A: | I KOg A: | I KOg A: [Ни′] | I I Hg. | O I Hg. | O I Hg. | O I Hg. [Ву] | O I S: | O I S: | O I S: Og | It [Ни]",info:"Подтечение със скорение и апли, скрито скорение. Тактове по 4 удара."},
 {id:"t17",n:"Тетрадка: Упражнение XVII",s:"[Ни] I KOg | A KOg | A KOg | A KOg | A KOg | A KOg [Ни′] | PI Hg | PO Hg | PO Hg | PO Hg | PO Hg | PO Hg. [Ни]",info:"Тактове по 2 удара, последният е 3."},
 {id:"t18",n:"Тетрадка: Упражнение XVIII",s:"[Ни] IKg A | OKg A | OKg A | OKg A | OKg A | OKg A | OKg A | OKg A | I: [Ни′] | PI A Ag | P A Ag | P A Ag | P A Ag | P A Ag | P A Ag | I: [Ни]",info:"Бодения над малкото със скорение. Тактове по 2 удара."},
 {id:"t19",n:"Тетрадка: Упражнение XIX",s:"[Ни] I KOg Og A | A KOg Og A | A KOg Og A | A KOg Og A | A KOg Og A | A KOg Og A [Ни′] | PI Hg Ag O | PO Hg Ag O | PO Hg Ag O | PO Hg Ag O | PO Hg Ag O | PO Hg Ag O | I_ [Ни]",info:"Скорения едно след друго. Тактове по 3 удара."},
 {id:"t20",n:"Тетрадка: Упражнение XX",s:"[Ни] R I | P A O | OK | A A | A: | I I | OKg A | A: | A A | O KO OKg | A: HKg I Ag | I: [Ни] KEg | I A | OP | EA2: | O K | BPy A | I: HKg I Ag | I: [Ни]",info:"Пауза, подтечение с бодения, скорение с точка. Големият знак с летящо е непотвърден."},
 {id:"t21",n:"Тетрадка: Упражнение XXI",s:"[Ни] KE I | O: | AKg A S K | I K | I: [Ву] Ag | OK | I: | AKg A S: | O K | BP Ag | I: HKg I Ag | I: [Ни] | KE I | P A | I I | IKg A S: | O KP A | I A | I A | I: [Ни]",info:"Възвръщател и подтечение с бодения. Големият знак с летящо е непотвърден."},
 {id:"t22",n:"Тетрадка: Упражнение XXII",s:"[Ни] A K | IKg I Ag | I: | I K | IKg I Ag | I: | I K | IKg I Ag | I: | I K | IKg I Ag | I: | I K | IKg I Ag | I: | I K | IKg I Ag | I: | I K | IKg I Ag | I: | I K | IKg I Ag | I: [Ни′] | A K | IKg I S: | A K | IKg I S: | A K | IKg I S: | A K | IKg I S: | A K | IKg I S: | A K | IKg I S: | A K | IKg I S: [Ни]",info:"Равнение с бодения над малкото и скрито скорение. Тежките (вариите) не се показват."}
];
