/**
 * Every sound 群シューター makes, synthesised on the spot: the effects, and the beat under them.
 *
 * All of it is in one minor pentatonic, so nothing the player does can be a wrong note. Each of the
 * six operators has a pitch of its own, and a kill plays the word that made it back, an octave up
 * and quicker than any hand: a composition is heard as a phrase, and the same word is the same
 * phrase every time.
 *
 * The beat is a step sequencer with a layer for each step of the chain — drum, bass, a plucked line,
 * a lead — so the music is another way of seeing the ×. It is scheduled a little ahead of the audio
 * clock from a timer, because a timer alone is not steady enough to keep time.
 *
 * The context is made on the first press rather than at import: one made before the player has
 * touched anything starts suspended.
 */

import type { Op } from "./groups.ts";

const MUTE_KEY = "gun-shooter:muted";

/** D minor pentatonic, as semitones above D. */
const SCALE = [0, 3, 5, 7, 10] as const;
const D3 = 146.83;

/** A note of the scale, counted from D3; negative goes below. */
function note(step: number): number {
  const octave = Math.floor(step / SCALE.length);
  const semitone = SCALE[step - octave * SCALE.length] + octave * 12;
  return D3 * 2 ** (semitone / 12);
}

/** Where each operator sits on the scale. */
const PITCH: Readonly<Record<Op, number>> = {
  down: 5,
  left: 6,
  ccw: 7,
  cw: 8,
  right: 9,
  up: 10,
};

/** One bar of sixteenths for each voice; the bass and the pluck change over four bars. */
const KICK = "x.....x.x.......";
const CLACK = "....x.......x..x";
const HAT = "..x...x...x...x.";
const BASS = [
  "0..0..0...0.2...",
  "0..0..0...0.3.2.",
  "-1..-1..-1...1...",
  "-2..-2..-2.-1...",
];
const PLUCK = [
  "5.7.8.7.5.7.9.8.",
  "5.7.8.7.10.9.8.7",
  "6.8.9.8.6.8.10.9",
  "8.7.5.7.8.9.10.12",
];

/** A line of the patterns above as one step each: a number, or `null` for a rest. */
function steps(line: string): (number | null)[] {
  return (line.match(/-?\d+|\./g) ?? []).map((s) =>
    s === "." ? null : Number(s)
  ).slice(0, 16);
}
const BASS_STEPS = BASS.map(steps);
const PLUCK_STEPS = PLUCK.map(steps);

/** Beats a minute, by the chain's step. */
const TEMPO = [118, 124, 130, 138] as const;

class Sound {
  #ctx: AudioContext | null = null;
  #out: GainNode | null = null;
  #music: GainNode | null = null;
  #noise: AudioBuffer | null = null;
  #muted = false;
  #timer: ReturnType<typeof setInterval> | null = null;
  #nextAt = 0;
  #step = 0;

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
    if (this.#out) this.#out.gain.value = this.#muted ? 0 : 0.8;
  }

  /** Wakes the context. Called from a press, where the browser allows it. */
  unlock(): void {
    const ctx = this.#context();
    if (ctx?.state === "suspended") void ctx.resume();
  }

  /**
   * Starts the beat.
   *
   * @param tier Asked at every sixteenth: which step the chain is on
   */
  play(tier: () => number): void {
    const ctx = this.#context();
    if (ctx === null || this.#timer !== null) return;
    this.#nextAt = ctx.currentTime + 0.06;
    this.#step = 0;
    this.#music?.gain.setTargetAtTime(1, ctx.currentTime, 0.02);
    this.#timer = setInterval(() => {
      // After a stall — a tab in the background — carry on from now rather than catch up.
      if (this.#nextAt < ctx.currentTime - 0.2) this.#nextAt = ctx.currentTime;
      while (this.#nextAt < ctx.currentTime + 0.12) {
        const t = tier();
        this.#sixteenth(this.#step, this.#nextAt, t);
        this.#nextAt += 60 / TEMPO[t] / 4;
        this.#step += 1;
      }
    }, 25);
  }

  /** Stops the beat. */
  stop(): void {
    if (this.#timer !== null) clearInterval(this.#timer);
    this.#timer = null;
    const ctx = this.#ctx;
    if (ctx) this.#music?.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
  }

  /** An operator pressed: its own pitch, plucked, and the click of the key. */
  op(op: Op): void {
    this.#pluck(note(PITCH[op]), 0.2, this.#now(), 0.22);
    this.#burst({ dur: 0.025, gain: 0.14, freq: 5200 });
  }

  /** A kill: a drum, and the word that did it played back. */
  kill(word: readonly Op[], tier: number, stepped: boolean): void {
    const at = this.#now();
    this.#drum(at, 0.62, tier > 1 ? 1.15 : 1);
    this.#burst({ dur: 0.16, gain: 0.3, freq: 3200 });
    const phrase = word.slice(-4);
    phrase.forEach((op, i) =>
      this.#pluck(note(PITCH[op] + 5), 0.17, at + i * 0.045, 0.35)
    );
    const last = at + phrase.length * 0.045;
    this.#pluck(note(15), 0.16, last, 0.5);
    this.#pluck(note(17 + tier), 0.12, last, 0.5);
    if (stepped) {
      [10, 12, 13, 15, 17].forEach((s, i) =>
        this.#tone({
          type: "square",
          from: note(s),
          to: note(s),
          dur: 0.16,
          gain: 0.07,
          at: at + 0.06 + i * 0.05,
        })
      );
      this.#drum(at + 0.3, 0.7, 0.8);
    }
  }

  /** One more enemy at once: two drums, going up. */
  crowd(): void {
    const at = this.#now() + 0.12;
    this.#drum(at, 0.5, 1.3);
    this.#drum(at + 0.11, 0.6, 1.7);
    [12, 17].forEach((s, i) => this.#pluck(note(s), 0.18, at + i * 0.11, 0.4));
  }

  /** A chain lost. */
  break(): void {
    this.#tone({ type: "sawtooth", from: 220, to: 70, dur: 0.3, gain: 0.14 });
  }

  /** An enemy through. */
  breach(): void {
    this.#drum(this.#now(), 0.9, 0.55);
    this.#tone({ type: "sawtooth", from: 130, to: 45, dur: 0.6, gain: 0.3 });
    this.#burst({ dur: 0.5, gain: 0.35, freq: 700 });
  }

  /** One of the last seconds: a wood block, tighter on the last three. */
  tick(left: number): void {
    const f = left <= 3 ? 1320 : 880;
    this.#tone({
      type: "triangle",
      from: f,
      to: f * 0.9,
      dur: 0.07,
      gain: 0.3,
    });
  }

  /** Time. */
  over(best: boolean): void {
    const at = this.#now();
    this.#drum(at, 0.95, 0.7);
    this.#drum(at + 0.22, 0.95, 0.6);
    const line = best ? [10, 12, 13, 15, 17, 20] : [10, 8, 7, 5];
    line.forEach((s, i) =>
      this.#pluck(note(s), 0.22, at + 0.5 + i * 0.11, 0.7)
    );
  }

  // --- the beat ----------------------------------------------------------------------------------

  #sixteenth(step: number, at: number, tier: number): void {
    const i = step % 16;
    const bar = Math.floor(step / 16) % 4;
    const out = this.#music;
    if (KICK[i] === "x") this.#drum(at, 0.4, 1, out);
    if (HAT[i] === "x") {
      this.#burst({ dur: 0.03, gain: 0.06, freq: 9000, at, out });
    }
    if (tier >= 1) {
      const b = BASS_STEPS[bar][i];
      if (b != null) {
        this.#tone({
          type: "sawtooth",
          from: note(b - 5),
          to: note(b - 5),
          dur: 0.14,
          gain: 0.11,
          at,
          out,
        });
      }
      if (CLACK[i] === "x") {
        this.#burst({ dur: 0.07, gain: 0.13, freq: 2600, at, out });
      }
    }
    if (tier >= 2) {
      const p = PLUCK_STEPS[bar][i];
      if (p != null) this.#pluck(note(p), 0.07, at, 0.25, out);
    }
    if (tier >= 3 && i % 2 === 0) {
      const p = PLUCK_STEPS[bar][i];
      if (p != null) {
        this.#tone({
          type: "square",
          from: note(p + 5),
          to: note(p + 5),
          dur: 0.1,
          gain: 0.035,
          at,
          out,
        });
      }
    }
  }

  // --- the instruments ---------------------------------------------------------------------------

  #now(): number {
    return this.#context()?.currentTime ?? 0;
  }

  #context(): AudioContext | null {
    if (this.#ctx !== null) return this.#ctx;
    if (typeof AudioContext === "undefined") return null;
    const ctx = new AudioContext();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 6;
    const out = ctx.createGain();
    out.gain.value = this.#muted ? 0 : 0.8;
    out.connect(comp);
    comp.connect(ctx.destination);
    const music = ctx.createGain();
    music.connect(out);
    this.#ctx = ctx;
    this.#out = out;
    this.#music = music;
    return ctx;
  }

  /** A plucked string: a bright attack that goes dull as it dies. */
  #pluck(
    f: number,
    gain: number,
    at: number,
    dur: number,
    out?: AudioNode | null,
  ): void {
    this.#tone({ type: "triangle", from: f, to: f, dur, gain, at, out });
    this.#tone({
      type: "sawtooth",
      from: f * 2,
      to: f * 2,
      dur: dur * 0.25,
      gain: gain * 0.35,
      at,
      out,
    });
  }

  /** A big drum: a sine falling, and a little skin. */
  #drum(
    at: number,
    gain: number,
    pitch: number,
    out?: AudioNode | null,
  ): void {
    this.#tone({
      type: "sine",
      from: 170 * pitch,
      to: 48 * pitch,
      dur: 0.26,
      gain,
      at,
      out,
    });
    this.#burst({ dur: 0.03, gain: gain * 0.25, freq: 1600, at, out });
  }

  #tone(o: {
    type: OscillatorType;
    from: number;
    to: number;
    dur: number;
    gain: number;
    at?: number;
    out?: AudioNode | null;
  }): void {
    const ctx = this.#context();
    if (ctx === null || this.#out === null || this.#muted) return;
    const at = o.at ?? ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = o.type;
    osc.frequency.setValueAtTime(o.from, at);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.to), at + o.dur);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(o.gain, at + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, at + o.dur);
    osc.connect(g);
    g.connect(o.out ?? this.#out);
    osc.start(at);
    osc.stop(at + o.dur + 0.02);
  }

  #burst(
    o: {
      dur: number;
      gain: number;
      freq: number;
      at?: number;
      out?: AudioNode | null;
    },
  ): void {
    const ctx = this.#context();
    if (ctx === null || this.#out === null || this.#muted) return;
    if (this.#noise === null) {
      const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      this.#noise = buf;
    }
    const at = o.at ?? ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.#noise;
    const filter = ctx.createBiquadFilter();
    // A hat is what is left of noise with the bottom taken off; the rest want the top gone.
    filter.type = o.freq > 8000 ? "highpass" : "lowpass";
    filter.frequency.value = o.freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(o.gain, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + o.dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(o.out ?? this.#out);
    src.start(at, Math.random() * 0.5);
    src.stop(at + o.dur + 0.02);
  }
}

export const sound = new Sound();
