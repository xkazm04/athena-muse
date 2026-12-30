// One seat in the row of her forms, and who is in it (ADR 0109): her film, how large and how bright she is,
// and how she swings on the line while the others make room. The row (hung.ts) says where she stands and
// when time goes on; a seat asks for a picture only when there is something new to see.

import { cardOf, useShelf } from "../../athenas/shelf";
import { clamp, move, put, smooth, spring, type Spring } from "../stage/springs";
import type { AthenaForm, Light } from "../types";
import { type Doing, Play } from "./play";
import { Reel, SMALL, WHOLE } from "./reel";
import { heightOf, OVER, TALL } from "./row";
import type { Unpacker } from "./unpack";

/** Px the line bends under a seat, and how much more under the one the hand is on. */
const SAG = 5;
const SAG_NEAR = 9;
/** Px between the line and the top of her picture. */
const UNDER = 4;

/** How far the line has to bend so that a seat hangs from it: `near` as `onHang` tells it. */
export const sagOf = (near: number): number => SAG + SAG_NEAR * near;

/** She grows and shrinks in about a third of a second, and everything else follows in the same time. */
const SPEED = 15;
const DIMS = 10;
/** Seconds for one light to give way to another. */
const TURNS = 0.5;
/** Her first moments fade in: some films begin with a little of her there already. */
const APPEARS = 4;
/** What hangs swings when it is moved sideways: radians for a px per second, and the most of it. */
const SWING = 0.00022;
const SWING_MOST = 0.045;
const SWING_SPEED = 9;

/** Of a package: her version, which films there are, and whether she can be had. The fourteen never change. */
const versionOf = (form: AthenaForm): string => {
  const card = cardOf(form);
  return card ? `${card.digest ?? ""} ${card.films?.join() ?? ""} ${useShelf.getState().trouble[form] ?? ""}` : "";
};

export class Seat {
  readonly width = spring(0, SPEED);
  /** 1 under the hand. */
  readonly near = spring(0, SPEED);
  readonly bright = spring(1, DIMS);
  private readonly swing = spring(0, SWING_SPEED);
  /** Everything of her that goes to a goal, and how near to it is there. */
  private readonly springs = [[this.width, 0.05], [this.near, 0.001], [this.bright, 0.002], [this.swing, 0.0004]] as const;
  private readonly play = new Play();
  /** Her middle, in px from the start of the row. */
  x = 0;
  /** Where her element was put last. */
  private carried = "";
  /** Her film is there, or it is known that it cannot be had. */
  private known = false;
  /** What she was brought in: a light, and of a package the version and the films there were. */
  private brought = "";
  private reel: Reel | null = null;
  /** The light before this one, until it has given way. */
  private was: Reel | null = null;
  private mix = 1;
  /** The film that is on its way. One for a light that has gone meanwhile is not waited for. */
  private coming: Reel | null = null;

  /** `changed`: something came that has to be drawn. */
  constructor(
    readonly form: AthenaForm,
    private readonly changed: () => void,
    /** Everybody in the row shares it. */
    private readonly unpacker: Unpacker,
    /** A seat that is nobody's: only its words hang there. */
    private readonly plain = false,
  ) {
    this.known = plain;
  }

  /** The line carries her, or the mark she left behind. */
  get hangs(): boolean {
    return this.known && !this.play.waiting;
  }

  /** Brings her film for a light. Answers whether she can be had; null when it no longer matters. */
  async bring(light: Light): Promise<boolean | null> {
    const what = `${light} ${versionOf(this.form)}`;
    if (this.plain || what === this.brought) return null;
    this.brought = what;
    this.coming?.dispose();
    const reel = (this.coming = new Reel(this.form, light, this.unpacker));
    const there = await reel.load(() => this.sizeFor(reel));
    // whoever is awake in the old light is awake in the new one from its first picture on
    if (there && reel === this.coming) await this.unpack(reel);
    if (reel !== this.coming) {
      reel.dispose();
      return null;
    }
    this.coming = null;
    this.was?.dispose();
    this.was = this.reel;
    this.reel = there ? reel : null;
    this.mix = this.was ? 0 : 1;
    this.play.restsAt(reel.rest);
    this.known = true;
    this.unpackNow();
    return there;
  }

  /** `wait`: seconds before she comes, if she was away. `calm`: there at once. */
  be(doing: Doing, wait: number, calm: boolean): void {
    this.play.be(doing, wait);
    if (calm) this.play.land();
    this.unpackNow();
  }

  private unpackNow(): void {
    if (this.reel) void this.unpack(this.reel).then(this.changed);
    else this.changed();
  }

  /** As much of her film as she needs for what she is doing: small while she comes into her seat, whole while
   *  she is awake. */
  private unpack(reel: Reel): Promise<void> {
    return this.play.doing === "away" ? Promise.resolve() : reel.open(this.sizeFor(reel));
  }

  /** One who is away has not come yet, or comes back: that is small too. 0: she only lies there. */
  private sizeFor(reel: Reel): number {
    const { doing, at } = this.play;
    if (doing === "awake") return WHOLE;
    return at < reel.rest ? SMALL : 0;
  }

  dispose(): void {
    this.brought = "";
    this.coming?.dispose();
    this.coming = null;
    this.reel?.dispose();
    this.was?.dispose();
    this.reel = this.was = null;
  }

  // ---------- time ----------

  /** One picture further. Answers whether anything of her still moves. `alive`: she may sway. */
  step(dt: number, alive: boolean): boolean {
    let moving = false;
    for (const [one, there] of this.springs) moving = goOn(one, dt, there) || moving;
    if (this.was) {
      this.mix = Math.min(1, this.mix + dt / TURNS);
      if (this.mix === 1) this.forget();
    }
    return this.run(dt, alive) || this.was !== null || moving;
  }

  /** Every state at once, without the way there. */
  land(): void {
    this.swing.goal = 0;
    for (const [one] of this.springs) put(one, one.goal);
    this.mix = 1;
    this.forget();
    this.run(0, false);
  }

  private run(dt: number, alive: boolean): boolean {
    if (!this.known || this.reel?.waiting) return false;
    const moved = this.play.move(dt, alive);
    if (!moved && this.play.doing !== "awake") this.reel?.close();
    return moved;
  }

  private forget(): void {
    this.was?.dispose();
    this.was = null;
  }

  // ---------- where she is ----------

  /** She hangs here now. What is moved sideways swings a little. */
  stand(x: number, dt: number): void {
    const speed = dt && this.x ? (x - this.x) / dt : 0;
    this.x = x;
    this.swing.goal = clamp(speed * SWING, -SWING_MOST, SWING_MOST);
  }

  /** Her name, and what a hand touches, go where her picture is. `gap`: no hand falls between two seats.
   *  `letters`: how large her name is. */
  carry(el: HTMLElement, gap: number, letters: number): void {
    const width = this.width.at + gap;
    const at = `translate(${(this.x - width / 2).toFixed(2)}px, ${sagOf(this.near.at).toFixed(2)}px) rotate(${this.swing.at.toFixed(4)}rad)`;
    const key = `${at} ${width.toFixed(2)} ${letters}`;
    if (key === this.carried) return;
    this.carried = key;
    el.style.transform = at;
    el.style.inlineSize = `${width.toFixed(2)}px`;
    el.style.blockSize = `${heightOf(this.width.at, letters).toFixed(2)}px`;
    el.style.setProperty("--lm-seat-near", this.near.at.toFixed(3));
  }

  paint(c: CanvasRenderingContext2D): void {
    const { up, at } = this.play;
    if (!this.known || at === 0 || up === 1) return;
    const [width, height] = [this.width.at * OVER, this.width.at * TALL];
    c.save();
    c.translate(this.x, sagOf(this.near.at));
    c.rotate(this.swing.at);
    if (up > 0) {
      // the line is where she goes: nothing of her is seen above it
      c.beginPath();
      c.rect(-width / 2, 0, width, height + UNDER);
      c.clip();
    }
    const top = UNDER - up ** 2 * (height + UNDER);
    const mix = smooth(0, 1, this.mix);
    for (const [reel, share] of [[this.was, 1 - mix], [this.reel, mix]] as const) {
      const cut = share > 0 ? reel?.picture(at) : null;
      if (!cut) continue;
      c.globalAlpha = this.bright.at * share * clamp(at / APPEARS, 0, 1);
      c.drawImage(cut.from, cut.x, cut.y, cut.width, cut.height, -width / 2, top, width, height);
    }
    c.restore();
  }
}

/** Moves a value on. As near to its goal as can be seen, it is there exactly: a name that is still turned by a
 *  hair has letters of two heights. Answers whether it still moves. */
function goOn(one: Spring, dt: number, there: number): boolean {
  move(one, dt);
  if (Math.abs(one.goal - one.at) >= there || Math.abs(one.v) >= there * 10) return true;
  put(one, one.goal);
  return false;
}
