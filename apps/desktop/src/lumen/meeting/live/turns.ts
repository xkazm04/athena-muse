// Whose turn it is. What her ears hear and what the scribe writes comes in here; out go the beginning, the words,
// the pauses and the end of what somebody says, and that somebody speaks over her.
//
// She waits until a thought is whole (patience.ts). While she speaks herself, four things can come from the
// microphone: an answer, somebody who wants her to stop, a nod, or her own voice coming back from the room. She
// gets quieter at once, and decides which of them it is as soon as there is enough to tell.
//
// Time, her voice and her ears are given from outside, so every rule can be tried without a window. No rule here
// signs anything: an open microphone may answer and never sign (ADR 0114).

import type { Expected, HeardTurn, LiveEvents, Sound } from "../types";
import type { FromEars, FromScribe, ToEars } from "./messages";
import { patience } from "./patience";
import { asksToStop, differentWords, endsInNod, joined, nods, objects, plain, wordsIn } from "./phrases";
import { HERS, type HerWords, lastWords, likeness, repeats, withoutHers, wordsAround } from "./repeats";

export interface TurnTools {
  /** ms, by the clock. */
  clock(): number;
  her: HerWords & Pick<Sound, "busy" | "dip">;
  /** All the words of what is made for her just now, also those nobody has heard yet; null for a recorded line. */
  saying(): readonly string[] | null;
  /** She stops now, also what is still being made. */
  stop(): void;
  ears(message: ToEars): void;
  tell<K extends keyof LiveEvents>(what: K, ...how: Parameters<LiveEvents[K]>): void;
  /** Somebody began or is done, so her state may be another one. */
  changed(): void;
}

/** Something somebody says. */
interface Turn {
  id: number;
  /** A long thought is written down in parts; this one is being written. */
  part: number;
  /** When they began: by the clock, and by the sound. */
  began: number;
  beganAt: number;
  /** What is written for good, and how whole it sounded; then the rest, which may still change. */
  fixed: string;
  fixedWhole: number | null;
  rest: string;
  /** All of it is written down, how whole it sounded, and how sure the words are. */
  done: boolean;
  whole: number | null;
  sure: number;
  near: HeardTurn["near"];
  /** ms of quiet, and the place where speech was heard last (in samples). */
  quiet: number;
  last: number;
  /** They began while she was speaking. */
  over: boolean;
  /** It may be her echo, so nobody is told yet; and whose voice it is, when that is known. */
  waits: boolean;
  hers: boolean | null;
  told: boolean;
  paused: boolean;
  /** The scribe failed at it. */
  lame: boolean;
  /** What she was saying when they began to speak into her echo, and when she stopped for them. */
  echoed: string[] | null;
  stoppedAt: string[] | null;
}

/** Samples in a millisecond. */
const MS = 16;

export class Turns {
  expected: Expected = { names: [], short: [] };
  /** Her ears can compare the microphone with what she plays. */
  reference = false;

  private me: Turn | null = null;
  /** Her voice comes back into the microphone here; null while nobody knows. */
  private echo: boolean | null = null;
  /** Where the sound is now, in ms. */
  private at = 0;
  /** When she last spoke herself. */
  private spoke = -Infinity;

  constructor(private readonly tools: TurnTools) {}

  /** Somebody speaks, and it is not known to be herself. */
  get taking(): boolean {
    return !!this.me && !this.me.hers;
  }
  /** Somebody speaks, and she listens. */
  get hearing(): boolean {
    const me = this.me;
    return !!me && !me.over && !me.waits && !me.hers;
  }

  // ---------- what comes in

  hear(m: FromEars) {
    if (m.t === "sound") return this.sound(m);
    if (m.t === "start") return this.begin(m.id);
    if (m.t === "room") return void (this.echo = m.echo);
    const me = this.me;
    if (!me || !("id" in m) || m.id !== me.id) return;
    if (m.t === "own") return this.own(me, m.hers, m.from);
    if (m.t === "again") {
      me.whole = null;
      me.done = me.paused = false;
      return;
    }
    if (m.t === "same") me.done = true;
    else if (!this.isLate(me, m.upto)) me.whole = m.whole;
    this.look();
  }

  read(m: Extract<FromScribe, { t: "words" }>) {
    const me = this.me;
    if (!me || m.id !== me.id || m.part < me.part) return;
    if (!m.done && (!m.text || me.quiet > 300)) return;
    me.rest = m.text;
    me.done = m.done && me.quiet > 0 && !this.isLate(me, m.upto);
    me.sure = m.sure;
    me.near = m.near && [{ n: m.near.name, d: m.near.far }];
    me.lame = false;
    if (!me.over && !me.waits) this.tools.tell("words", this.text(me), me.done, m.sure);
    if (this.me !== me) return;
    if (m.done && m.seconds > 3.6) {
      // long enough to be left alone: from here on only the rest is written again
      me.fixed = this.text(me);
      me.fixedWhole = me.whole;
      me.rest = "";
      me.part++;
      this.tools.ears({ t: "cut", id: me.id, part: me.part, upto: m.upto });
    }
    this.look();
  }

  /** The scribe could not write this one down. */
  failed(id: number) {
    if (this.me?.id === id) this.me.lame = true;
  }

  /** It was nothing, or does not count any more. `missed`: somebody did speak, and she did not understand it. */
  forget(missed = false) {
    const me = this.me;
    if (!me) return;
    this.tools.ears({ t: "close", id: me.id });
    if (me.over) this.tools.her.dip(false);
    this.me = null;
    this.tools.changed();
    if (me.told) this.tools.tell("lost", missed);
  }

  // ---------- who speaks

  private sound(m: Extract<FromEars, { t: "sound" }>) {
    this.at = m.at / MS;
    if (this.tools.her.busy) this.spoke = this.tools.clock();
    const me = this.me;
    if (!me) return this.tools.changed();
    me.quiet = m.quiet ?? me.quiet;
    me.last = m.last;
    this.look();
  }

  private begin(id: number) {
    const now = this.tools.clock();
    const over = this.tools.her.busy;
    // she is speaking, or has just been: it may be her echo
    const waits = this.reference && (over || now - this.spoke < 700);
    this.me = {
      ...{ id, part: 0, began: now, beganAt: this.at, fixed: "", fixedWhole: null, rest: "", done: false, whole: null, sure: 0, near: null },
      ...{ quiet: 0, last: 0, over, waits, hers: null, told: false, paused: false, lame: false, echoed: null, stoppedAt: null },
    };
    if (!waits) this.began(this.me);
  }

  private began(me: Turn) {
    if (me.over) this.tools.her.dip(true);
    else this.announce(me);
  }

  private announce(me: Turn) {
    this.tools.changed();
    if (me.told) return;
    me.told = true;
    this.tools.tell("start");
  }

  /** Her ears have found out whose voice it is. `from`: the place where somebody began, when that is known. */
  private own(me: Turn, hers: boolean, from: number | null) {
    const { her, clock, tell } = this.tools;
    const was = me.hers;
    me.hers = hers;
    if (hers) {
      if (was === false && me.over && me.rest) {
        // they said something short, and now only she goes on
        const text = this.text(me);
        this.forget();
        if (nods(text)) tell("nod", text);
        return;
      }
      me.waits = false;
      if (me.over) her.dip(false);
      return;
    }
    if (was) {
      // somebody speaks into her echo: what is written so far is not theirs
      const around = wordsAround(her, 7).map(plain);
      me.echoed = around.length ? around : null;
      me.fixed = me.rest = "";
      me.done = false;
      me.began = clock() - 250;
      me.beganAt = this.at - 250;
    }
    if (from !== null) {
      me.beganAt = from / MS;
      me.began = clock() - Math.max(0, this.at - me.beganAt);
    }
    if (!me.waits && !was) return;
    me.waits = false;
    this.began(me);
  }

  // ---------- what it is

  private look(): void {
    const me = this.me;
    if (!me) return;
    if (me.hers) {
      if (me.quiet > 300) this.forget();
      return;
    }
    if (me.waits) {
      // her ears need about a quarter of a second to tell; after that it counts as somebody's
      if (this.tools.clock() - me.began < 230) return;
      me.waits = false;
      this.began(me);
    }
    if (me.over) this.overHer(me);
    else this.theirs(me);
  }

  /** It is their turn: she waits until the thought is whole. */
  private theirs(me: Turn) {
    const text = this.text(me);
    if (me.quiet > 230 && !me.paused && wordsIn(text).length > 3) {
      me.paused = true;
      this.tools.tell("pause", text); // a breath between two thoughts
      if (this.me !== me) return;
    }
    if (!me.done) {
      // it is still being written down, so she waits; on a slow computer that takes a second
      if ((me.lame && me.quiet > 600) || me.quiet > 9000) this.end(me);
      return;
    }
    if (!text || (me.sure < 0.3 && plain(text).length < 4)) {
      if (me.quiet > 600) this.forget(true);
      return;
    }
    const { person, counts } = this.expected;
    if (me.quiet >= patience({ text, whole: me.whole, sure: me.sure, since: this.tools.clock() - me.began, person, counts })) this.end(me);
  }

  /** She is speaking: is it an answer, a real interruption, a nod, or her own voice? */
  private overHer(me: Turn): void {
    const { her, tell, ears } = this.tools;
    const text = this.text(me);
    if (!her.busy) {
      // she has come to her end meanwhile: from now on it is a turn like any other
      me.over = false;
      her.dip(false);
      this.announce(me);
      if (text) tell("words", text, me.done, me.sure);
      return this.look();
    }
    // Counted in sound and not by the clock: just when a word is over her ears are busy judging it, and the clock
    // runs on. That was why every second "okay" stopped her once.
    const voiced = this.at - me.beganAt - me.quiet;
    const ended = me.done && me.quiet > 220;
    if (text && this.isHers(me, text)) {
      if (!ended) return;
      ears({ t: "relearn" });
      return this.forget();
    }
    if (text && me.done && this.expected.counts?.(text)) return this.interrupt(me);
    if (text && (nods(text) || (this.echo && voiced < 760 && endsInNod(text)))) {
      if (!ended) return;
      this.forget();
      return tell("nod", text);
    }
    if (this.insists(me, text, voiced)) return this.interrupt(me);
    if (me.quiet > 420 && (me.done || me.lame || me.quiet > 5000)) this.forget();
  }

  /**
   * Somebody wants her to stop. How sure the words are tells most: written down from an "okay" into her echo,
   * wrong ones had 0.14 to 0.49, those of somebody really interrupting 0.55 to 0.98. And with an echo in the
   * room, a sentence that is not over yet has to last longer than an "okay".
   */
  private insists(me: Turn, text: string, voiced: number): boolean {
    const echo = !!this.echo;
    const n = wordsIn(text).length;
    const different = differentWords(text);
    const sure = me.sure > (echo ? 0.52 : 0.35) && !(echo && n >= 2 * different); // not "right and right and"
    if (different >= 2 && sure && (me.done || !echo || voiced > 760)) return true;
    if (asksToStop(text) && me.sure > 0.4) return true;
    if (objects(text) && me.sure > 0.7) return true;
    const some = n > 0 && different === n && (sure || !echo);
    if (some && voiced > (me.echoed ? 950 : echo ? 760 : 620)) return true;
    return voiced > 1300; // whoever speaks that long means it, whatever was understood
  }

  /** These are her own words, coming back. */
  private isHers(me: Turn, text: string): boolean {
    // where nothing comes back an answer is an answer, whatever words it uses
    const free = this.echo === false && !!this.expected.counts?.(text);
    if (!free && repeats(text, lastWords(this.tools.her, this.at - me.beganAt))) return true;
    return this.soundsLike(text, wordsAround(this.tools.her));
  }

  /** Letter by letter, and only where her voice comes back. Never for what answers her question: "That's right"
   *  is not the echo of "Did I get that right?" */
  private soundsLike(text: string, words: readonly string[]): boolean {
    return !!this.echo && !this.expected.counts?.(text) && likeness(text, words) > HERS;
  }

  // ---------- how it ends

  private end(me: Turn) {
    const { clock, ears, changed, tell } = this.tools;
    const raw = this.text(me);
    const text = raw.trim().replace(/[\s,;:–—-]+$/, "");
    if (me.stoppedAt && text && this.soundsLike(text, me.stoppedAt)) return this.forget(); // she stopped for herself
    const how: HeardTurn = { quiet: me.quiet, p: me.whole, raw, sure: me.sure, near: me.near, ms: Math.round(clock() - me.began) };
    ears({ t: "close", id: me.id });
    this.me = null;
    changed();
    if (text) tell("turn", text, how);
    else tell("lost", true);
  }

  private interrupt(me: Turn) {
    const { her, clock, saying, stop, tell } = this.tools;
    const now = her.progress();
    const all = saying() ?? now?.text ?? [];
    const heard = now?.heard ?? 0;
    me.stoppedAt = wordsAround(her);
    tell("interrupted", {
      id: now?.id ?? null,
      heard: now?.text.slice(0, heard).join(" ") ?? "",
      rest: now ? all.slice(heard).join(" ") : "",
      part: now && all.length ? heard / all.length : 0,
      more: false, // all she wanted to say is in `rest`: a text is given to her as a whole
      ms: Math.round(clock() - me.began),
    });
    stop();
    if (this.me !== me) return;
    me.over = false;
    this.announce(me);
    tell("words", this.text(me), me.done, me.sure);
    this.look();
  }

  private text(me: Turn): string {
    return withoutHers(joined(me.fixed, me.rest, me.fixedWhole), me.echoed);
  }

  /** On a slow computer what was written about an earlier pause comes when somebody has long gone on. That is not
   *  the end of the sentence: "two weeks in Japan" was only half of it. */
  private isLate(me: Turn, upto: number): boolean {
    return upto < me.last;
  }
}
