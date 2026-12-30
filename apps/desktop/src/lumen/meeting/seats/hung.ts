// The row as it hangs (ADR 0109): one clock for all of it and one canvas for all of her pictures. Seats that
// grow, films that play and a light that changes are moved here, outside of React; what the page says about
// them (names, which one is chosen) stays with React. Nothing is drawn while nothing changes, and whoever
// asked for less movement sees every state at once, without the way there.

import type { AthenaForm, Light } from "../types";
import { beyond, type Crowd, gapInCrowd, glideOf, glideTo, isCrowd, placesInCrowd, reachOf, seatUnder, widthsInCrowd } from "./crowd";
import type { Doing } from "./play";
import { spring, move, put } from "../stage/springs";
import { gapOf, lettersOf, placesOf, type Room, restWidth, widthsFor } from "./row";
import { Seat } from "./seat";
import { Unpacker } from "./unpack";

export { sagOf } from "./seat";

/** How far the others step back while a hand is on one of them. Ink that is let through turns grey, so less. */
const BACK: Record<Light, number> = { night: 0.66, dusk: 0.66, day: 0.8 };
/** Seconds between one coming into her seat and the next, and before the one from the stage is back in hers. */
const ONE_BY_ONE = 0.075;
const RETURNS = 0.6;
/** Seconds between two pictures beyond which the window was asleep, not slow. */
const LONGEST = 0.05;

export interface Hanging {
  id: AthenaForm;
  /** Its middle, in px of the page. */
  x: number;
  w: number;
  /** 0 to 1: how much of a hand is on it. */
  near: number;
}

/** The way of the whole row: not here yet, hanging, or on its way back into the line. */
export type RowAt = "up" | "down" | "gone";

/** What the row should be. The places of the forms are their places in `forms`; -1 is none. */
export interface RowGoal {
  forms: readonly AthenaForm[];
  light: Light;
  at: RowAt;
  /** The one the hand, the keyboard or a word is on. */
  near: number;
  /** She is on the stage: her seat is empty. */
  away: number;
  /** She is on her way there, and awake already. */
  called: number;
  calm: boolean;
  /** So many at the end are nobody's seats: they have words, and no film. */
  more?: number;
  /** `near` is where the hand is, and the row has gone there already. */
  byHand?: boolean;
}

/** Px over which a row that is wider than its room fades at its end. */
const FADES = 44;
/** A gliding row follows the hand in about a third of a second, and is there when less than this is missing. */
const GLIDES = 11;
const GLIDED = 0.0005;

export class HungRow {
  private seats: Seat[] = [];
  private goal: RowGoal | null = null;
  private room: Room = { width: 0, height: 0 };
  private left = 0;
  private mirrored = false;
  private ratio = 1;
  private frame = 0;
  private last = 0;
  private closed = false;
  /** How far a row that is wider than its room has gone along (crowd.ts). */
  private readonly glide = spring(0, GLIDES);
  private readonly unpacker = new Unpacker();
  private readonly watch: ResizeObserver | null;
  private readonly c: CanvasRenderingContext2D | null;

  constructor(
    private readonly root: HTMLElement,
    private readonly canvas: HTMLCanvasElement,
    /** The element of a seat: its name, and what a hand or a key touches. */
    private readonly elementOf: (form: AthenaForm) => HTMLElement | null,
    private readonly tell: {
      hang(seats: readonly Hanging[]): void;
      /** Whether a picture of her can be had. */
      here(form: AthenaForm, there: boolean): void;
    },
  ) {
    this.c = canvas.getContext("2d");
    this.watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => this.measure());
    this.watch?.observe(root);
    addEventListener("resize", this.measured);
  }

  /** Another window can move the row without making it larger. */
  private readonly measured = () => this.measure();

  set(goal: RowGoal): void {
    const before = this.goal;
    this.goal = goal;
    // the browser says when the row has another size, and says it once the page is laid out: asked here, it would lay
    // out the page for this, after every change anywhere on it
    if (!this.watch) this.measure();
    this.keep(goal.forms);
    if (!goal.byHand) this.glideThere(goal.near >= 0 ? goal.near : goal.called >= 0 ? goal.called : goal.away, !before);
    this.aim();
    for (const s of this.seats) void this.bring(s);
    if (goal.at !== "gone") this.seats.forEach((s, i) => s.be(this.doingOf(i), before?.at === "down" ? RETURNS : i * ONE_BY_ONE, goal.calm));
    this.go();
  }

  /** Whose seat a hand at this place of the page means, where they stand too close for their elements to say it; null
   *  when it means none, and undefined where their elements do say it. The row glides along with the hand. */
  under(x: number, y: number): AthenaForm | null | undefined {
    const crowd = this.crowd();
    if (!crowd) return undefined;
    const { root, room, mirrored } = this;
    const { left, top } = root.getBoundingClientRect();
    const at = seatUnder(x - left, crowd, room, mirrored);
    const reach = Math.max(...this.seats.map((s) => s.width.goal));
    if (at < 0 || y < top || y - top > reachOf(reach, room)) return null;
    this.glide.goal = glideOf(x - left, room, mirrored);
    this.go();
    return this.seats[at]?.form ?? null;
  }

  dispose(): void {
    this.closed = true;
    cancelAnimationFrame(this.frame);
    this.watch?.disconnect();
    removeEventListener("resize", this.measured);
    for (const s of this.seats) s.dispose();
    this.unpacker.dispose();
    this.seats = [];
    this.canvas.width = this.canvas.height = 1;
    this.tell.hang([]);
  }

  // ---------- who is there ----------

  /** One seat for each form, in the order given. Who was there already keeps what she has. */
  private keep(forms: readonly AthenaForm[]): void {
    if (forms.length === this.seats.length && forms.every((f, i) => this.seats[i]!.form === f)) return;
    const old = new Map(this.seats.map((s) => [s.form, s]));
    this.seats = forms.map((form) => old.get(form) ?? this.seat(form));
    for (const s of old.values()) if (!this.seats.includes(s)) s.dispose();
  }

  private seat(form: AthenaForm): Seat {
    const { forms, more = 0 } = this.goal!;
    const s = new Seat(form, () => this.go(), this.unpacker, forms.indexOf(form) >= forms.length - more);
    s.width.at = restWidth(this.goal!.forms.length, this.room);
    return s;
  }

  private async bring(s: Seat): Promise<void> {
    const there = await s.bring(this.goal!.light);
    if (there !== null && !this.closed) this.tell.here(s.form, there);
  }

  private doingOf(i: number): Doing {
    const { at, near, away, called } = this.goal!;
    if (at === "up" || i === away) return "away";
    return i === near || i === called ? "awake" : "asleep";
  }

  // ---------- where it goes ----------

  private measure(): void {
    if (!this.goal) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const { clientWidth: width, clientHeight: height } = this.root;
    this.left = this.root.getBoundingClientRect().left;
    this.mirrored = getComputedStyle(this.root.parentElement ?? this.root).direction === "rtl";
    if (width === this.room.width && height === this.room.height && ratio === this.ratio) return;
    this.room = { width, height };
    this.ratio = ratio;
    this.canvas.width = Math.max(1, Math.round(width * ratio));
    this.canvas.height = Math.max(1, Math.round(height * ratio));
    this.root.style.setProperty("--lm-seat-letters", lettersOf(this.room).toFixed(3));
    this.root.style.setProperty("--lm-seats-height", `${height}px`);
    this.aim();
    this.glideThere(this.goal.near >= 0 ? this.goal.near : this.goal.away, true);
    // another window is not a movement: everybody is where she belongs at once
    for (const s of this.seats) s.land();
    this.go();
  }

  /** More of them than fit side by side with their names. Whoever is on her way is looked at when nobody else is. */
  private crowd(): Crowd | null {
    const { goal, room } = this;
    if (!goal || !isCrowd(goal.forms.length, room)) return null;
    return { count: goal.forms.length, near: goal.near >= 0 ? goal.near : goal.called, away: goal.away, more: goal.more ?? 0 };
  }

  private glideThere(i: number, now: boolean): void {
    const crowd = this.crowd();
    if (!crowd || i < 0) return;
    this.glide.goal = glideTo(i, crowd, this.room);
    if (now) put(this.glide, this.glide.goal);
  }

  private aim(): void {
    const { forms, light, near, away, called } = this.goal!;
    const crowd = this.crowd();
    this.root.toggleAttribute("data-crowd", crowd !== null);
    const widths = crowd ? widthsInCrowd(crowd, this.room) : widthsFor(forms.length, this.room, this.goal!);
    /** Somebody is looked at closely: not in an empty seat. */
    const looked = near >= 0 && near !== away;
    for (const [i, s] of this.seats.entries()) {
      s.width.goal = widths[i] ?? 0;
      s.near.goal = i === near ? 1 : 0;
      s.bright.goal = !looked || i === near ? 1 : i === called ? (1 + BACK[light]) / 2 : BACK[light];
    }
  }

  // ---------- the clock ----------

  private go(): void {
    if (this.closed || !this.goal || !this.room.width) return;
    if (this.goal.calm) {
      for (const s of this.seats) s.land();
      put(this.glide, this.glide.goal);
      this.place(0);
      this.draw();
    } else if (!this.frame) {
      this.last = performance.now();
      this.frame = requestAnimationFrame(this.tick);
    }
  }

  private readonly tick = (now: number): void => {
    const dt = Math.min(LONGEST, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    this.frame = 0;
    let moving = this.glides(dt);
    for (const [i, s] of this.seats.entries()) moving = s.step(dt, i === this.goal!.near) || moving;
    this.place(dt);
    this.draw();
    if (moving && !this.closed) this.frame = requestAnimationFrame(this.tick);
  };

  private glides(dt: number): boolean {
    const { glide } = this;
    if (glide.at === glide.goal && !glide.v) return false;
    move(glide, dt);
    if (Math.abs(glide.goal - glide.at) >= GLIDED || Math.abs(glide.v) >= GLIDED * 10) return true;
    put(glide, glide.goal);
    return false;
  }

  /** What of a gliding row lies beyond either end of its room fades there. */
  private fade(widths: readonly number[]): void {
    const { root, room, glide, mirrored } = this;
    const more = this.crowd() ? beyond(widths, room) : 0;
    root.toggleAttribute("data-glides", more > 0);
    if (!more) return;
    const ends = [glide.at * more, (1 - glide.at) * more].map((px) => `${Math.min(FADES, px).toFixed(1)}px`);
    const [start, end] = mirrored ? ends.reverse() : ends;
    root.style.setProperty("--lm-seats-from", start!);
    root.style.setProperty("--lm-seats-to", end!);
  }

  /** From the widths to the places, and the line above learns what hangs from it. */
  private place(dt: number): void {
    const crowd = this.crowd();
    const gap = crowd ? gapInCrowd : gapOf(this.seats.length, this.room);
    const letters = lettersOf(this.room);
    const widths = this.seats.map((s) => s.width.at);
    const places = crowd ? placesInCrowd(widths, this.room, this.glide.at, this.mirrored) : placesOf(widths, this.room, this.mirrored);
    this.fade(widths);
    for (const [i, s] of this.seats.entries()) {
      s.stand(places[i]!.x, dt);
      const el = this.elementOf(s.form);
      if (el) s.carry(el, gap, letters);
    }
    if (this.goal!.at !== "down") return this.tell.hang([]);
    this.tell.hang(this.seats.filter((s) => s.hangs).map((s) => ({ id: s.form, x: this.left + s.x, w: s.width.at, near: s.near.at })));
  }

  private draw(): void {
    const { c, ratio } = this;
    if (!c) return;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = "source-over";
    c.clearRect(0, 0, this.canvas.width, this.canvas.height);
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.imageSmoothingQuality = "high";
    // where soft sides lie over one another nobody covers her neighbour: light wins over dark, ink over paper
    c.globalCompositeOperation = this.goal!.light === "day" ? "darken" : "lighten";
    for (const s of this.seats) s.paint(c);
  }
}
