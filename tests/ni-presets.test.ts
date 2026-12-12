import { describe, expect, it } from "vitest";
import { midiToHz, NI_PRESETS, niPresetOf } from "../src/core/scale";

describe("Ни presets", () => {
  it("finds the default Ни (C♯3, 138.59 Hz)", () => {
    expect(niPresetOf(138.59)).toBe(49);
  });
  it("finds every preset from its own frequency, rounded as stored", () => {
    for (const p of NI_PRESETS) expect(niPresetOf(Math.round(midiToHz(p.midi) * 100) / 100)).toBe(p.midi);
  });
  it("leaves a measured Ни between semitones as custom", () => {
    expect(niPresetOf(142)).toBeNull();
  });
});
