// Who stands on the stage, who is on her way, and in which light (ADR 0109). Two rules were learned the hard way.
// The last pick counts, not the last to arrive. And what comes from the disk at once takes seconds elsewhere, so
// nobody leaves before the next one is ready.
//
// Most forms are two: one gives light, for night and dusk, one takes it, for the day. When the page changes its
// light before her other form is here, she keeps the one she has and stands in a window of her own light. Then the
// window closes, and she goes on in the new one. This file only decides; it can be tried with stand-ins.

import type { AthenaForm, Light } from "../types";
import { clamp, ease, smooth } from "./springs";
import type { Change, Waking } from "./waking";

/** The two forms of a being: for night and dusk, and for the day. */
export type Kind = "night" | "day";
export const kindOf = (light: Light): Kind => (light === "day" ? "day" : "night");

/** One loaded form of a being, as far as this file needs it. */
export interface Member {
  /** She is the same in every light. */
  readonly one: boolean;
  readonly waking: Waking;
  /** She starts anew: asleep, or where another form of herself is right now. */
  begin(from?: Member): void;
  /** The light changed in one moment: she takes the new one at once. */
  relight(): void;
  free(): void;
}

export interface Maker<B extends Member> {
  /** Her files, and nothing more. */
  fetch(form: AthenaForm, kind: Kind): Promise<void>;
  load(form: AthenaForm, kind: Kind): Promise<B>;
}

export interface Person<B> {
  readonly form: AthenaForm;
  bodies: Partial<Record<Kind, B>>;
  coming: Partial<Record<Kind, Promise<B>>>;
  /** What could not be had: she goes on without it. */
  lacks: Set<Kind>;
  body: B | null;
  /** She stands in a window of another light than the page. */
  apart: boolean;
  /** Her other form is here: the window closes first. */
  due: boolean;
  /** One of her two forms gives way to the other. */
  dawn: { from: B | null; t: number } | null;
}

/** One body to draw, how much of it is there, and what it is told. */
export interface Part<B> {
  person: Person<B>;
  body: B;
  share: number;
  change: Change | null;
  /** She has nothing to say any more. */
  quiet: boolean;
}

export interface Showing {
  show: number;
  calm: boolean;
}

/** So many forms may wait beside the one on the stage; whoever was asked for longest ago goes first. */
const WAITING = 3;
/** Above this she is here, below it she lies on the line, and below that nobody sees her. */
const HERE = 0.5;
const SEEN = 0.05;

/** One gives way to another: she falls asleep into the line and fades, and out of it the next one wakes. Seconds. */
const OUT: Change = { up: 0, down: 0.85, rise: 1 };
const WAKES_AT = 0.5;
const IN = { down: 0.85, rise: 1.75 };
const FADES = { out: [0.52, 1], in: [0.42, 0.9], over: 1 } as const;
/** Asked for less movement: one fades, then the other is there. */
const CALM = { out: [0, 0.3], in: [0.3, 0.65], over: 0.7 } as const;
const AWAKE: Change = { up: 1, down: 1, rise: 1 };

const between = ([a, b]: readonly [number, number], share: number) => a + (b - a) * share;
/** Where a movement that starts and ends slowly has come so far. */
const unsmooth = (y: number) => 0.5 - Math.sin(Math.asin(1 - 2 * clamp(y)) / 3);

/** The window of another light opens and closes at these rates. */
const OPENS = 3.6;
const CLOSES = 2.6;

export class Cast<B extends Member> {
  private readonly people = new Map<AthenaForm, Person<B>>();
  private on: Person<B> | null = null;
  /** Seconds since she came on, until her entrance is over. */
  private came = Infinity;
  private leaving: { person: Person<B>; t: number }[] = [];
  /** Whoever was asked for last. */
  private wish: AthenaForm | null = null;
  private kept: readonly AthenaForm[] = [];
  /** They were let go while they still stood there: they are given back once they are off. */
  private readonly farewell = new Set<Person<B>>();
  private untidy = false;
  /** They broke on the stage: nobody asks for them again. */
  private readonly fallen = new Map<AthenaForm, Error>();
  /** How far the window of another light is open. */
  private ajar = 0;
  private atOnce = false;
  private closed = false;
  light: Light;
  /** The light there was before, of the other kind: it is the one in the window she stands in. */
  before: Light;
  hold: Light | null = null;

  constructor(
    private readonly maker: Maker<B>,
    light: Light,
    private readonly tell: (form: AthenaForm, e: Error) => void = () => {},
  ) {
    this.light = light;
    this.before = kindOf(light) === "day" ? "night" : "day";
  }

  get form(): AthenaForm | null {
    return this.on?.form ?? null;
  }
  get person(): Person<B> | null {
    return this.on;
  }
  get turning(): boolean {
    return this.leaving.length > 0 || this.came < Infinity;
  }
  get turned(): number {
    return this.turning ? Math.min(this.came, ...this.leaving.map((l) => l.t)) : 99;
  }

  fetch(form: AthenaForm, light: Light = this.light): Promise<void> {
    return this.maker.fetch(form, kindOf(light));
  }

  async have(form: AthenaForm, light: Light = this.light): Promise<void> {
    const kind = kindOf(light);
    const p = this.personOf(form);
    // whoever is asked for now is the last to go
    this.people.delete(form);
    this.people.set(form, p);
    this.farewell.delete(p);
    if (p.bodies[kind]) return;
    try {
      await this.bring(p, kind);
    } catch (e) {
      // in her other form she is here all the same
      if (!Object.keys(p.bodies).length) {
        if (!Object.keys(p.coming).length && this.people.get(form) === p) this.people.delete(form);
        throw e;
      }
      p.lacks.add(kind);
    }
  }

  private personOf(form: AthenaForm): Person<B> {
    return this.people.get(form) ?? { form, bodies: {}, coming: {}, lacks: new Set(), body: null, apart: false, due: false, dawn: null };
  }

  private bring(p: Person<B>, kind: Kind): Promise<B> {
    const broke = this.fallen.get(p.form);
    if (broke) return Promise.reject(broke);
    return (p.coming[kind] ??= this.maker.load(p.form, kind).then(
      (body) => {
        delete p.coming[kind];
        if (this.closed || this.people.get(p.form) !== p) {
          body.free();
          throw new Error(`${p.form} is no longer needed`);
        }
        if (body.one) p.bodies.night = p.bodies.day = body;
        else p.bodies[kind] = body;
        this.untidy = true;
        return body;
      },
      (e: unknown) => {
        delete p.coming[kind];
        throw e;
      },
    ));
  }

  wear(form: AthenaForm, now: Showing): void {
    this.wish = form;
    if (this.on?.form === form) return;
    const next = this.people.get(form);
    if (!next || !Object.keys(next.bodies).length) {
      // not ready yet: she comes on when she is, if nobody else was asked for meanwhile
      this.have(form).then(
        () => this.wish === form && !this.closed && this.wear(form, now),
        () => {},
      );
      return;
    }
    this.farewell.delete(next);
    const fades = now.calm ? CALM : FADES;
    const was = this.on;
    const unseen = this.came <= fades.in[0];
    const back = this.leaving.find((l) => l.person === next);
    this.leaving = this.leaving.filter((l) => l !== back);
    this.on = next;
    if (was && !unseen && now.show > SEEN) this.leaving.push({ person: was, t: 0 });
    if (back) {
      // she had not left yet: she turns round where she is
      this.came = between(fades.in, unsmooth(1 - smooth(fades.out[0], fades.out[1], back.t)));
      return;
    }
    this.enter(next);
    // whoever was still invisible gives way without a word, and the next one takes her place
    if (was && unseen) return;
    this.came = now.show <= SEEN ? Infinity : this.leaving.length ? 0 : fades.in[0];
  }

  private enter(p: Person<B>): void {
    const kind = kindOf(this.light);
    p.body = p.bodies[kind] ?? p.bodies.night ?? p.bodies.day ?? null;
    p.apart = !p.bodies[kind];
    p.due = false;
    p.dawn = null;
    p.body?.begin();
  }

  relight(light: Light, now: boolean): void {
    if (kindOf(light) !== kindOf(this.light)) this.before = this.light;
    this.light = light;
    this.atOnce = now;
  }

  /** One moment further, and who is to be drawn, from the back to the front. */
  move(dt: number, now: Showing): Part<B>[] {
    const atOnce = this.atOnce;
    this.atOnce = false;
    for (const l of this.leaving) l.t += dt;
    if (this.came < Infinity) this.came += dt;
    for (const p of [...this.leaving.map((l) => l.person), this.on]) if (p) this.settle(p, atOnce, now);
    this.window(dt, atOnce);
    const fades = now.calm ? CALM : FADES;
    const awake = now.show > HERE;
    const out: Part<B>[] = [];
    for (const { person, t } of this.leaving) {
      const share = 1 - smooth(fades.out[0], fades.out[1], t);
      out.push(...this.bodiesOf(person, dt, { share, change: !awake ? null : now.calm ? AWAKE : OUT, quiet: true }));
    }
    if (this.on) {
      const coming = this.came < Infinity;
      const share = coming ? smooth(fades.in[0], fades.in[1], this.came) : 1;
      const change: Change | null = !coming || !awake ? null : now.calm ? AWAKE : { up: this.came > WAKES_AT ? 1 : 0, ...IN };
      out.push(...this.bodiesOf(this.on, dt, { share, change, quiet: false }));
    }
    this.finish(fades.over, awake);
    return out;
  }

  private finish(over: number, awake: boolean): void {
    const here = this.leaving.length;
    this.leaving = this.leaving.filter((l) => l.t < over);
    if (this.leaving.length < here) this.untidy = true;
    if (this.came > over && (!awake || !this.on?.body || this.on.body.waking.wake > 0.995)) this.came = Infinity;
    if (this.untidy && !this.turning) this.tidy();
  }

  /** Which of her forms stands there. The light may have changed since the last picture. */
  private settle(p: Person<B>, atOnce: boolean, now: Showing): void {
    const kind = kindOf(this.light);
    const ready = p.bodies[kind];
    if (atOnce) p.body?.relight();
    if (ready && ready === p.body) {
      p.apart = p.due = false;
      if (atOnce) p.dawn = null;
      return;
    }
    if (!ready) {
      p.apart = true;
      p.due = false;
      p.dawn = null;
      if (!p.coming[kind] && !p.lacks.has(kind)) this.bring(p, kind).catch(() => p.lacks.add(kind));
      return;
    }
    if (p.apart && !atOnce && this.ajar >= 0.03) {
      p.due = true;
      return;
    }
    p.dawn = !atOnce && now.show > 0.3 && !this.turning ? { from: p.apart ? null : p.body, t: 0 } : null;
    ready.begin(p.body ?? undefined);
    p.body = ready;
    p.apart = p.due = false;
  }

  private window(dt: number, atOnce: boolean): void {
    if (!this.on?.apart) this.ajar = 0;
    else if (atOnce) this.ajar = 1;
    else if (this.on.due) this.ajar = Math.max(0, this.ajar - dt * CLOSES);
    else this.ajar += (1 - this.ajar) * ease(OPENS, dt);
  }
  /** How far the window she stands in is open, with as much of her as is there. */
  opened(show: number): number {
    const here = this.on?.apart ? clamp(show) : 0;
    return here * (2 - here) * this.ajar;
  }

  private bodiesOf(person: Person<B>, dt: number, how: { share: number; change: Change | null; quiet: boolean }): Part<B>[] {
    const { body, dawn } = person;
    if (!body) return [];
    if (!dawn) return [{ person, body, ...how }];
    dawn.t += dt;
    const out: Part<B>[] = [];
    if (dawn.from && dawn.t < 0.5) out.push({ person, body: dawn.from, ...how, share: how.share * (1 - smooth(0, 0.5, dawn.t)) });
    out.push({ person, body, ...how, share: how.share * smooth(0.25, 1.05, dawn.t) });
    if (dawn.t > 1.1) person.dawn = null;
    return out;
  }

  /** Only the one on the stage and these are needed from now on. */
  keep(forms: readonly AthenaForm[]): void {
    this.kept = forms;
    for (const p of [...this.people.values()]) {
      if (p === this.on || forms.includes(p.form)) this.trim(p);
      else if (this.busy(p)) this.farewell.add(p);
      // somebody who is still on her way was asked for a moment ago
      else if (!Object.keys(p.coming).length) this.release(p);
    }
  }
  private busy(p: Person<B>): boolean {
    return p === this.on || this.leaving.some((l) => l.person === p);
  }

  /** Eleven forms in the card's memory are more than most cards have. */
  private tidy(): void {
    this.untidy = false;
    for (const p of this.farewell) this.release(p);
    this.farewell.clear();
    const waiting = [...this.people.values()].filter((p) => !this.busy(p) && !this.kept.includes(p.form) && Object.keys(p.bodies).length);
    for (const p of waiting.slice(0, Math.max(0, waiting.length - WAITING))) this.release(p);
  }

  /** Of the one on the stage only the form for this light stays, and the one for the light that is about to come. */
  private trim(p: Person<B>): void {
    const kinds = [kindOf(this.light), this.hold && kindOf(this.hold)];
    for (const kind of ["night", "day"] as const) {
      const body = p.bodies[kind];
      if (!body || body.one || kinds.includes(kind) || body === p.body || p.dawn?.from === body) continue;
      delete p.bodies[kind];
      body.free();
    }
  }

  private release(p: Person<B>): void {
    this.people.delete(p.form);
    for (const body of new Set(Object.values(p.bodies))) body.free();
    p.bodies = {};
    p.body = null;
  }

  /** She broke: she leaves the stage, the page goes on. */
  fell(person: Person<B>, e: Error): void {
    this.fallen.set(person.form, e);
    this.leaving = this.leaving.filter((l) => l.person !== person);
    if (this.on === person) {
      this.on = null;
      this.came = Infinity;
    }
    this.release(person);
    this.tell(person.form, e);
  }

  /** The card lost everything, or cannot draw any more. Says who stood there, so that she can be brought back. */
  lost(): AthenaForm | null {
    const form = this.wish ?? this.form;
    for (const p of [...this.people.values()]) this.release(p);
    this.farewell.clear();
    this.fallen.clear();
    this.on = null;
    this.leaving = [];
    this.came = Infinity;
    return form;
  }

  free(): void {
    this.closed = true;
    for (const p of [...this.people.values()]) this.release(p);
    this.on = null;
    this.leaving = [];
  }
}
