/**
 * End-to-end check in a real browser: a robot singer (e2e/robot.js) sings into the
 * app instead of a microphone, and we assert on what the app concludes.
 *   npm run build && npm run e2e            (all scenarios)
 *   npm run e2e -- lesson-flat              (one scenario)
 *   E2E_URL=https://… npm run e2e           (against a deployed site instead of the local build)
 */
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

// resolved through require so that a globally installed Playwright (NODE_PATH) is found too
const { chromium } = createRequire(import.meta.url)("playwright");
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = process.env.E2E_OUT || join(ROOT, "e2e", "out");
const PORT = 4173;
const REMOTE = process.env.E2E_URL;
const URL = REMOTE ? REMOTE.replace(/\/?$/, "/") : `http://localhost:${PORT}/`;
const only = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });

let server = null;
if (!REMOTE) {
  server = spawn(process.execPath, [join(ROOT, "node_modules", "vite", "bin", "vite.js"), "preview", "--port", String(PORT), "--strictPort"], { cwd: ROOT, stdio: "pipe" });
  await new Promise((res, rej) => {
    server.stdout.on("data", (d) => String(d).includes("localhost") && res());
    server.on("exit", (c) => rej(new Error("preview exited " + c)));
    setTimeout(() => rej(new Error("preview did not start")), 20000);
  });
}

// a deployed site may only be reachable through the machine's outbound proxy
const proxy = REMOTE && (process.env.HTTPS_PROXY || process.env.https_proxy);
const browser = await chromium.launch({
  args: ["--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream"],
  ...(proxy ? { proxy: { server: proxy } } : {}),
});
const failures = [];
const check = (name, cond, detail = "") => {
  console.log(`  ${cond ? "ok  " : "FAIL"} ${name}${detail ? "  [" + detail + "]" : ""}`);
  if (!cond) failures.push(name);
};

async function open(settings = {}, viewport = { width: 1100, height: 900 }, extra = {}, touch = false) {
  const c = await browser.newContext({ viewport, deviceScaleFactor: touch ? 2 : 1, permissions: ["microphone"], isMobile: touch, hasTouch: touch });
  const page = await c.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.addInitScript({ path: join(ROOT, "e2e", "robot.js") });
  await page.addInitScript(
    ([s, x]) => {
      localStorage.setItem("psaltika3:settings", JSON.stringify(s));
      for (const k in x) localStorage.setItem("psaltika3:" + k, JSON.stringify(x[k]));
    },
    [{ hp: true, bpm: 96, ...settings }, extra],
  );
  await page.goto(URL);
  await page.waitForFunction(() => !!window.psaltika && document.fonts.status === "loaded");
  return { page, errors, close: () => c.close() };
}
/** Click a start button and wait until the app is really running (the microphone opens asynchronously). */
const go = async (page, sel) => {
  await page.click(sel);
  await page.waitForFunction(() => window.psaltika.state().running, null, { timeout: 15000 });
};
const idle = (page, timeout) => page.waitForFunction(() => !window.psaltika.state().running, null, { timeout });
const text = (page, sel) => page.locator(sel).innerText();
const shot = (page, name) => page.screenshot({ path: join(OUT, name + ".png"), fullPage: true });

const scenarios = {
  async collection() {
    const { page, errors, close } = await open({ warmup: false }, { width: 768, height: 900 });
    await page.evaluate(() => localStorage.setItem("psaltika3:progress", JSON.stringify({
      total: 95, best: { "ex:lad1": 95 }, days: [], low: null,
    })));
    await page.reload();
    await page.click("#collection");
    check("240 achievements, existing records count", /[1-9]\d* \/ 240/.test(await text(page, "#album-total")));
    check("first companion is visible after earning it", (await text(page, "#feature")).includes("Лисичето Рижко"));
    await page.click("#enlarge");
    await page.waitForSelector("#miniature[open] .painting.panel-0");
    const painted = await page.locator("#miniature .painting").evaluate(async el => {
      const img = new Image();
      img.src = getComputedStyle(el).backgroundImage.slice(5, -2);
      await img.decode();
      return img.naturalWidth / 4 === img.naturalHeight / 3 && img.naturalWidth >= 1024;
    });
    check("the painted panel loads with square cells", painted);
    check("the enlarged portrait names the character", (await text(page, "#miniature-title")) === "Лисичето Рижко");
    check("the companion's story is shown on zoom", (await text(page, "#miniature-story")).includes("лютнята"));
    await page.keyboard.press("Escape");
    check("closing the enlarged portrait returns to the album", await page.locator("#album[open]").isVisible());
    await page.selectOption("#album-status", "locked");
    await page.click('[data-badge="days/2"]');
    check("locked artwork, title and accessible names remain secret", await page.evaluate(() => {
      const tiles = document.querySelectorAll(".token.locked");
      return tiles.length > 0 && [...tiles].every(t => t.querySelector(".sealed") && !t.outerHTML.includes("Искро")) &&
        !!document.querySelector("#feature .sealed") && !document.querySelector("#feature").innerHTML.includes("Искро") &&
        !document.querySelector("#miniature-story").textContent &&
        !document.querySelector("#enlarge, #feature .painting, #grid .painting, #miniature .painting");
    }));
    await page.fill("#album-search", "Искро");
    check("search cannot reveal hidden companions", await page.locator("#grid .token").count() === 0);
    await page.fill("#album-search", "");
    await page.selectOption("#album-status", "earned");
    await page.click('[data-badge="ex:lad1/95"]');
    await page.click("#equip");
    await page.click("#album-close");
    await page.reload();
    await page.waitForSelector(".rank .companion");
    check("equipped companion survives reload", !!(await page.locator(".rank .tier-3").count()));
    await page.setViewportSize({ width: 390, height: 800 });
    await page.click("#collection");
    await page.selectOption("#album-status", "locked");
    await page.fill("#album-search", "Стълбица нагоре");
    await page.click('[data-badge="ex:lad1/100"]');
    check("locked token shows goal and cannot be equipped", !(await page.locator("#equip").count()) && /95 \/ 100/.test(await text(page, "#feature")));
    await page.click("#practice-link");
    check("goal opens the right exercise", (await page.locator("#pick").inputValue()) === "lad1");
    await page.click("#faster");
    check("tempo stepper changes BPM", (await page.locator("#bpm").inputValue()) === "98");
    await page.click("#nextEx");
    check("next exercise selected", (await page.locator("#pick").inputValue()) === "lad2");
    await page.click('[data-task="ear"]');
    check("mission opens a ten-question ear game", (await page.locator("#rounds i").count()) === 10);
    check("no page errors", errors.length === 0, errors.join(" | ").slice(0, 300));
    await close();
  },

  async warmup() {
    const { page, errors, close } = await open({ bpm: 160, ni: 140 });
    await page.waitForSelector(".warming #warmup");
    await page.evaluate(() => { window.__robot.glide = () => 132; });
    await page.waitForFunction(() => /по-високо/.test(document.querySelector("#nowh").textContent));
    check("live pitch correction before scoring", await page.locator("#trail").isVisible());
    await page.evaluate(() => { window.__robot.glide = () => 140; });
    await page.waitForFunction(() => /точно/.test(document.querySelector("#nowh").textContent));
    await page.evaluate(() => { window.__robot.glide = null; });
    await go(page, "#listen");
    await page.waitForFunction(() => window.psaltika.state().k >= 4 && /точно/.test(document.querySelector("#nowh").textContent), null, { timeout: 10000 });
    await shot(page, "sing-along");
    check("the unscored example shows pitch vs target", await page.locator(".tracing #trail").isVisible());
    await idle(page, 18000);
    check("an example awards no points or saved score", await page.evaluate(() => !localStorage.getItem("psaltika3:progress") && !localStorage.getItem("psaltika3:lastres")));
    await page.click("#warmup");
    await page.waitForSelector(".warming");
    await page.click('[data-t="ear"]');
    check("leaving the exercise cancels warmup", !(await page.locator(".warming").count()));
    check("no page errors", errors.length === 0, errors.join(" | ").slice(0, 300));
    await close();
  },


  /** The page loads, every tab renders, the neume font is there. */
  async tabs() {
    const { page, errors, close } = await open();
    const nm = await page.evaluate(() => document.fonts.check('30px "Neanes"'));
    check("neume font loaded", nm);
    const nEx = await page.locator("#pick option").count();
    check("the built-in exercises are offered", nEx >= 20, String(nEx));
    await shot(page, "tab-ex");
    for (const t of ["lad", "voice", "ear", "tap", "signs", "set"]) {
      await page.click(`#tabs button[data-t="${t}"]`);
      await page.waitForTimeout(150);
      await shot(page, "tab-" + t);
    }
    check("no page errors", errors.length === 0, errors.join(" | ").slice(0, 300));
    await close();
  },

  /** A clean singer, the whole exercise in time. */
  async timed() {
    const { page, errors, close } = await open({ mode: "time" });
    await go(page, "#go");
    await page.waitForTimeout(6000);
    await shot(page, "timed-running");
    await idle(page, 90000);
    await page.waitForSelector("#res:not(.hide)");
    const cards = await text(page, "#cards");
    console.log("   ", cards.replace(/\n+/g, " | "));
    const pct = +(/(\d+)%\s*\n?\s*Точна височина/.exec(cards) || [])[1];
    const tim = +(/(\d+)%\s*\n?\s*Започнати навреме/.exec(cards) || [])[1];
    check("clean singer: pitch ≥ 95 %", pct >= 95, pct + "%");
    check("clean singer: timing ≥ 90 %", tim >= 90, tim + "%");
    check("no wrong-octave card", !/грешна октава/.test(cards));
    await shot(page, "timed-result");
    check("no page errors", errors.length === 0, errors.join(" | ").slice(0, 300));
    await close();
  },

  /** The lesson with a clean singer: each line twice, then the whole thing, no repeats. */
  async "lesson-clean"() {
    const { page, errors, close } = await open({ mode: "coach" });
    const lines = await page.evaluate(() => /(\d+) ред/.exec(document.getElementById("exinfo").textContent)[1]);
    await go(page, "#go");
    await page.waitForTimeout(9000);
    await shot(page, "lesson-running");
    await idle(page, 240000);
    const cards = await text(page, "#cards");
    console.log("   ", cards.replace(/\n+/g, " | "), "· lines:", lines);
    const takes = +(/(\d+)\s*\n?\s*Изпълнения общо/.exec(cards) || [])[1];
    check("all lines mastered", new RegExp(`${lines} от ${lines}\\s*\\n?\\s*Овладени`).test(cards));
    check("no extra repeats (lines × 2 + final)", takes === lines * 2 + 1, String(takes));
    check("lesson shows the mean accuracy of the takes", /(9\d|100)%\s*\n?\s*Средна точност/.test(cards));
    check("lesson ends with success", /всички редове са чисти/.test(await text(page, "#msg")));
    await shot(page, "lesson-done");
    check("no page errors", errors.length === 0, errors.join(" | ").slice(0, 300));
    await close();
  },

  /** A singer who is flat on one note for the first two takes: the line must be repeated and the note named. */
  async "lesson-flat"() {
    const { page, errors, close } = await open({ mode: "coach", demo: true });
    await page.evaluate(() => {
      window.__robot.rule = (st) => (st.k === 2 && st.take < 2 ? -60 : 0);
    });
    await go(page, "#go");
    await page.waitForFunction(() => /✗/.test(document.getElementById("cv").textContent), null, { timeout: 60000 });
    const v = await text(page, "#cv");
    const say = await text(page, "#csay");
    console.log("   ", v, "|", say.replace(/\n+/g, " | "));
    check("failed take is reported", /✗/.test(v));
    check("the flat note is named with its size", /ниско/.test(say) && /\d+ ц/.test(say), say);
    check("the bad note is outlined on the sheet", (await page.locator("#sheet .badn").count()) >= 1);
    await shot(page, "lesson-correction");
    await page.waitForFunction(() => window.psaltika.state().phase === "demo", null, { timeout: 20000 });
    check("the line is played back before the retry", true);
    await idle(page, 300000);
    const cards = await text(page, "#cards");
    console.log("   ", cards.replace(/\n+/g, " | "));
    const takes = +(/(\d+)\s*\n?\s*Изпълнения общо/.exec(cards) || [])[1];
    const lines = +(/от (\d+)\s*\n?\s*Овладени/.exec(cards) || [])[1];
    check("the line was repeated (more takes than a clean lesson)", takes > lines * 2 + 1, String(takes));
    check("in the end every line is mastered", new RegExp(`${lines} от ${lines}\\s*\\n?\\s*Овладени`).test(cards));
    check("no page errors", errors.length === 0, errors.join(" | ").slice(0, 300));
    await close();
  },

  /** The loop: every take gets a percent; a flat take scores lower; stopping shows all takes. */
  async loop() {
    const { page, errors, close } = await open({ mode: "loop" });
    await page.evaluate(() => {
      window.__robot.rule = (st) => (st.take === 1 ? -40 : 0);
    });
    await go(page, "#go");
    await page.waitForFunction(() => document.querySelectorAll("#cpc b").length >= 2, null, { timeout: 90000 });
    const chips = (await text(page, "#cpc")).split(/\s+/).filter(Boolean).map((x) => parseInt(x));
    const v = await text(page, "#cv");
    console.log("   ", chips.join(" "), "|", v);
    check("clean first take ≥ 90 %", chips[0] >= 90, chips[0] + "%");
    check("flat second take scores lower", chips[1] < chips[0] - 15, chips.join(" "));
    check("the verdict gives the percent and the change", /Точност \d+%/.test(v) && /от предишния/.test(v), v);
    await shot(page, "loop-running");
    await page.click("#go");
    await idle(page, 10000);
    const cards = await text(page, "#cards");
    console.log("   ", cards.replace(/\n+/g, " | "));
    check("summary shows the best take", /Най-добър опит/.test(cards));
    check("reward shows a percent", /\d+%/.test(await text(page, "#reward")));
    check("history has the loop", /цикъл/.test(await text(page, "#hist")));
    await shot(page, "loop-done");
    check("no page errors", errors.length === 0, errors.join(" | ").slice(0, 300));
    await close();
  },

  /** A singer an octave low: the app must say "octave", not "wrong note". */
  async "lesson-octave"() {
    const { page, errors, close } = await open({ mode: "coach", ni: 196 });
    await page.evaluate(() => {
      window.__robot.rule = () => -1200;
    });
    await go(page, "#go");
    await page.waitForFunction(() => window.psaltika.state().phase === "sing", null, { timeout: 30000 });
    await page.waitForTimeout(1200);
    const live = await text(page, "#nowh");
    check("live hint says an octave too low", /октава по-ниско/.test(live), live);
    await shot(page, "octave-live");
    await page.waitForFunction(() => /✗/.test(document.getElementById("cv").textContent), null, { timeout: 60000 });
    const say = await text(page, "#csay");
    console.log("   ", say.replace(/\n+/g, " | "));
    check("verdict says the whole line is an octave low", /октава/.test(say) && /ниско/.test(say), say);
    await page.click("#go");
    check("no page errors", errors.length === 0, errors.join(" | ").slice(0, 300));
    await close();
  },

  /** Nobody sings: the lesson must not count it as mistakes, and must stop. */
  async "lesson-silent"() {
    const { page, errors, close } = await open({ mode: "coach" });
    await page.evaluate(() => {
      window.__robot.rule = () => null;
    });
    await go(page, "#go");
    await idle(page, 90000);
    const m = await text(page, "#msg");
    check("silence stops the lesson with a microphone hint", /Не те чувам/.test(m), m);
    check("no page errors", errors.length === 0, errors.join(" | ").slice(0, 300));
    await close();
  },

  /** Note by note, with a singer who lands 35 cents sharp and then corrects. */
  async step() {
    const { page, errors, close } = await open({ mode: "step", guide: false });
    await page.evaluate(() => {
      let k = -1;
      let t0 = 0;
      window.__robot.rule = (st) => {
        if (st.k !== k) {
          k = st.k;
          t0 = performance.now();
        }
        return st.k % 3 === 1 && performance.now() - t0 < 450 ? 35 : 0;
      };
    });
    await go(page, "#go");
    await idle(page, 180000);
    const cards = await text(page, "#cards");
    console.log("   ", cards.replace(/\n+/g, " | "));
    const direct = +(/(\d+)%\s*\n?\s*Уцелени от първия път/.exec(cards) || [])[1];
    check("all notes sung", /(\d+) от \1\s*\n?\s*Изпети/.test(cards));
    check("first-landing misses are counted (≈ two thirds direct)", direct >= 55 && direct <= 80, direct + "%");
    await shot(page, "step-result");
    check("no page errors", errors.length === 0, errors.join(" | ").slice(0, 300));
    await close();
  },

  /** Ladder drills: the scale alone, then the long-tone drill with a drifting voice. */
  async ladder() {
    const { page, errors, close } = await open();
    await page.click('#tabs button[data-t="lad"]');
    // the ison can be switched off in the ladder, and the exercise metronome too
    const ison0 = await text(page, "#ldison");
    await page.click("#ldison");
    check("ladder ison toggles", ison0 !== (await text(page, "#ldison")), ison0 + " → " + (await text(page, "#ldison")));
    await page.click("#ldison");
    check("metronome toggle exists", /Метроном: вкл/.test(await text(page, "#metx")));
    await go(page, '[data-drill="solo"]');
    await page.waitForTimeout(2500);
    await shot(page, "ladder-running");
    await idle(page, 120000);
    let cards = await text(page, "#ldcards");
    console.log("   ", cards.replace(/\n+/g, " | "));
    check("scale alone: 15 of 15 direct", /15 от 15/.test(cards), cards.split("\n")[0]);
    check("per-note table is filled", !/още не е мерена/.test(await text(page, "#ldtab")));
    check("a clean scale earns three stars", /★★★/.test(await text(page, "#ldreward")));
    // the guided scale sung legato: the voice stays on the old note through the guide tone
    // and only then moves; that tail must not be taken for the next note's landing
    await page.evaluate(() => {
      window.__robot.legato = true;
    });
    await go(page, '[data-drill="up"]');
    await idle(page, 120000);
    cards = await text(page, "#ldcards");
    console.log("   ", cards.replace(/\n+/g, " | "));
    check("legato scale with the guide: 15 of 15 direct", /15 от 15/.test(cards), cards.split("\n")[0]);
    await page.evaluate(() => {
      window.__robot.legato = false;
    });
    // long tones that sag 40 cents over four seconds
    await page.evaluate(() => {
      let k = -1;
      let t0 = 0;
      window.__robot.rule = (st) => {
        if (st.k !== k) {
          k = st.k;
          t0 = performance.now();
        }
        const s = (performance.now() - t0) / 1000;
        return s < 1 ? 0 : -Math.min(40, (s - 1) * 13);
      };
    });
    await go(page, '[data-drill="hold"]');
    await idle(page, 120000);
    cards = await text(page, "#ldcards");
    console.log("   ", cards.replace(/\n+/g, " | "));
    check("sagging long tones are reported as falling", /Пада към края/.test(cards));
    await shot(page, "ladder-result");
    check("no page errors", errors.length === 0, errors.join(" | ").slice(0, 300));
    await close();
  },

  /** Voice tab: a glide over a baritone range must give a sensible Ни; the tuner names the octave. */
  async voice() {
    const { page, errors, close } = await open({ ni: 220 });
    await page.click('#tabs button[data-t="voice"]');
    await page.evaluate(() => {
      // A2 … F4, up and down twice in 12 s
      const lo = Math.log2(98);
      const hi = Math.log2(349);
      window.__robot.glide = (t) => 2 ** (lo + (hi - lo) * (0.5 - 0.5 * Math.cos((t * 2 * Math.PI) / 6)));
    });
    await page.click("#rgo");
    await page.waitForTimeout(5000);
    await shot(page, "voice-measuring");
    await page.waitForSelector("#useni", { timeout: 30000 });
    const res = await text(page, "#rres");
    console.log("   ", res.replace(/\n+/g, " | "));
    const m = /от.*?\((\d+) полутона\)/.exec(res);
    check("range ≈ 22 semitones", m && +m[1] >= 20 && +m[1] <= 23, m ? m[1] : res);
    await page.click("#useni");
    const ni = await page.evaluate(() => window.psaltika.settings.ni);
    check("Ни moved into the voice (110–150 Hz)", ni >= 110 && ni <= 150, String(ni));
    // now hold the upper Ни′ and read the tuner
    await page.evaluate(() => {
      const f = window.psaltika.settings.ni * 2;
      window.__robot.glide = () => f;
    });
    await page.waitForTimeout(1500);
    const o = await text(page, "#tuo");
    const n = await text(page, "#tun");
    check("tuner names the note and its octave", /Ни/.test(n) && /горно Ни/.test(o), n + " / " + o);
    await shot(page, "voice-result");
    check("no page errors", errors.length === 0, errors.join(" | ").slice(0, 300));
    await close();
  },

  /** Low-voice drill: with Ке₋ as the record it aims at Ди₋, and a clean singer sets a new record. */
  async low() {
    const { page, errors, close } = await open({}, undefined, { progress: { best: {}, total: 0, days: [], low: -2 } });
    await page.click('#tabs button[data-t="lad"]');
    check("the record is shown on the drill", /рекорд Ке₋/.test(await text(page, "#drills")));
    await go(page, '[data-drill="low"]');
    await idle(page, 120000);
    const m = await text(page, "#ldmsg");
    console.log("   ", m);
    check("new lowest note Ди₋", /Нов най-нисък тон: Ди₋/.test(m));
    check("no page errors", errors.length === 0, errors.join(" | ").slice(0, 300));
    await close();
  },

  /** Ear games: a round of "which note", answered always Ни; points and stars are given. */
  async ear() {
    const { page, errors, close } = await open();
    // listen to what goes to the speakers
    await page.evaluate(() => {
      const connect = AudioNode.prototype.connect;
      AudioNode.prototype.connect = function (dst, ...r) {
        if (dst instanceof AudioDestinationNode && !window.__out) {
          window.__out = dst.context.createAnalyser();
          connect.call(window.__out, dst);
        }
        if (dst instanceof AudioDestinationNode) connect.call(this, window.__out);
        return connect.call(this, dst, ...r);
      };
    });
    const loud = () =>
      page.evaluate(() => {
        if (!window.__out) return 0;
        const a = new Float32Array(window.__out.fftSize);
        window.__out.getFloatTimeDomainData(a);
        return Math.max(...a.map(Math.abs));
      });
    await page.click('#tabs button[data-t="ear"]');
    await page.click('[data-ear="pitch"]');
    await page.waitForTimeout(500);
    check("higher/lower plays a tone", (await loud()) > 0.02);
    await page.click("#earstop");
    await page.click('[data-ear="note"]');
    await page.waitForTimeout(500);
    check("which-note plays a tone", (await loud()) > 0.02);
    for (let i = 0; i < 10; i++) {
      await page.waitForSelector('#earbtns [data-a="0"]', { state: "visible" });
      await page.waitForFunction(() => !/^(вярно|не,)/.test(document.querySelector("#earh").textContent));
      await page.click('#earbtns [data-a="0"]');
    }
    await page.waitForSelector("#earres .reward", { timeout: 15000 });
    const r = await text(page, "#earres");
    console.log("   ", r.replace(/\n+/g, " | "));
    check("ear game gives a result with stars", /точки/.test(r) && /Позна \d+ от 10/.test(r));
    check("the level bar shows the points", /т\./.test(await text(page, "#game")));
    await shot(page, "ear-result");
    check("no page errors", errors.length === 0, errors.join(" | ").slice(0, 300));
    await close();
  },

  /**
   * Impatient hands: a slow permission prompt, double clicks, leaving the tab while the
   * microphone is still opening. Only one run may start, and no microphone may stay on.
   */
  async races() {
    const { page, errors, close } = await open({ mode: "time" });
    await page.evaluate(() => {
      const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      window.__tracks = [];
      window.__gum = 0;
      navigator.mediaDevices.getUserMedia = async (c) => {
        window.__gum++;
        await new Promise((r) => setTimeout(r, 700));
        const s = await real(c);
        window.__tracks.push(...s.getTracks());
        return s;
      };
    });
    const live = () => page.evaluate(() => window.__tracks.filter((t) => t.readyState === "live").length);
    // a double click while the prompt is open starts one run
    await page.click("#go");
    await page.click("#go", { force: true });
    await page.waitForFunction(() => window.psaltika.state().running, null, { timeout: 15000 });
    await page.waitForTimeout(1200);
    check("double click: one microphone", (await live()) === 1, String(await live()));
    await page.click("#go");
    await idle(page, 5000);
    await page.waitForTimeout(100);
    check("stop: microphone closed", (await live()) === 0, String(await live()));
    // leaving the tab while the microphone opens: nothing keeps running
    await page.click("#go");
    await page.click('#tabs button[data-t="lad"]');
    await page.waitForTimeout(1500);
    check("tab left during the prompt: not running", !(await page.evaluate(() => window.psaltika.state().running)));
    check("tab left during the prompt: microphone closed", (await live()) === 0, String(await live()));
    // the same for a ladder drill, started twice
    await page.click('[data-drill="up"]');
    await page.click('[data-drill="up"]', { force: true }).catch(() => {});
    await page.waitForFunction(() => window.psaltika.state().running, null, { timeout: 15000 });
    await page.waitForTimeout(1000);
    check("ladder double click: one microphone", (await live()) === 1, String(await live()));
    await page.click('#tabs button[data-t="voice"]');
    await page.waitForTimeout(200);
    check("ladder left: microphone closed", (await live()) === 0, String(await live()));
    // the voice tab: the ison stops when the tab is left, even with the microphone off
    await page.click("#tison");
    await page.click('#tabs button[data-t="ear"]');
    await page.click('#tabs button[data-t="voice"]');
    check("voice ison stops with the tab", /изкл/.test(await text(page, "#tison")), await text(page, "#tison"));
    check("no page errors", errors.length === 0, errors.join(" | ").slice(0, 300));
    await close();
  },

  /** Phone width: nothing overflows. */
  async touch() {
    const { page, errors, close } = await open({ bpm: 140, warmup: false }, { width: 320, height: 568 }, {}, true);
    // Browsers without native fullscreen must still handle a rotation mid-example.
    await page.evaluate(() => Object.defineProperty(Element.prototype, "requestFullscreen", { value: undefined }));
    await page.tap("#warmup");
    await page.waitForSelector(".warming #trail");
    await page.evaluate(() => { window.__robot.glide = () => window.psaltika.settings.ni; });
    await page.waitForFunction(() => /точно/.test(document.querySelector("#nowh").textContent));
    await page.evaluate(() => { window.__robot.glide = null; });
    await page.tap("#listen");
    await page.waitForFunction(() => window.psaltika.state().k >= 2 && /точно/.test(document.querySelector("#nowh").textContent));
    for (const [width, height] of [[320, 568], [844, 390], [390, 700]]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction(() => {
        const cv = document.querySelector("#exlad");
        return cv.clientWidth > 100 && Math.abs(cv.width - cv.clientWidth * 2) <= 2;
      }, null, { timeout: 2500 });
      const inside = await page.evaluate(() => ["#go", "#exlad", "#nown", "#sheet"].every(sel => {
        const r = document.querySelector(sel).getBoundingClientRect();
        return r.top >= -1 && r.left >= -1 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1 && r.height > 0;
      }));
      check("touch example, graph and controls stay visible at " + width + "×" + height, inside);
      await shot(page, "touch-" + width);
    }
    await page.tap("#go");
    await idle(page, 5000);
    check("touch stop ends the demo without an award", await page.evaluate(() => !localStorage.getItem("psaltika3:progress")));
    check("no page errors", errors.length === 0, errors.join(" | ").slice(0, 300));
    await close();
  },

  async mobile() {
    const { page, errors, close } = await open({ mode: "coach" }, { width: 390, height: 800 });
    for (const t of ["ex", "lad", "voice", "ear", "set"]) {
      await page.click(`#tabs button[data-t="${t}"]`);
      await page.waitForTimeout(150);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      check(`no sideways scroll on "${t}"`, over <= 1, over + "px");
      await shot(page, "mobile-" + t);
    }
    check("no page errors", errors.length === 0, errors.join(" | ").slice(0, 300));
    await close();
  },

  /** Phone: singing opens the full-screen view (big note, neumes, buttons); it closes when singing ends. */
  async focus() {
    const vis = (page, sel) =>
      page.evaluate((s) => {
        const r = document.querySelector(s).getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight + 1;
      }, sel);
    const focused = (page) => page.evaluate(() => document.body.classList.contains("focus"));
    {
      const { page, errors, close } = await open({ mode: "coach" }, { width: 390, height: 700 });
      await go(page, "#go");
      check("singing on a phone opens the full-screen view", await focused(page));
      check("the tabs are put away", !(await page.locator("#tabs").isVisible()));
      for (const sel of ["#nown", "#ndl", "#sheet", "#go", "#exfsx"]) check(`${sel} is on screen`, await vis(page, sel));
      const over = await page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight]);
      check("nothing overflows the screen", over[0] <= 1 && over[1] <= 1, over.join(","));
      const big = await page.evaluate(() => parseFloat(getComputedStyle(document.getElementById("nown")).fontSize));
      check("the target is readable without crowding the graph", big >= 40 && big <= 56, big + "px");
      const graph = await page.locator("#exlad").boundingBox();
      check("the pitch ladder fills at least 40% of the row", graph.width >= 0.4 * (await page.locator(".studio .stage").boundingBox()).width, graph.width + "px");
      await shot(page, "focus-ex");
      await page.click("#exfsx");
      check("✕ closes the view, singing goes on", !(await focused(page)) && (await page.evaluate(() => window.psaltika.state().running)));
      await page.click("#go");
      await idle(page, 5000);
      await page.click("#exfs");
      check("⛶ opens the view by hand", await focused(page));
      await go(page, "#go");
      await page.click("#go");
      await idle(page, 5000);
      check("stopping closes the view", !(await focused(page)));
      await page.click('#tabs button[data-t="lad"]');
      await page.click('[data-drill="up"]');
      await page.waitForFunction(() => window.psaltika.state().running, null, { timeout: 15000 });
      check("a ladder drill opens the view", await focused(page));
      for (const sel of ["#ldn", "#ldndl", "#ladcv", "#ldstop"]) check(`${sel} is on screen`, await vis(page, sel));
      await shot(page, "focus-lad");
      await page.click("#ldstop");
      await idle(page, 5000);
      check("stopping the drill closes the view", !(await focused(page)));
      await page.click("#ladfs");
      check("⛶ on the ladder before a drill shows the drills to choose from", (await focused(page)) && (await vis(page, '[data-drill="up"]')));
      check("…and no idle needle", !(await page.locator("#ldndl").isVisible()));
      await page.click('[data-drill="up"]');
      await page.waitForFunction(() => window.psaltika.state().running, null, { timeout: 15000 });
      check("a drill started there shows the note and the ladder", (await vis(page, "#ldn")) && (await vis(page, "#ladcv")) && !(await page.locator("#drills").isVisible()));
      await page.click("#ldstop");
      await idle(page, 5000);
      check("no page errors", errors.length === 0, errors.join(" | ").slice(0, 300));
      await close();
    }
    {
      const { page, close } = await open({ mode: "coach", focus: "never" }, { width: 390, height: 700 });
      await go(page, "#go");
      check('"never" keeps the normal page on a phone', !(await focused(page)));
      await page.click("#go");
      await close();
    }
    {
      const { page, close } = await open({ mode: "coach" });
      await go(page, "#go");
      check("a wide screen keeps the normal page", !(await focused(page)));
      await page.click("#go");
      await close();
    }
  },

  /** A release published while the page is open is noticed: a banner while in front, a reload on return. */
  async update() {
    const c = await browser.newContext({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 1 });
    const page = await c.newPage();
    await page.clock.install();
    let released = false;
    await page.route(URL, async (route) => {
      const r = await route.fetch();
      const body = (await r.text()).replace(/(assets\/index-)[\w-]+\.js/, released ? "$1NEXT.js" : "$&");
      await route.fulfill({ response: r, body });
    });
    await page.goto(URL);
    await page.waitForFunction(() => !!window.psaltika);
    let loads = 0;
    page.on("load", () => loads++);
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await page.clock.runFor(10 * 60 * 1000 + 100);
    await page.waitForTimeout(300);
    check("same release: no banner, no reload", loads === 0 && (await page.locator("#update").count()) === 0);
    released = true;
    await page.clock.runFor(10 * 60 * 1000 + 100);
    await page.locator("#update").waitFor({ timeout: 3000 }).catch(() => {});
    check("new release: banner offered", (await page.locator("#update").count()) === 1);
    const setHidden = (h) =>
      page.evaluate((h) => {
        Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
        document.dispatchEvent(new Event("visibilitychange"));
      }, h);
    // a short look at another app: the results on screen are kept, the banner stays
    await setHidden(true);
    await page.clock.runFor(60 * 1000);
    await setHidden(false);
    await page.waitForTimeout(500);
    check("new release: no reload after a short absence", loads === 0);
    const reloaded = page.waitForEvent("load", { timeout: 5000 }).then(() => true, () => false);
    await setHidden(true);
    await page.clock.runFor(31 * 60 * 1000);
    await setHidden(false);
    check("new release: reload on return after a long absence", await reloaded);
    await c.close();
  },

  /** The long-tone exercise in time with Ву sung high: the detail view, zoom, export and import. */
  async detail() {
    const { page, errors, close } = await open({ mode: "time", bpm: 120 }, { width: 1100, height: 900 }, { last: "hold" });
    await page.evaluate(() => {
      // Ву (notes 3 and 5) 45 cents high, everything else clean
      window.__robot.rule = (st) => (st.k === 2 || st.k === 4 ? 45 : 0);
    });
    check("the long-tone exercise is offered", (await page.locator("#pick").inputValue()) === "hold");
    await go(page, "#go");
    await idle(page, 90000);
    await page.waitForSelector("#detail:not(.hide)");
    const opts = await page.locator("#dtake option").count();
    check("the take is listed for the detail view", opts === 1, String(opts));
    const vu = await page.locator("#dstats tr", { hasText: "Ву" }).innerText();
    const pa = await page.locator("#dstats tr", { hasText: "Па" }).innerText();
    console.log("    Ву:", vu.replace(/\s+/g, " "), "| Па:", pa.replace(/\s+/g, " "));
    check("Ву is reported high", /\+4\d ц/.test(vu) && /високо/.test(vu), vu);
    check("Па is reported clean", /точно и постоянно/.test(pa), pa);
    await page.click("#znext");
    await page.click("#znext");
    await page.click("#znext");
    const note = await text(page, "#dnote");
    check("the third note opens with its shape", /^Ву/.test(note) && /Начало → среда → край/.test(note) && /Време в допуска/.test(note), note.replace(/\n+/g, " | ").slice(0, 200));
    const box = await page.locator("#zcv").boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -600);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await shot(page, "detail-zoom");
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#xjson")]);
    const path = join(OUT, "detail-export.json");
    await dl.saveAs(path);
    const { readFileSync } = await import("node:fs");
    const ex = JSON.parse(readFileSync(path, "utf8"));
    check("JSON export has the take with its pitch frames", ex.format === "psaltika-takes" && ex.takes.length === 1 && ex.takes[0].frames.t.length > 1000, ex.takes?.[0]?.frames?.t?.length);
    const [dl2] = await Promise.all([page.waitForEvent("download"), page.click("#xcsv")]);
    check("CSV export is offered", /\.csv$/.test(dl2.suggestedFilename()));
    await page.click("#xcopy");
    await page.waitForSelector("#dsumbox:not(.hide)");
    const sum = await page.locator("#dsum").inputValue();
    check("the summary has a line for Ву", /^Ву: /m.test(sum), sum.slice(0, 120));
    await page.reload();
    await page.waitForFunction(() => !!window.psaltika);
    await page.waitForSelector("#detail:not(.hide)", { timeout: 5000 }).catch(() => {});
    check("the take is still there after a reload", (await page.locator("#dtake option").count()) === 1);
    await page.setInputFiles("#ximp", path);
    // the file is read asynchronously: wait for the answer instead of racing it
    await page.waitForFunction(() => /Отворих|Това не е експорт/.test(document.getElementById("dmsg")?.textContent || ""), null, { timeout: 5000 }).catch(() => {});
    const m = await text(page, "#dmsg");
    check("an export can be opened again", /Отворих 1 опит/.test(m) && (await page.locator("#dtake option").count()) === 2, m);
    check("no page errors", errors.length === 0, errors.join(" | ").slice(0, 300));
    await close();
  },

  /** A lesson survives a reload and a trip to the background; the open tab is kept. */
  async resume() {
    const { page, errors, close } = await open({ mode: "coach" });
    await go(page, "#go");
    // two clean takes finish line 1
    await page.waitForFunction(() => /^Ред 2 /.test(document.getElementById("cst").textContent), null, { timeout: 120000 });
    await page.reload();
    await page.waitForFunction(() => !!window.psaltika);
    const b = await text(page, "#resume");
    check("after a reload the lesson can be continued", (await page.locator("#resume").isVisible()) && /ред 2 от/.test(b), b);
    await page.click('#tabs button[data-t="lad"]');
    await page.reload();
    await page.waitForFunction(() => !!window.psaltika);
    check("after a reload the same tab is open", await page.locator("#t-lad").isVisible());
    await page.click('#tabs button[data-t="ex"]');
    await go(page, "#resume");
    await page.waitForTimeout(300);
    const st = await text(page, "#cst");
    check("the lesson goes on from line 2", /^Ред 2 /.test(st), st);
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await idle(page, 5000);
    const m = await text(page, "#msg");
    check("leaving the page pauses the lesson and says how to go on", /Продължи/.test(m) && (await page.locator("#resume").isVisible()), m);
    check("no page errors", errors.length === 0, errors.join(" | ").slice(0, 300));
    await close();
  },

  /** A ladder drill and an exercise sung note by note go on after a trip to the background and a reload. */
  async "resume-steps"() {
    const { page, errors, close } = await open({ mode: "step" });
    const hide = () =>
      page.evaluate(() => {
        Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
        document.dispatchEvent(new Event("visibilitychange"));
      });
    const show = () =>
      page.evaluate(() => {
        Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
        document.dispatchEvent(new Event("visibilitychange"));
      });
    // the ladder: three notes, then the laptop is closed
    await page.click('#tabs button[data-t="lad"]');
    await go(page, '[data-drill="up"]');
    await page.waitForFunction(() => window.psaltika.state().k >= 3, null, { timeout: 30000 });
    await hide();
    await idle(page, 5000);
    await show();
    const m = await text(page, "#ldmsg");
    const b = await text(page, "#ldresume");
    check("ladder: leaving the page pauses the drill and says how to go on", /Продължи/.test(m) && /нота 4 от 15/.test(b), m + " / " + b);
    await page.reload();
    await page.waitForFunction(() => !!window.psaltika);
    check("ladder: after a reload the drill tab and its progress are there", (await page.locator("#t-lad").isVisible()) && /нота 4 от 15/.test(await text(page, "#ldresume")));
    await go(page, "#ldresume");
    await page.waitForTimeout(300);
    const k = await page.evaluate(() => window.psaltika.state().k);
    check("ladder: the drill goes on from note 4", /нота 4 от 15/.test(await text(page, "#ldt")), await text(page, "#ldt"));
    await page.waitForFunction(() => window.psaltika.state().k >= 5, null, { timeout: 30000 });
    await page.click("#ldstop");
    await idle(page, 5000);
    check("a stopped drill earns no stars", !(await page.locator("#ldreward .stars").count()));
    check("ladder: a stopped drill can still be continued", /нота 6 от 15/.test(await text(page, "#ldresume")), String(k));
    // the exercise note by note
    await page.click('#tabs button[data-t="ex"]');
    await go(page, "#go");
    await page.waitForFunction(() => window.psaltika.state().k >= 2, null, { timeout: 30000 });
    await hide();
    await idle(page, 5000);
    await show();
    await page.reload();
    await page.waitForFunction(() => !!window.psaltika);
    const r = await text(page, "#resume");
    check("note by note: after a reload it can be continued, as the main button", /нота 3 от/.test(r) && (await page.locator("#resume.pri").isVisible()), r);
    await go(page, "#resume");
    await page.waitForTimeout(300);
    check("note by note: goes on from note 3", (await page.evaluate(() => window.psaltika.state().k)) === 2 || /Нота 3 /.test(await text(page, "#nowt")), await text(page, "#nowt"));
    await page.waitForFunction(() => window.psaltika.state().k >= 3, null, { timeout: 30000 });
    await page.click("#go");
    await idle(page, 5000);
    const r2 = await text(page, "#resume");
    check("partial step runs earn no points", !(await page.locator("#reward .stars").count()));
    check("note by note: „■ Край“ shows the results and keeps the run", /нота 4 от/.test(r2) && (await page.locator("#res").isVisible()), r2);
    check("no page errors", errors.length === 0, errors.join(" | ").slice(0, 300));
    await close();
  },

  /** Nothing looks reset after a reload: the paused lesson, the last results, one run per mode and per drill. */
  async "resume-view"() {
    const { page, errors, close } = await open({ mode: "coach" });
    const reload = async () => {
      await page.reload();
      await page.waitForFunction(() => !!window.psaltika);
    };
    await go(page, "#go");
    await page.waitForFunction(() => /^Ред 2 /.test(document.getElementById("cst").textContent), null, { timeout: 120000 });
    await page.click("#go");
    await idle(page, 5000);
    await reload();
    const st = await text(page, "#cst");
    check("after a reload the lesson panel shows where it stopped", (await page.locator("#coach").isVisible()) && /^Ред 2 /.test(st) && /На пауза/.test(await text(page, "#cv")), st);
    check("the start button says it starts over", /Отначало/.test(await text(page, "#go")), await text(page, "#go"));
    // a loop on the same exercise does not erase the lesson
    await page.selectOption("#mode", "loop");
    check("in another mode the button only starts", /Пей/.test(await text(page, "#go")), await text(page, "#go"));
    await go(page, "#go");
    await page.waitForFunction(() => /опит 2/.test(document.getElementById("cst").textContent), null, { timeout: 120000 });
    await page.click("#go");
    await idle(page, 5000);
    check("a stopped loop shows its results", await page.locator("#res").isVisible());
    await reload();
    check("the results are still there after a reload", (await page.locator("#res").isVisible()) && /опит/i.test(await text(page, "#cards")) && /Цикълът свърши/.test(await text(page, "#msg")));
    const b = await text(page, "#resume");
    check("the lesson can still be continued after the loop", /урока: ред 2/.test(b), b);
    // two drills, each with its own progress
    await page.click('#tabs button[data-t="lad"]');
    await go(page, '[data-drill="up"]');
    await page.waitForFunction(() => window.psaltika.state().k >= 2, null, { timeout: 30000 });
    await page.click("#ldstop");
    await idle(page, 5000);
    await go(page, '[data-drill="oct"]');
    await page.waitForFunction(() => window.psaltika.state().k >= 1, null, { timeout: 30000 });
    await page.click("#ldstop");
    await idle(page, 5000);
    await reload();
    const lb = await text(page, "#ldresume");
    check("ladder: the drill left last is offered", /Долно и горно Ни, нота 2 от 11/.test(lb) && /На пауза/.test(await text(page, "#ldt")), lb);
    check("ladder: the other drill kept its progress", /Отначало/.test(await text(page, '[data-drill="up"]')) && /Започни/.test(await text(page, '[data-drill="solo"]')));
    check("ladder: its results are still there after a reload", await page.locator("#ldres").isVisible());
    check("no page errors", errors.length === 0, errors.join(" | ").slice(0, 300));
    await close();
  },
};

try {
  for (const [name, fn] of Object.entries(scenarios)) {
    if (only.length && !only.includes(name)) continue;
    console.log(name);
    const t = Date.now();
    try {
      await fn();
    } catch (e) {
      check(name + " ran to the end", false, String(e).split("\n")[0]);
    }
    console.log(`  (${((Date.now() - t) / 1000).toFixed(0)} s)`);
  }
} finally {
  await browser.close();
  server?.kill();
}
console.log(failures.length ? `\n${failures.length} FAILED: ${failures.join("; ")}` : "\nall checks passed");
process.exit(failures.length ? 1 : 0);
