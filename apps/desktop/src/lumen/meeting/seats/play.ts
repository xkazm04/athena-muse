// What she does in her seat (ADR 0109), as two numbers: the moment of her film, and how far she has gone up
// through the line. She comes into her seat out of nothing and falls asleep there. Under the hand she wakes up,
// and when it leaves she closes her eyes again. When it is her turn on the stage she goes up through the line,
// and comes back later. Any of these may begin while another is still under way. No pictures here.

import films from "../films.json";

/** The last moment of a film: she is awake and looks at you. */
export const AWAKE = films.moments - 1;

/** `away`: she is on the stage, or has not come yet. */
export type Doing = "asleep" | "awake" | "away";

/** Moments of the film per second: while she comes and wakes up, and while she falls asleep. */
const WAKES = 19;
const SLEEPS = 26;
/** Seconds for the way up through the line. */
const RISES = 0.52;

/** Awake under the hand she sways between the last moments of the film, once in so many seconds. */
const SWAY = 3.2;
const SWAY_PERIOD = 4.4;

export class Play {
  /** The moment that is seen: 0 is nothing of her, `rest` is asleep, AWAKE is awake. */
  at = 0;
  /** How far she is on her way up: 0 is in her seat, 1 is gone. */
  up = 1;
  doing: Doing = "away";
  /** Until her film is known she rests nowhere. */
  private rest = AWAKE;
  private wait = 0;
  private swayed = 0;

  /** She will come, but not yet. */
  get waiting(): boolean {
    return this.wait > 0;
  }

  /** Another film, for another light, may rest at another moment. */
  restsAt(moment: number): void {
    if (this.at === this.rest && this.doing === "asleep") this.at = moment;
    this.rest = moment;
  }

  /** `wait`: seconds before she comes, if she was away. */
  be(doing: Doing, wait = 0): void {
    if (doing === this.doing) return;
    if (this.doing === "away") {
      this.at = this.up = 0;
      this.wait = wait;
    }
    // whoever is called does not wait for her turn
    if (doing !== "asleep") this.wait = 0;
    this.doing = doing;
  }

  /** There at once, for whoever asked for less movement. */
  land(): void {
    this.wait = 0;
    this.up = this.doing === "away" ? 1 : 0;
    this.at = this.goal;
  }

  /** `alive`: she may sway while she is awake. Answers whether anything of her moved, or will. */
  move(dt: number, alive: boolean): boolean {
    if (this.wait > 0) {
      this.wait -= dt;
      return true;
    }
    if (this.doing === "away" && this.up === 1) return false;
    if (this.doing === "awake" && alive && (this.swayed > 0 || this.at === AWAKE)) {
      this.swayed += dt / SWAY_PERIOD;
      this.at = AWAKE - SWAY * (0.5 - 0.5 * Math.cos(this.swayed * 2 * Math.PI));
      return true;
    }
    this.swayed = 0;
    const moves = this.at !== this.goal || this.doing === "away";
    if (this.doing === "away") this.up = Math.min(1, this.up + dt / RISES);
    const way = this.goal - this.at;
    const step = dt * (way > 0 ? WAKES : SLEEPS);
    this.at = Math.abs(way) <= step ? this.goal : this.at + Math.sign(way) * step;
    return moves;
  }

  /** She opens her eyes on her way up. */
  private get goal(): number {
    return this.doing === "asleep" ? this.rest : AWAKE;
  }
}
