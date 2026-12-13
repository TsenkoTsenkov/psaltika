/**
 * Microphone in: the stream goes to the pitch worklet; frames come back stamped on the
 * "heard" timeline, i.e. the AudioContext time of the sound the singer was hearing when
 * they produced that pitch. That is the clock the exercise is scheduled on.
 */
import workletUrl from "./worklet.ts?worker&url";
import type { WireMsg } from "./worklet";
import { ctx, ctxGen, micSession, outputLatency } from "./synth";

export interface MicFrame {
  /** Heard-timeline context time, seconds. */
  t: number;
  /** 0 = unvoiced. */
  hz: number;
  conf: number;
  rms: number;
}

export interface MicOpts {
  /** Headphones on: take the raw microphone. Off: let the browser cancel the speakers. */
  headphones: boolean;
  fmin: number;
  fmax: number;
  /** The singer's usual range, Hz. */
  range?: [number, number];
  /** Extra latency correction, ms. */
  latencyMs?: number;
}

let moduleLoaded: Promise<void> | null = null;
/** The AudioContext the worklet module was loaded into (see ctxGen). */
let moduleGen = 0;

export class Mic {
  private stream: MediaStream | null = null;
  private node: AudioWorkletNode | null = null;
  private src: MediaStreamAudioSourceNode | null = null;
  private sink: GainNode | null = null;
  private offset = 0;
  /** Bumped by every start and stop: a start that was overtaken gives up. */
  private gen = 0;
  /** The audio session was switched for the microphone (see micSession). */
  private session = false;
  /** performance.now() of the last message from the worklet (0 = none yet). */
  private lastMsg = 0;
  private startedAt = 0;
  /** Latest look-ahead-free frame (for needles and meters). */
  latest: MicFrame | null = null;
  onLive: ((f: MicFrame) => void) | null = null;
  onSettled: ((f: MicFrame) => void) | null = null;

  get running(): boolean {
    return !!this.node;
  }

  /** A start is waiting for the permission prompt or for the worklet. */
  get starting(): boolean {
    return this.session && !this.node;
  }

  /**
   * Open the microphone. Resolves true when it runs, false when it was stopped or started
   * again before it was ready (a second click, another tab); throws when it is not available.
   */
  async start(o: MicOpts): Promise<boolean> {
    this.stop();
    const gen = ++this.gen;
    const a = ctx(true);
    if (!a.audioWorklet) throw new Error("no-worklet");
    this.session = true;
    micSession(true);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: !o.headphones, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
      });
    } catch (e) {
      if (gen === this.gen) this.stop();
      throw e;
    }
    // stopped (or started again) while the permission prompt was open
    if (gen !== this.gen) {
      stream.getTracks().forEach((t) => t.stop());
      return false;
    }
    this.stream = stream;
    if (!moduleLoaded || moduleGen !== ctxGen()) {
      moduleGen = ctxGen();
      moduleLoaded = a.audioWorklet.addModule(workletUrl);
    }
    try {
      await moduleLoaded;
    } catch (e) {
      moduleLoaded = null;
      if (gen === this.gen) this.stop();
      throw e;
    }
    if (gen !== this.gen) return false; // stopped while loading (stop() closed the stream)
    const node = new AudioWorkletNode(a, "psaltika-pitch", {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      channelCount: 1,
      channelCountMode: "explicit",
      processorOptions: { fmin: o.fmin, fmax: o.fmax, range: o.range },
    });
    const track = stream.getAudioTracks()[0];
    const inLat = (track && (track.getSettings() as { latency?: number }).latency) || 0.02;
    // a sound arriving at context time T was sung while hearing output scheduled for T - in - out
    this.offset = Math.min(0.5, inLat) + outputLatency() + (o.latencyMs || 0) / 1000;
    node.port.onmessage = (e: MessageEvent<WireMsg>) => {
      const m = e.data;
      this.lastMsg = performance.now();
      if (m.settled && this.onSettled) for (const f of m.settled) this.onSettled({ t: f[0] - this.offset, hz: f[1], conf: f[2], rms: f[3] });
      if (m.live) {
        this.latest = { t: m.live[0] - this.offset, hz: m.live[1], conf: m.live[2], rms: m.live[3] };
        if (this.onLive) this.onLive(this.latest);
      }
    };
    // the microphone was unplugged or taken by another app: say so instead of going quiet
    if (track) {
      track.onended = () => {
        if (gen === this.gen && this.onLost) this.onLost();
      };
      // muted by the system (a call, Siri, another app recording): the context is usually
      // suspended with it; ask it to go on as soon as the track comes back
      track.onunmute = () => {
        if (gen === this.gen) ctx();
      };
    }
    // a context the system suspended while we listen is resumed at once (no tap needed in
    // most browsers); if that is refused, stalled() tells the drill to say so
    this.ctxRef = a;
    a.addEventListener("statechange", this.onState);
    this.src = a.createMediaStreamSource(stream);
    this.sink = a.createGain();
    this.sink.gain.value = 0;
    this.src.connect(node);
    // a silent path to the output keeps the node pulled in every browser
    node.connect(this.sink).connect(a.destination);
    this.node = node;
    this.startedAt = performance.now();
    this.lastMsg = 0;
    return true;
  }

  private ctxRef: AudioContext | null = null;
  private readonly onState = (): void => {
    const a = this.ctxRef;
    if (a && this.node && a.state !== "running" && a.state !== "closed") void a.resume().catch(() => undefined);
  };

  /**
   * No pitch frames have arrived for a while although the microphone is on: the audio
   * thread is not running (context suspended by the system, device switched).
   */
  stalled(): boolean {
    if (!this.node) return false;
    const t = performance.now();
    return t - (this.lastMsg || this.startedAt) > 600;
  }

  /** Called when the running microphone disappears (unplugged, taken by another app). */
  onLost: (() => void) | null = null;

  setRange(lo: number, hi: number): void {
    this.node?.port.postMessage({ range: [lo, hi] });
  }

  stop(): void {
    this.gen++;
    if (this.ctxRef) {
      this.ctxRef.removeEventListener("statechange", this.onState);
      this.ctxRef = null;
    }
    if (this.node) {
      this.node.port.postMessage({ stop: true });
      this.node.port.onmessage = null;
      try {
        this.node.disconnect();
      } catch {
        /* */
      }
    }
    try {
      this.src?.disconnect();
      this.sink?.disconnect();
    } catch {
      /* */
    }
    if (this.stream) this.stream.getTracks().forEach((t) => {
      t.onended = null;
      t.onunmute = null;
      t.stop();
    });
    if (this.session) {
      this.session = false;
      micSession(false);
    }
    this.stream = null;
    this.node = null;
    this.src = null;
    this.sink = null;
    this.latest = null;
    this.onLive = null;
    this.onSettled = null;
    this.onLost = null;
  }
}

export const mic = new Mic();

export const MIC_LOST = "Микрофонът спря (изключен е или друго приложение го взе). Провери го и започни пак.";

export const MIC_MSG =
  "Микрофонът не е достъпен. Разреши го от иконата с катинар до адреса на страницата и презареди. Ако няма микрофон, качи запис с „Оцени запис“.";
