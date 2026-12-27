// Her ears, part one: is somebody speaking, and have they finished? Silero says of every 32 ms how much it
// sounds like speech. What sounds like speech becomes a thought; when it gets quiet, the thought is written down
// (scribe.ts) and Smart Turn says whether it sounds complete. Whose turn it is, is decided in the window
// (turns.ts): here is only what can be heard.
//
// While she speaks herself, her own voice may come back from the room. room.ts tells it from somebody's.

import type { FromEars, Write } from "./messages";
import { Room, whose } from "./room";
import { COLUMN, FRAME, HZ, Tape } from "./tape";

export interface EarsTools {
  /** How much this frame sounds like speech, 0 to 1. */
  speech(frame: Float32Array): Promise<number>;
  /** It listens anew: nothing of before belongs to what comes. */
  afresh(): void;
  /** How complete the thought in this picture sounds, 0 to 1. */
  turn(picture: Float32Array): Promise<number>;
  tell(message: FromEars, transfer?: Transferable[]): void;
  write(what: Write): void;
}

/** Something somebody says. */
interface Thought {
  id: number;
  /** A long one is written down in parts. */
  part: number;
  /** Where its sound begins, a little before the voice, and where the part begins that is not yet written for good. */
  start: number;
  from: number;
  /** Where the voice itself begins in this part, and up to where it was written while it went on. */
  voice: number;
  wrote: number;
  /** How alike the last moments were to what she plays herself, and whose voice it is: null while nobody can tell. */
  likes: number[];
  hers: boolean | null;
  compared: number;
}

/** Two frames that sound like speech begin a thought. A guarded ear (she is speaking) wants clearer speech, and a third. */
const BEGINS = 0.55;
const GUARDED = 0.75;
/** Below this it is quiet. */
const GOES_ON = 0.35;
/** ms of quiet after which what is there is already written down and judged. */
const PAUSE = 128;
/** The sound before a voice is taken along: a word begins softly. */
const BEFORE = 0.3 * HZ;
/** And a little after it, unless she goes on right after them. */
const AFTER = 0.15 * HZ;
const AFTER_CUT = 0.04 * HZ;

export class Ears {
  private readonly tape = new Tape();
  private readonly room = new Room(this.tape);
  private on = false;
  private opened = 0;
  private guarded = false;
  private thought: Thought | null = null;
  private ids = 0;
  /** So many frames in a row sounded like speech. */
  private up = 0;
  private quiet = 0;
  /** Where speech was heard last. */
  private last = 0;
  /** Since it got quiet, the thought has been written down and judged. */
  private asked = false;
  /** She goes on right where they ended. */
  private cutOff = false;

  constructor(private readonly tools: EarsTools) {}

  open() {
    this.on = true;
    this.opened = this.tape.at;
  }

  shut() {
    this.on = false;
    this.close();
    this.tools.afresh();
  }

  guard(on: boolean) {
    this.guarded = on;
  }

  relearn() {
    this.room.relearn();
  }

  /** The thought is answered, or was none. */
  close(id = this.thought?.id) {
    if (!this.thought || this.thought.id !== id) return;
    this.thought = null;
    this.up = 0;
    this.quiet = 0;
  }

  /** What came before `upto` is written down for good: from now on only the rest. */
  cut(id: number, part: number, upto: number) {
    const me = this.thought;
    if (!me || me.id !== id || part <= me.part) return;
    me.part = part;
    me.from = Math.max(me.from, upto + AFTER_CUT);
    me.voice = Math.max(me.voice, upto);
    if (!this.asked) return;
    if (this.last > upto) this.write(me, true);
    else this.tools.tell({ t: "same", id });
  }

  /** The next 32 ms: the microphone, and what she played at the same time. */
  async hear(frame: Float32Array) {
    const loud = this.tape.push(frame);
    this.room.follow();
    if (!this.on) return this.tape.skip();
    this.tape.look();
    const speech = await this.tools.speech(frame.subarray(0, FRAME));
    if (!this.on) return; // shut in the meantime
    const need = this.guarded ? GUARDED : BEGINS;
    this.up = speech > need ? this.up + 1 : speech < need - 0.2 ? 0 : this.up;
    if (this.thought) this.follow(this.thought, speech);
    else this.wait();
    const quiet = this.thought ? this.quiet : null;
    const wave = shapeOf(frame);
    this.tools.tell({ t: "sound", loud, wave, quiet, at: this.tape.at, last: this.last }, [wave.buffer]);
  }

  /** Nobody speaks yet. */
  private wait() {
    const { tape, room, up } = this;
    if (up < (this.guarded ? 3 : 2)) {
      if (room.listen(this.last)) this.tools.tell({ t: "room", echo: !!room.echo });
      return;
    }
    const voice = tape.at - FRAME * up;
    const from = Math.max(this.opened, voice - BEFORE);
    // where nothing of hers comes back, any voice is somebody's
    this.thought = { id: ++this.ids, part: 0, start: from, from, voice, wrote: 0, likes: [], hers: room.echo === false ? false : null, compared: 0 };
    this.last = tape.at;
    this.quiet = 0;
    this.asked = this.cutOff = false;
    this.tools.tell({ t: "start", id: this.ids });
    if (this.thought.hers === false && tape.at - tape.played < HZ) this.tools.tell({ t: "own", id: this.ids, hers: false, from: null });
  }

  /** Somebody speaks, or has just paused. */
  private follow(me: Thought, speech: number) {
    const { tape, room } = this;
    if (me.hers === false && room.known && tape.at - me.voice > 0.4 * HZ && room.onlyHer()) {
      this.endsAt(tape.at - 0.22 * HZ); // only she goes on: for them it is quiet
    } else if (speech >= (this.guarded && this.asked ? GUARDED : GOES_ON)) {
      if (this.asked) this.tools.tell({ t: "again", id: me.id });
      this.quiet = 0;
      this.last = tape.at;
      this.asked = this.cutOff = false;
    } else this.quiet += 32;

    if (this.quiet >= PAUSE && !this.asked) {
      this.asked = true;
      if (me.hers === false && room.known) {
        const seemed = Math.floor(this.last / COLUMN);
        const ended = room.endOf(seemed, Math.ceil(me.from / COLUMN) + 30);
        if (ended < seemed) this.endsAt((ended - 18) * COLUMN);
      }
      this.write(me, true);
      void this.judge(me);
    } else if (this.quiet === 0 && tape.at - (me.wrote || me.voice) > this.everySoOften(me)) {
      me.wrote = tape.at;
      this.write(me, false);
    }

    if ((me.hers !== false || this.guarded) && this.quiet < 100 && tape.at - tape.played < HZ / 2 && ++me.compared % 3 === 0) {
      const v = room.likeness(me.voice);
      if (v !== null) this.compare(me, v);
    }
  }

  /** While they go on, it is written down again after this much more: sooner while she speaks, because she may
   *  have to stop, and later in a long one, because writing it takes longer. */
  private everySoOften(me: Thought): number {
    if (this.guarded) return 0.36 * HZ;
    return (this.tape.at - me.from > 8 * HZ ? 1.2 : 0.6) * HZ;
  }

  private endsAt(place: number) {
    this.last = Math.min(this.last, place);
    this.cutOff = true;
    this.quiet = (this.tape.at - this.last) / 16;
  }

  /** `v`: how alike the thought is to what she plays. Tells when it turns out whose voice it is. */
  private compare(me: Thought, v: number) {
    const { tape, room } = this;
    me.likes.push(v);
    if (me.likes.length > 6) me.likes.shift();
    const was = me.hers;
    const hers = whose(me.likes, was, room.echo);
    if (hers && v > 0.64) room.usual(v);
    if (hers === was || hers === null) return;
    me.hers = hers;
    let from: number | null = null;
    if (!hers) {
      // Somebody began to speak into her echo: what is written begins anew from there. Once she has stopped for
      // them, it stays them until they are done.
      from = room.known ? room.beginning() : null;
      if (from !== null) me.from = from = Math.max(me.from, Math.min(from, tape.at - HZ / 4));
      else if (was && tape.at - me.start > 1.1 * HZ) me.from = Math.max(me.from, tape.at - HZ / 2);
      if (was || from !== null) {
        me.voice = me.from;
        me.wrote = 0;
      }
    }
    // the voice comes a little after the place that was found
    this.tools.tell({ t: "own", id: me.id, hers, from: from === null ? null : from + 0.08 * HZ });
  }

  private write(me: Thought, done: boolean) {
    if (me.hers) return;
    const end = done ? this.last + (this.cutOff ? AFTER_CUT : AFTER) : this.tape.at;
    const sound = this.tape.span(me.from, Math.min(end, this.tape.at));
    this.tools.write({ id: me.id, part: me.part, done, upto: this.last, sound });
  }

  private async judge(me: Thought) {
    const upto = this.last;
    const whole = await this.tools.turn(this.tape.picture(me.start));
    if (this.thought?.id === me.id) this.tools.tell({ t: "whole", id: me.id, whole, upto });
  }
}

/** The shape of a frame in 64 numbers, for the line on the page. */
function shapeOf(frame: Float32Array): Float32Array {
  const out = new Float32Array(64);
  for (let i = 0; i < 64; i++) {
    let sum = 0;
    for (let j = 0; j < 8; j++) sum += frame[i * 8 + j]!;
    out[i] = sum / 8;
  }
  return out;
}
