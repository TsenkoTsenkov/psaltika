/**
 * AudioWorklet processor: runs the pitch engine on the audio thread, sample-accurately,
 * and posts frames stamped with the AudioContext time of the sound they describe.
 */
import { PitchEngine, type PitchConfig } from "../core/pitch/engine";

declare const sampleRate: number;
declare const currentFrame: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
  constructor(options?: unknown);
}
declare function registerProcessor(name: string, ctor: unknown): void;

/** [contextTime, hz, confidence, rms] */
export type WireFrame = [number, number, number, number];
export interface WireMsg {
  live?: WireFrame;
  settled?: WireFrame[];
}

class PitchProcessor extends AudioWorkletProcessor {
  private readonly eng: PitchEngine;
  private t0 = -1;
  private live: WireFrame | undefined;
  private settled: WireFrame[] = [];
  private alive = true;

  constructor(options: { processorOptions?: PitchConfig & { range?: [number, number] } }) {
    super(options);
    const o = options.processorOptions || {};
    this.eng = new PitchEngine(sampleRate, o);
    if (o.range) this.eng.setRange(o.range[0], o.range[1]);
    this.eng.onLive = (f) => {
      this.live = [this.t0 + f.t, f.hz, f.conf, f.rms];
    };
    this.eng.onSettled = (f) => {
      this.settled.push([this.t0 + f.t, f.hz, f.conf, f.rms]);
    };
    this.port.onmessage = (e: MessageEvent) => {
      const d = e.data as { range?: [number, number]; stop?: boolean };
      if (d.range) this.eng.setRange(d.range[0], d.range[1]);
      if (d.stop) this.alive = false;
    };
  }

  process(inputs: Float32Array[][]): boolean {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return this.alive;
    if (this.t0 < 0) this.t0 = currentFrame / sampleRate;
    this.eng.push(ch);
    if (this.live || this.settled.length) {
      const msg: WireMsg = { live: this.live, settled: this.settled.length ? this.settled : undefined };
      this.port.postMessage(msg);
      this.live = undefined;
      this.settled = [];
    }
    return this.alive;
  }
}

registerProcessor("psaltika-pitch", PitchProcessor);
