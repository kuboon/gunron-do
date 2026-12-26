/**
 * Every sound 群シューター makes, synthesised on the spot: the effects, and the beat under them.
 *
 * All of it is in one minor pentatonic, so nothing the player does can be a wrong note. Each of the
 * six operators has a pitch of its own, and a kill plays the word that made it back, an octave up
 * and quicker than any hand: a composition is heard as a phrase, and the same word is the same
 * phrase every time.
 *
 * An effect is built to be told from the others with the eyes on the solids: a turn is air and a
 * note, a shot is a falling zap and a crunch with the pieces landing after it, an enemy through is a
 * siren. What matters in each sits between 300 Hz and 4 kHz, because a phone's speaker has nothing
 * below that; the drums under them are for those who have more. An effect comes from the side of the
 * screen it is seen on, and a shot pushes the beat down for a moment to be heard over it.
 *
 * The beat is a step sequencer with a layer for each step of the chain — drum, bass, a plucked line,
 * a lead — so the music is another way of seeing the ×. It is scheduled a little ahead of the audio
 * clock from a timer, because a timer alone is not steady enough to keep time.
 *
 * The context is made on the first press rather than at import: one made before the player has
 * touched anything starts suspended. A replay starts by itself, though, on a page nobody has
 * touched; until somebody does, its sounds are dropped rather than left to pile up.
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

/** How loud everything is, and the beat within it. */
const MASTER = 0.85;
const BEAT = 0.55;

/** What a shot sounds like depends on what it was. */
export interface Shot {
  /** The operators that did it. */
  word: readonly Op[];
  /** The fewest that would have. */
  par: number;
  clean: boolean;
  /** The × its speed was worth. */
  speed: number;
  /** How many went at once. */
  together: number;
  /** The chain's step, and whether this shot is what reached it. */
  tier: number;
  stepped: boolean;
  /** Where it is seen: -1 at the left of the screen, 1 at the right. */
  pan: number;
}

/** Beats a minute, by the chain's step. */
const TEMPO = [118, 124, 130, 138] as const;

export class Sound {
  #ctx: AudioContext | null = null;
  #out: GainNode | null = null;
  #music: GainNode | null = null;
  #noise: AudioBuffer | null = null;
  #listeners = new Set<() => void>();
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
    if (this.#out) this.#out.gain.value = this.#muted ? 0 : MASTER;
    this.#tell();
  }

  /**
   * Whether the browser is keeping the sound back until the page is touched.
   *
   * A context made inside a press still reads "suspended" for a moment, which is not that.
   */
  get blocked(): boolean {
    return this.#ctx !== null && this.#ctx.state !== "running" &&
      !(globalThis.navigator?.userActivation?.isActive ?? false);
  }

  /** Is told when `muted` or `blocked` may have changed. */
  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  #tell(): void {
    for (const listener of this.#listeners) listener();
  }

  /** Wakes the context. Called from a press, where the browser allows it. */
  unlock(): void {
    const ctx = this.#context();
    // Not only "suspended": iOS calls it "interrupted" after a call or a trip to another app.
    if (ctx !== null && ctx.state !== "running") void ctx.resume();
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
    this.#music?.gain.cancelScheduledValues(ctx.currentTime);
    this.#music?.gain.setTargetAtTime(BEAT, ctx.currentTime, 0.02);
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
    if (ctx === null) return;
    this.#music?.gain.cancelScheduledValues(ctx.currentTime);
    this.#music?.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
  }

  // --- the effects -------------------------------------------------------------------------------

  /** An operator: the solid going round, and its own note. */
  op(op: Op): void {
    const at = this.#now();
    // The air goes up for a roll and comes down for a twist.
    const twist = op === "cw" || op === "ccw";
    this.#air({
      from: twist ? 2800 : 900,
      to: twist ? 900 : 2800,
      dur: 0.1,
      gain: 0.3,
      at,
    });
    this.#burst({ dur: 0.02, gain: 0.12, freq: 5200, at });
    this.#pluck(note(PITCH[op]), 0.2, at, 0.22);
  }

  /** An enemy comes in: a small pop, higher the nearer its pose. */
  spawn(steps: number, pan: number): void {
    const f = [0, 620, 500, 400][steps] ?? 400;
    this.#tone({
      type: "sine",
      from: f * 0.6,
      to: f * 1.5,
      dur: 0.07,
      gain: 0.2,
      pan,
    });
  }

  /** A shot: the zap, the hit, the pieces, and the word that did it played back. */
  kill(shot: Shot): void {
    const { word, par, clean, speed, together, tier, stepped, pan } = shot;
    const at = this.#now();
    this.#duck(at, par > 1 || together > 1 ? 0.3 : 0.18);
    this.#zap(at, clean ? 1 : 0.5, pan);
    if (!clean) {
      // The long way round: it goes, but there is nothing to cheer.
      this.#hit(at + 0.03, 0.7, 0.8, pan);
      this.#pluck(note(6), 0.14, at + 0.1, 0.2);
      this.#pluck(note(5), 0.14, at + 0.19, 0.3);
      return;
    }
    this.#hit(at + 0.03, 0.8 + par * 0.12, 1, pan);
    if (together > 1) this.#hit(at + 0.13, 1.1, 1.3, -pan);

    const phrase = word.slice(-4);
    phrase.forEach((op, i) =>
      this.#pluck(note(PITCH[op] + 5), 0.17, at + 0.04 + i * 0.045, 0.35)
    );
    const last = at + 0.04 + phrase.length * 0.045;
    this.#pluck(note(15), 0.16, last, 0.5);
    this.#pluck(note(17 + tier), 0.12, last, 0.5);
    // A longer word is a bigger chord.
    if (par >= 2) {
      const chord = par >= 3 ? [10, 12, 13, 15, 17] : [10, 12, 15];
      for (const s of chord) {
        this.#tone({
          type: "square",
          from: note(s),
          to: note(s),
          dur: par >= 3 ? 0.42 : 0.26,
          gain: 0.045,
          at: last,
        });
      }
    }
    if (par >= 3) this.#run([15, 17, 18, 20, 22], last + 0.05, 0.04, 0.09);
    if (speed >= 4.6) this.#run([20, 22], last, 0.05, 0.07);
    if (stepped) {
      this.#run([10, 12, 13, 15, 17], at + 0.1, 0.05, 0.1);
      this.#drum(at + 0.35, 0.7, 0.8);
      this.#air({ from: 600, to: 6000, dur: 0.4, gain: 0.25, at });
    }
  }

  /** An enemy close to getting through: two short beeps. */
  late(pan: number): void {
    const at = this.#now();
    for (const t of [0, 0.09]) {
      this.#tone({
        type: "square",
        from: 988,
        to: 988,
        dur: 0.06,
        gain: 0.2,
        at: at + t,
        pan,
      });
    }
  }

  /** One more enemy at once: a rush of air, and two drums going up. */
  crowd(): void {
    const at = this.#now() + 0.1;
    this.#air({ from: 400, to: 4200, dur: 0.26, gain: 0.3, at: at - 0.08 });
    this.#hit(at + 0.12, 0.5, 1.2, -0.4);
    this.#hit(at + 0.23, 0.6, 1.6, 0.4);
    this.#run([12, 17], at + 0.12, 0.11, 0.14);
  }

  /** A chain lost: something of glass, coming down. */
  break(): void {
    const at = this.#now();
    [19, 17, 18, 14, 15, 11, 9].forEach((s, i) =>
      this.#tone({
        type: "triangle",
        from: note(s) * 1.5,
        to: note(s) * 1.44,
        dur: 0.12,
        gain: 0.2,
        at: at + i * 0.032,
        pan: (i % 2 === 0 ? -1 : 1) * 0.3,
      })
    );
    this.#air({ from: 5000, to: 900, dur: 0.3, gain: 0.35, at });
  }

  /** An enemy through: the ground, and a siren coming down. */
  breach(pan: number): void {
    const at = this.#now();
    this.#duck(at, 0.6);
    this.#drum(at, 0.9, 0.55);
    this.#tone({
      type: "sawtooth",
      from: 420,
      to: 70,
      dur: 0.55,
      gain: 0.26,
      at,
      pan,
    });
    this.#air({ from: 2600, to: 250, dur: 0.55, gain: 0.9, at, pan });
    [740, 554, 740, 554].forEach((f, i) =>
      this.#tone({
        type: "square",
        from: f,
        to: f,
        dur: 0.085,
        gain: 0.16,
        at: at + 0.06 + i * 0.09,
      })
    );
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
    if (left <= 3) {
      this.#tone({
        type: "square",
        from: f * 2,
        to: f * 2,
        dur: 0.05,
        gain: 0.05,
      });
    }
  }

  /** Time: the referee's whistle. */
  over(): void {
    const at = this.#now();
    for (const [t, dur] of [[0, 0.12], [0.18, 0.5]] as const) {
      // Two notes this close beat against each other, which is the pea going round.
      for (const f of [2300, 2338]) {
        this.#tone({
          type: "square",
          from: f,
          to: f * 0.985,
          dur,
          gain: 0.07,
          at: at + t,
          hold: true,
        });
      }
      this.#air({ from: 2600, to: 2500, dur, gain: 0.12, at: at + t });
    }
    this.#drum(at + 0.18, 0.8, 0.7);
  }

  /** The result comes down on the table: the grade stamped, and a fanfare if it is a best. */
  result(best: boolean): void {
    const at = this.#now();
    this.#hit(at + 0.14, 0.9, 0.7, 0);
    const line = best ? [10, 12, 13, 15, 17, 20] : [10, 12, 15];
    line.forEach((s, i) =>
      this.#pluck(note(s), 0.22, at + 0.34 + i * 0.1, 0.7)
    );
    if (best) this.#run([20, 22, 25], at + 0.98, 0.06, 0.08);
  }

  /** A button: up for going on, down for stopping. */
  button(up: boolean): void {
    const at = this.#now();
    this.#burst({ dur: 0.03, gain: 0.2, freq: 3000, at });
    (up ? [10, 15] : [12, 8]).forEach((s, i) =>
      this.#pluck(note(s), 0.18, at + i * 0.06, 0.2)
    );
  }

  /** The gun: a tone falling through everything a small speaker has. */
  #zap(at: number, pitch: number, pan: number): void {
    this.#tone({
      type: "square",
      from: 2100 * pitch,
      to: 240 * pitch,
      dur: 0.11,
      gain: 0.15,
      at,
      pan,
    });
    this.#tone({
      type: "sawtooth",
      from: 2900 * pitch,
      to: 180 * pitch,
      dur: 0.08,
      gain: 0.1,
      at,
      pan,
    });
  }

  /** Something solid breaking: the drum, a knock above it, the crunch, and the pieces landing. */
  #hit(at: number, gain: number, pitch: number, pan: number): void {
    this.#drum(at, 0.6 * gain, pitch);
    this.#tone({
      type: "triangle",
      from: 560 * pitch,
      to: 170 * pitch,
      dur: 0.13,
      gain: 0.42 * gain,
      at,
      pan,
    });
    this.#air({
      from: 2400 * pitch,
      to: 420 * pitch,
      dur: 0.2,
      gain: 0.75 * gain,
      at,
      pan,
    });
    for (let i = 0; i < 5; i++) {
      const f = (1900 + Math.random() * 2600) * pitch;
      this.#tone({
        type: "triangle",
        from: f,
        to: f * 0.8,
        dur: 0.03,
        gain: 0.07 * gain,
        at: at + 0.09 + i * 0.045 + Math.random() * 0.03,
        pan: pan + (Math.random() - 0.5) * 0.8,
      });
    }
  }

  /** Notes one after another, quick and thin. */
  #run(line: readonly number[], at: number, gap: number, gain: number): void {
    line.forEach((s, i) =>
      this.#tone({
        type: "square",
        from: note(s),
        to: note(s),
        dur: 0.14,
        gain,
        at: at + i * gap,
      })
    );
  }

  /** Holds the beat down for a moment. */
  #duck(at: number, time: number): void {
    const gain = this.#music?.gain;
    if (gain === undefined || this.#timer === null) return;
    gain.cancelScheduledValues(at);
    gain.setTargetAtTime(BEAT * 0.3, at, 0.008);
    gain.setTargetAtTime(BEAT, at + time, 0.09);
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
    out.gain.value = this.#muted ? 0 : MASTER;
    out.connect(comp);
    comp.connect(ctx.destination);
    const music = ctx.createGain();
    music.gain.value = 0;
    music.connect(out);
    ctx.addEventListener("statechange", () => this.#tell());
    // Whatever stopped it — a page not yet touched, a call, another app — the next touch starts it.
    for (const type of ["pointerdown", "pointerup", "keydown"]) {
      globalThis.document?.addEventListener(type, () => this.unlock(), {
        capture: true,
        passive: true,
      });
    }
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
    pan?: number;
    /** Stays at its level to the end, rather than dying from the start. */
    hold?: boolean;
  }): void {
    const ctx = this.#ready();
    if (ctx === null) return;
    const at = o.at ?? ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = o.type;
    osc.frequency.setValueAtTime(o.from, at);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.to), at + o.dur);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(o.gain, at + 0.005);
    if (o.hold) g.gain.setValueAtTime(o.gain, at + o.dur * 0.85);
    g.gain.exponentialRampToValueAtTime(0.0001, at + o.dur);
    osc.connect(g);
    g.connect(this.#place(ctx, o.out, o.pan));
    osc.start(at);
    osc.stop(at + o.dur + 0.02);
  }

  /** Noise under one frequency, or over it. */
  #burst(
    o: {
      dur: number;
      gain: number;
      freq: number;
      at?: number;
      out?: AudioNode | null;
    },
  ): void {
    // A hat is what is left of noise with the bottom taken off; the rest want the top gone.
    this.#hiss(o.freq > 8000 ? "highpass" : "lowpass", {
      ...o,
      from: o.freq,
      to: o.freq,
    });
  }

  /** Noise in a band that moves: something going past. */
  #air(
    o: {
      from: number;
      to: number;
      dur: number;
      gain: number;
      at: number;
      pan?: number;
    },
  ): void {
    this.#hiss("bandpass", o);
  }

  #hiss(
    type: BiquadFilterType,
    o: {
      from: number;
      to: number;
      dur: number;
      gain: number;
      at?: number;
      out?: AudioNode | null;
      pan?: number;
    },
  ): void {
    const ctx = this.#ready();
    if (ctx === null) return;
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
    filter.type = type;
    filter.frequency.setValueAtTime(o.from, at);
    filter.frequency.exponentialRampToValueAtTime(o.to, at + o.dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(o.gain, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + o.dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.#place(ctx, o.out, o.pan));
    src.start(at, Math.random() * 0.3);
    src.stop(at + o.dur + 0.02);
  }

  /** The context, if a sound made now would be heard. */
  #ready(): AudioContext | null {
    const ctx = this.#context();
    return ctx === null || this.#muted || this.blocked ? null : ctx;
  }

  /** What a voice plugs into: a bus, or a place between left and right on the way to the effects'. */
  #place(
    ctx: AudioContext,
    out: AudioNode | null | undefined,
    pan = 0,
  ): AudioNode {
    if (out != null) return out;
    if (pan === 0 || ctx.createStereoPanner === undefined) return this.#out!;
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.min(1, Math.max(-1, pan));
    panner.connect(this.#out!);
    return panner;
  }
}

export const sound = new Sound();
