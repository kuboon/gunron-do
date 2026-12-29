/**
 * The few sounds of the walk, synthesised: air through a window, feet on the floor, and a bell for
 * whatever was found.
 *
 * What matters in each lies between 300 Hz and 4 kHz, which is what a phone's speaker has. The
 * context is made on the first press, because one made earlier starts suspended.
 */

import type { News } from "./walk.ts";

const MUTE_KEY = "tesserac-do:muted";
const MASTER = 0.5;

class Sound {
  #ctx: AudioContext | null = null;
  #out: GainNode | null = null;
  #muted = false;

  constructor() {
    try {
      this.#muted = globalThis.localStorage?.getItem(MUTE_KEY) === "1";
    } catch { /* storage may be unavailable */ }
  }

  get muted(): boolean {
    return this.#muted;
  }

  toggle(): void {
    this.#muted = !this.#muted;
    try {
      globalThis.localStorage?.setItem(MUTE_KEY, this.#muted ? "1" : "0");
    } catch { /* storage may be unavailable */ }
    if (this.#out !== null) this.#out.gain.value = this.#muted ? 0 : MASTER;
  }

  /** Wakes the context. Called from a press, where the browser allows it. */
  unlock(): void {
    if (this.#ctx === null) {
      if (typeof AudioContext === "undefined") return;
      this.#ctx = new AudioContext();
      this.#out = this.#ctx.createGain();
      this.#out.gain.value = this.#muted ? 0 : MASTER;
      this.#out.connect(this.#ctx.destination);
    }
    // Not only "suspended": iOS calls it "interrupted" after a call.
    if (this.#ctx.state !== "running") void this.#ctx.resume();
  }

  play(news: News): void {
    switch (news.kind) {
      case "through":
        this.#air(news.vertical ? 500 : 900, news.vertical ? 2400 : 1500, 0.4);
        break;
      case "landed":
        this.#note(330, 0, 0.09, 0.3, "triangle", 200);
        break;
      case "key":
        [880, 1174.7, 1760].forEach((f, i) =>
          this.#note(f, i * 0.07, 0.5, 0.3)
        );
        break;
      case "plate":
        this.#note(420, 0, 0.12, 0.5, "square", 300);
        this.#air(3000, 700, 0.35);
        break;
      case "shut":
        this.#note(360, 0, 0.1, 0.35, "square", 320);
        this.#note(330, 0.09, 0.12, 0.3, "square", 300);
        break;
      case "sideways":
      case "locked":
        this.#note(520, 0, 0.16, 0.3, "triangle");
        this.#note(440, 0.13, 0.24, 0.3, "triangle");
        break;
      case "caught":
        [740, 622, 523, 392].forEach((f, i) =>
          this.#note(f, i * 0.09, 0.2, 0.35, "sawtooth")
        );
        break;
      case "undone":
        this.#air(1800, 600, 0.25);
        break;
      case "done":
        [523.3, 659.3, 784, 1046.5, 1318.5].forEach((f, i) =>
          this.#note(f, i * 0.1, 0.9, 0.3)
        );
        break;
    }
  }

  #note(
    pitch: number,
    wait: number,
    length: number,
    loud: number,
    type: OscillatorType = "sine",
    to = pitch,
  ): void {
    const ctx = this.#ctx;
    if (ctx === null || this.#out === null || ctx.state !== "running") return;
    const at = ctx.currentTime + wait;
    const tone = ctx.createOscillator();
    tone.type = type;
    tone.frequency.setValueAtTime(pitch, at);
    tone.frequency.exponentialRampToValueAtTime(to, at + length);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(loud, at + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, at + length);
    tone.connect(gain).connect(this.#out);
    tone.start(at);
    tone.stop(at + length + 0.02);
  }

  /** Noise through a band that slides from one pitch to another. */
  #air(from: number, to: number, length: number): void {
    const ctx = this.#ctx;
    if (ctx === null || this.#out === null || ctx.state !== "running") return;
    const at = ctx.currentTime;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.Q.value = 1.4;
    band.frequency.setValueAtTime(from, at);
    band.frequency.exponentialRampToValueAtTime(to, at + length);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.45, at + length * 0.3);
    gain.gain.linearRampToValueAtTime(0, at + length);
    source.connect(band).connect(gain).connect(this.#out);
    source.start(at);
  }
}

export const sound = new Sound();
