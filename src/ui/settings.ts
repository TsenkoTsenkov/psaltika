/** The settings tab, and the singer's own exercises. */
import { parse } from "../core/notation";
import { midiToHz, NI_PRESETS, niPresetOf, SCALES, western } from "../core/scale";
import { ctx, tone } from "../audio/synth";
import { $, msg } from "./dom";
import { currentExercise, exerciseBusy, fillPick, idle, select, stop, syncToggles } from "./exercise";
import { statsChanged } from "./telemetry";
import { CUSTOM, resetSettings, S, save, saveCustom, type Settings } from "./state";

const NI_SELECTS = ["nisel", "nisel2"];

/** Fixed heights for Ни, in the exercise tab and in the settings. */
function syncNi(): void {
  const m = niPresetOf(S.ni);
  for (const id of NI_SELECTS) {
    const el = $<HTMLSelectElement>(id);
    if (!el.options.length) {
      el.innerHTML =
        NI_PRESETS.map((p) => {
          const hz = midiToHz(p.midi);
          if (id === "nisel") return `<option value="${p.midi}">${western(hz).letter} · ${hz.toFixed(1)} Hz</option>`;
          return `<option value="${p.midi}">Ни = ${western(hz).letter}${p.voice ? " · " + p.voice : ""} (${hz.toFixed(1)} Hz)</option>`;
        }).join("") + '<option value="custom">Собствена височина</option>';
    }
    el.value = m == null ? "custom" : String(m);
  }
}

export function syncForm(): void {
  syncNi();
  $<HTMLInputElement>("ni").value = String(S.ni);
  $<HTMLInputElement>("ptol").value = String(S.ptol);
  $<HTMLInputElement>("ttol").value = String(S.ttol);
  $<HTMLInputElement>("lat").value = String(S.lat || 0);
  $<HTMLSelectElement>("strict").value = S.strict ? "1" : "0";
  $<HTMLSelectElement>("passes").value = String(S.passes);
  $<HTMLSelectElement>("demo").value = S.demo ? "1" : "0";
  $<HTMLSelectElement>("focusm").value = S.focus;
  $<HTMLSelectElement>("cue").value = S.cue ? "1" : "0";
  $<HTMLSelectElement>("warm").value = S.warmup ? "1" : "0";
  $<HTMLSelectElement>("stats").value = S.stats ? "1" : "0";
  const key = S.steps.join(",");
  const preset = $<HTMLSelectElement>("preset");
  if (!preset.options.length) {
    preset.innerHTML =
      SCALES.map((x) => `<option value="${x.steps.join(",")}">${x.n}: ${x.steps.join("-")}</option>`).join("") + '<option value="custom">Собствен</option>';
  }
  preset.value = [...preset.options].some((o) => o.value === key) ? key : "custom";
  $("steps").innerHTML = S.steps.map((s, i) => `<input type="number" min="1" max="30" value="${s}" data-i="${i}" aria-label="стъпка ${i + 1}">`).join("");
  const sum = S.steps.reduce((a, b) => a + b, 0);
  $("sum").textContent = "Сбор: " + sum + " мории" + (sum === 72 ? " ✓" : " (трябва да е 72)") + " · Ни = " + western(S.ni).letter;
}

export function initSettings(): void {
  const num = (id: string, k: "ni" | "ptol" | "ttol" | "lat", lo: number, hi: number): void => {
    $<HTMLInputElement>(id).onchange = (e) => {
      const v = +(e.target as HTMLInputElement).value;
      if (v >= lo && v <= hi) {
        S[k] = v;
        save();
        syncForm();
      }
    };
  };
  num("ni", "ni", 60, 400);
  for (const id of NI_SELECTS) {
    $<HTMLSelectElement>(id).onchange = (e) => {
      const v = (e.target as HTMLSelectElement).value;
      if (v === "custom") return syncForm();
      if (exerciseBusy()) stop(true);
      S.ni = Math.round(midiToHz(+v) * 100) / 100;
      save();
      syncForm();
      idle();
      // let the singer hear the new Ни at once
      const a = ctx(true);
      tone(S.ni, a.currentTime + 0.05, 1.2, 0.1);
    };
  }
  num("ptol", "ptol", 5, 60);
  num("ttol", "ttol", 40, 400);
  num("lat", "lat", -300, 300);
  const sel = (id: string, set: (v: string) => void): void => {
    $<HTMLSelectElement>(id).onchange = (e) => {
      set((e.target as HTMLSelectElement).value);
      save();
    };
  };
  sel("strict", (v) => (S.strict = v === "1"));
  sel("passes", (v) => (S.passes = Math.max(1, Math.min(3, +v || 2))));
  sel("demo", (v) => (S.demo = v === "1"));
  sel("focusm", (v) => (S.focus = v === "always" || v === "never" ? v : "auto"));
  sel("cue", (v) => (S.cue = v === "1"));
  sel("warm", (v) => (S.warmup = v === "1"));
  sel("stats", (v) => {
    S.stats = v === "1";
    statsChanged();
  });
  $<HTMLSelectElement>("preset").onchange = (e) => {
    const v = (e.target as HTMLSelectElement).value;
    if (v !== "custom") {
      S.steps = v.split(",").map(Number) as Settings["steps"];
      save();
      syncForm();
    }
  };
  $("steps").addEventListener("change", (e) => {
    const inp = e.target as HTMLInputElement;
    S.steps[+(inp.dataset.i as string)] = Math.max(1, +inp.value || 1);
    save();
    syncForm();
  });
  $("reset").onclick = () => {
    resetSettings();
    syncForm();
    syncToggles();
  };
  $("cadd").onclick = () => {
    const name = $<HTMLInputElement>("cname").value.trim() || "Собствено упражнение";
    const src = $<HTMLTextAreaElement>("ctext").value.trim();
    if (!src) return msg("Въведи знаците.", "cmsg");
    const p = parse(src);
    if (!p.notes.length) return msg("Не открих знаци. " + p.errs.join("; "), "cmsg");
    if (p.errs.length) return msg("Провери: " + p.errs.join("; "), "cmsg");
    const id = "c" + Date.now();
    CUSTOM.push({ id, n: name, s: src, info: "Собствено упражнение." });
    saveCustom();
    fillPick();
    $<HTMLSelectElement>("pick").value = id;
    select();
    msg("Добавено: " + p.notes.length + " ноти, мартириите съвпадат.", "cmsg", true);
  };
  $("cdel").onclick = () => {
    const cur = currentExercise();
    const i = CUSTOM.findIndex((c) => c.id === cur.id);
    if (i < 0) return msg("Избраното упражнение не е собствено.", "cmsg");
    CUSTOM.splice(i, 1);
    saveCustom();
    fillPick();
    select();
    msg("Изтрито.", "cmsg");
  };
}
