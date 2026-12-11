/** Sound out: one AudioContext, the guiding voice, the ison and the metronome. */
let ac: AudioContext | null = null;
let live: AudioScheduledSourceNode[] = [];

export function ctx(): AudioContext {
  if (!ac) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ac = new AC({ latencyHint: "interactive" });
  }
  if (ac.state === "suspended") void ac.resume();
  return ac;
}

/** Output delay: scheduled sound is heard this much later. */
export function outputLatency(): number {
  const a = ctx();
  return a.outputLatency || a.baseLatency || 0;
}

/** Context time of the sound the listener is hearing right now. */
export function heard(ts?: number): number {
  const a = ctx();
  try {
    const o = a.getOutputTimestamp();
    if (o && o.contextTime && o.contextTime > 0 && o.performanceTime != null) return o.contextTime + ((ts || performance.now()) - o.performanceTime) / 1000;
  } catch {
    /* not supported */
  }
  return a.currentTime - outputLatency();
}

export function tone(f: number, t0: number, dur: number, gain: number): OscillatorNode {
  const a = ctx();
  const o = a.createOscillator();
  const fl = a.createBiquadFilter();
  const g = a.createGain();
  o.type = "sawtooth";
  o.frequency.value = f;
  fl.type = "lowpass";
  fl.frequency.value = 1100;
  fl.Q.value = 1;
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.03);
  g.gain.setValueAtTime(gain, t0 + Math.max(0.04, dur - 0.05));
  g.gain.linearRampToValueAtTime(0, t0 + dur);
  o.connect(fl).connect(g).connect(a.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
  live.push(o);
  return o;
}

/** kind 2 = downbeat, 1 = beat, 0 = soft. */
export function click(t0: number, kind: number): void {
  const a = ctx();
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = "triangle";
  o.frequency.setValueAtTime(kind === 2 ? 1568 : kind === 1 ? 1175 : 880, t0);
  o.frequency.exponentialRampToValueAtTime(kind === 2 ? 784 : 600, t0 + 0.05);
  g.gain.setValueAtTime(kind === 2 ? 0.5 : kind === 1 ? 0.22 : 0.16, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + (kind === 2 ? 0.09 : 0.05));
  o.connect(g).connect(a.destination);
  o.start(t0);
  o.stop(t0 + 0.1);
  live.push(o);
}

/** Stop everything that is sounding or scheduled. */
export function hush(): void {
  for (const o of live) {
    try {
      o.stop();
    } catch {
      /* already stopped */
    }
  }
  live = [];
}
