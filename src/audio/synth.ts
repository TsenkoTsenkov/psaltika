/** Sound out: one AudioContext, the guiding voice, the ison and the metronome. */
let ac: AudioContext | null = null;
let live: AudioScheduledSourceNode[] = [];

/**
 * The metronome and the ison each go through their own gain, so they can be switched off
 * at once, even in the middle of a take whose sound is already scheduled.
 */
export type Bus = "met" | "ison";
const muted: Record<Bus, boolean> = { met: false, ison: false };
const buses: Partial<Record<Bus, GainNode>> = {};

function bus(a: AudioContext, b: Bus): GainNode {
  let g = buses[b];
  if (!g) {
    g = a.createGain();
    g.gain.value = muted[b] ? 0 : 1;
    g.connect(a.destination);
    buses[b] = g;
  }
  return g;
}

export function setMuted(b: Bus, on: boolean): void {
  muted[b] = on;
  const g = buses[b];
  if (g && ac) {
    const t = ac.currentTime;
    g.gain.cancelScheduledValues(t);
    g.gain.setTargetAtTime(on ? 0 : 1, t, 0.015);
  }
}

/**
 * iOS plays Web Audio in the "ambient" session unless the microphone is open: silent when
 * the ring switch is off, and after the microphone was used it may stay on the earpiece.
 * The ear games and listening to examples use no microphone, so they ask for "playback".
 */
type SessionKind = "playback" | "play-and-record";
interface AudioSessionLike {
  type: string;
}
const session = (): AudioSessionLike | undefined => (navigator as unknown as { audioSession?: AudioSessionLike }).audioSession;
let micOpen = false;
let silent: HTMLAudioElement | null = null;

function setSession(kind: SessionKind): void {
  const s = session();
  if (s) {
    try {
      if (s.type !== kind) s.type = kind;
    } catch {
      /* not allowed here */
    }
    return;
  }
  // older iOS: a playing <audio> element moves the page into the playback session
  if (kind === "playback" && /iP(hone|ad|od)/.test(navigator.userAgent)) {
    if (!silent) {
      silent = new Audio(URL.createObjectURL(silentWav()));
      silent.loop = true;
      silent.setAttribute("playsinline", "");
    }
    void silent.play().catch(() => undefined);
  } else if (silent) silent.pause();
}

/** Half a second of silence, 8 kHz mono 8-bit. */
function silentWav(): Blob {
  const n = 4000;
  const b = new DataView(new ArrayBuffer(44 + n));
  const w = (o: number, t: string): void => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF");
  b.setUint32(4, 36 + n, true);
  w(8, "WAVEfmt ");
  b.setUint32(16, 16, true);
  b.setUint16(20, 1, true);
  b.setUint16(22, 1, true);
  b.setUint32(24, 8000, true);
  b.setUint32(28, 8000, true);
  b.setUint16(32, 1, true);
  b.setUint16(34, 8, true);
  w(36, "data");
  b.setUint32(40, n, true);
  for (let i = 0; i < n; i++) b.setUint8(44 + i, 128);
  return new Blob([b.buffer], { type: "audio/wav" });
}

/** The microphone opens (true) or closes (false): switch the audio session to match. */
export function micSession(open: boolean): void {
  micOpen = open;
  setSession(open ? "play-and-record" : "playback");
}

export function ctx(): AudioContext {
  if (!ac) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ac = new AC({ latencyHint: "interactive" });
  }
  if (!micOpen) setSession("playback");
  // Safari reports "interrupted" after a call or a locked screen; resume from any non-running state
  if (ac.state !== "running" && ac.state !== "closed") void ac.resume().catch(() => undefined);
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

export function tone(f: number, t0: number, dur: number, gain: number, via?: Bus): OscillatorNode {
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
  o.connect(fl).connect(g).connect(via ? bus(a, via) : a.destination);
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
  o.connect(g).connect(bus(a, "met"));
  o.start(t0);
  o.stop(t0 + 0.1);
  live.push(o);
}

/** The ison on Ни: always started, heard only while the ison is switched on (setMuted). */
export function drone(f: number, t0: number, dur: number, gain: number): OscillatorNode {
  return tone(f, t0, dur, gain, "ison");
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
