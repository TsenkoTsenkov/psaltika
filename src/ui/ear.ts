/**
 * The ear tab: two games without singing. "Higher or lower" measures the smallest
 * difference the singer hears; "which note" names a note heard after Ни.
 */
import { ctx, hush, tone } from "../audio/synth";
import { noteQuestions, pitchQuestion, Staircase } from "../core/ear";
import { score, scoreThreshold } from "../core/game";
import { degName, hzOfCents, hzOfDeg } from "../core/scale";
import { $, esc } from "./dom";
import { award, bestText } from "./game";
import { due, rememberEar, S } from "./state";
import { reask } from "../core/review";
import { track } from "./telemetry";

const PITCH_ROUNDS = 16;
const NOTE_ROUNDS = 10;

type Game =
  | { kind: "pitch"; st: Staircase; q: { base: number; diff: number }; i: number; wait: boolean }
  | { kind: "note"; qs: number[]; i: number; right: number; wait: boolean };
let g: Game | null = null;
let timer = 0;
let combo = 0;
let longest = 0;

function progress(ok?: boolean): void {
  if (!g) return;
  const total = g.kind === "pitch" ? PITCH_ROUNDS : NOTE_ROUNDS;
  if (ok == null) {
    combo = longest = 0;
    $("rounds").innerHTML = "<i></i>".repeat(total);
  } else {
    combo = ok ? combo + 1 : 0;
    longest = Math.max(combo, longest);
    $("rounds").children[g.i].className = ok ? "hit" : "miss";
  }
  $("combo").textContent = combo > 1 ? `✦ ${combo} верни поред` : "";
}

export const earBusy = (): boolean => !!g;

function play(list: [number, number][]): void {
  hush();
  const a = ctx();
  let t = a.currentTime + 0.08;
  for (const [hz, dur] of list) {
    // no microphone here, so a little louder (phone speakers lose the low notes)
    tone(hz, t, dur, 0.2);
    t += dur + 0.18;
  }
}

function playQ(): void {
  if (!g) return;
  if (g.kind === "pitch") {
    play([
      [hzOfCents(g.q.base, S.ni), 0.8],
      [hzOfCents(g.q.base + g.q.diff, S.ni), 0.8],
    ]);
  } else {
    play([
      [S.ni, 0.9],
      [hzOfDeg(g.qs[g.i], S.ni, S.steps), 1.3],
    ]);
  }
}

function buttons(): void {
  if (!g) return;
  const again = '<button data-a="again">▶ Пак</button>';
  $("earbtns").innerHTML =
    g.kind === "pitch"
      ? '<button class="pri" data-a="up">↑ По-високо</button><button class="pri" data-a="down">↓ По-ниско</button>' + again
      : [0, 1, 2, 3, 4, 5, 6, 7].map((d) => `<button class="pri" data-a="${d}">${esc(degName(d))}</button>`).join("") + again;
}

function ask(): void {
  if (!g) return;
  g.wait = false;
  if (g.kind === "pitch") {
    g.q = pitchQuestion(g.st.cents);
    $("eart").textContent = `Въпрос ${g.i + 1} от ${PITCH_ROUNDS} · разлика ${Math.round(g.st.cents)} ц`;
    $("earq").textContent = "?";
    $("earh").textContent = "Второто по-високо ли е, или по-ниско?";
  } else {
    $("eart").textContent = `Въпрос ${g.i + 1} от ${NOTE_ROUNDS} · вярни ${g.right}`;
    $("earq").textContent = "?";
    $("earh").textContent = "Първо е Ни, после нотата. Коя е?";
  }
  $("earh").className = "h";
  $("earbtns").querySelectorAll("button").forEach(b => {
    b.disabled = false;
    b.classList.remove("correct-answer", "wrong-answer");
  });
  playQ();
}

function answer(a: string): void {
  if (!g || g.wait) return;
  if (a === "again") return playQ();
  g.wait = true;
  let ok: boolean;
  if (g.kind === "pitch") {
    ok = (a === "up") === g.q.diff > 0;
    g.st.answer(ok);
    $("earq").textContent = g.q.diff > 0 ? "↑" : "↓";
    $("earh").textContent = ok ? "вярно ✓" : "не, беше " + (g.q.diff > 0 ? "по-високо" : "по-ниско");
  } else {
    const want = g.qs[g.i];
    ok = +a === want;
    rememberEar(want, ok);
    if (ok) g.right++;
    else reask(g.qs, g.i, want);
    $("earq").textContent = degName(want);
    $("earh").textContent = ok ? "вярно ✓" : "не, беше " + degName(want) + ". Чуй разликата: твоето, после вярното.";
    // let the ear compare the wrong answer with the right one
    if (!ok)
      play([
        [S.ni, 0.6],
        [hzOfDeg(+a, S.ni, S.steps), 0.9],
        [hzOfDeg(want, S.ni, S.steps), 1.2],
      ]);
  }
  $("earh").className = "h " + (ok ? "g" : "r");
  const answerKey = g.kind === "note" ? String(g.qs[g.i]) : g.q.diff > 0 ? "up" : "down";
  $("earbtns").querySelectorAll("button").forEach(b => {
    b.disabled = true;
    if (b.dataset.a === answerKey) b.classList.add("correct-answer");
    else if (b.dataset.a === a) b.classList.add("wrong-answer");
  });
  progress(ok);
  g.i++;
  const total = g.kind === "pitch" ? PITCH_ROUNDS : NOTE_ROUNDS;
  timer = window.setTimeout(() => (g && g.i >= total ? finish() : ask()), ok ? 900 : g.kind === "note" ? 3600 : 1500);
}

function finish(): void {
  if (!g) return;
  let s;
  let text: string;
  if (g.kind === "pitch") {
    const t = g.st.threshold();
    s = scoreThreshold(t);
    text = `Чуваш разлика от около ${Math.round(t)} цента (${(t / 16.7).toFixed(1)} мории). ` + (t <= 17 ? "Това стига, за да чуеш, когато една нота не е на място." : "Целта е под 17 цента (1 мория): тогава ще чуваш и собствените си малки грешки.");
  } else {
    s = score((100 * g.right) / g.qs.length);
    text = `Позна ${g.right} от ${g.qs.length}. ` + (g.right === g.qs.length ? "Знаеш къде е всяка нота спрямо Ни." : "Пей наум стълбицата от Ни до нотата, ако не я познаваш веднага.");
  }
  track("ear", { kind: g.kind, score: s.points, longest });
  text += ` Най-добра серия от верни отговори: ${longest}.`;
  const r = award("ear:" + g.kind, s, { combo: longest, answers: g.kind === "note" ? g.right : g.st.right });
  $("earres").innerHTML = r.html + `<p>${esc(text)}</p>`;
  stopEar();
  renderEarBadges();
}

export function stopEar(): void {
  clearTimeout(timer);
  if (g) hush();
  g = null;
  $("earbox").classList.add("hide");
  $("eargames").classList.remove("hide");
}

function start(kind: "pitch" | "note"): void {
  stopEar();
  ctx(true);
  g = kind === "pitch" ? { kind, st: new Staircase(), q: { base: 0, diff: 0 }, i: 0, wait: false } : { kind, qs: noteQuestions(NOTE_ROUNDS, Math.random, due("ear")), i: 0, right: 0, wait: false };
  $("earres").innerHTML = "";
  $("eargames").classList.add("hide");
  $("earbox").classList.remove("hide");
  progress();
  buttons();
  ask();
}

export function renderEarBadges(): void {
  for (const k of ["pitch", "note"]) {
    const t = bestText("ear:" + k);
    $("earb-" + k).textContent = t;
    $("earb-" + k).className = t ? "badge st" : "hide";
  }
}

export function initEar(): void {
  renderEarBadges();
  $("eargames").addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-ear]");
    if (b) start(b.dataset.ear as "pitch" | "note");
  });
  $("earbtns").addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-a]");
    if (!b) return;
    ctx(true); // resume (or renew) the sound inside the tap: the next question plays from a timer
    answer(b.dataset.a as string);
  });
  $("earstop").onclick = stopEar;
}
