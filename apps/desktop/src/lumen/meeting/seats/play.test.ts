// @vitest-environment node
import { describe, expect, it } from "vitest";
import { AWAKE, Play } from "./play";

const PICTURE = 1 / 60;
const REST = 23;

function make(rest = REST) {
  const play = new Play();
  play.restsAt(rest);
  /** Answers whether anything still moved in the last picture. */
  const go = (seconds: number, alive = false) => {
    let moved = false;
    for (let t = 0; t < seconds; t += PICTURE) moved = play.move(PICTURE, alive);
    return moved;
  };
  return { play, go };
}

describe("what she does in her seat", () => {
  it("is not there before she is asked to come", () => {
    const { play, go } = make();
    expect(go(1)).toBe(false);
    expect([play.doing, play.up]).toEqual(["away", 1]);
  });

  it("comes out of nothing when it is her turn, and falls asleep", () => {
    const { play, go } = make();
    play.be("asleep", 0.3);
    go(0.2);
    expect([play.waiting, play.at, play.up]).toEqual([true, 0, 0]);
    go(0.6);
    expect(play.at).toBeGreaterThan(5);
    expect(play.at).toBeLessThan(REST);
    expect(go(1)).toBe(false);
    expect(play.at).toBe(REST);
  });

  it("wakes up under the hand, sways there, and closes her eyes when it leaves", () => {
    const { play, go } = make();
    play.be("asleep");
    go(2);
    play.be("awake");
    go(0.7);
    expect(play.at).toBe(AWAKE);
    const seen = new Set<number>();
    for (let i = 0; i < 300; i++) {
      play.move(PICTURE, true);
      seen.add(Math.floor(play.at));
    }
    expect(Math.min(...seen)).toBeGreaterThanOrEqual(AWAKE - 4);
    expect(seen.size).toBeGreaterThan(2);
    play.be("asleep");
    expect(go(1)).toBe(false);
    expect(play.at).toBe(REST);
  });

  it("stays awake without a move while she is on her way and no hand is there", () => {
    const { play, go } = make();
    play.be("asleep");
    go(2);
    play.be("awake");
    expect(go(1)).toBe(false);
    expect(play.at).toBe(AWAKE);
  });

  it("goes up through the line with open eyes, and comes back out of nothing", () => {
    const { play, go } = make();
    play.be("asleep");
    go(2);
    play.be("away");
    go(0.3);
    expect(play.up).toBeGreaterThan(0.4);
    expect(play.up).toBeLessThan(0.8);
    expect(play.at).toBeGreaterThan(REST);
    expect(go(0.5)).toBe(false);
    expect(play.up).toBe(1);
    play.be("asleep", 0.6);
    expect([play.at, play.up, play.waiting]).toEqual([0, 0, true]);
    go(2.5);
    expect(play.at).toBe(REST);
  });

  it("does not wait for her turn when a hand calls her", () => {
    const { play } = make();
    play.be("asleep", 0.8);
    play.be("awake");
    expect(play.waiting).toBe(false);
  });

  it("is there at once for whoever asked for less movement", () => {
    const { play } = make();
    play.be("asleep", 0.8);
    play.land();
    expect([play.at, play.up, play.waiting]).toEqual([REST, 0, false]);
    play.be("awake");
    play.land();
    expect(play.at).toBe(AWAKE);
    play.be("away");
    play.land();
    expect(play.up).toBe(1);
  });

  it("goes along when the film of another light rests elsewhere, but only if she was asleep", () => {
    const { play, go } = make();
    play.be("asleep");
    go(2);
    play.restsAt(20);
    expect(play.at).toBe(20);
    const coming = make();
    coming.play.be("asleep");
    coming.go(0.3);
    const { at } = coming.play;
    coming.play.restsAt(20);
    expect(coming.play.at).toBe(at);
  });

  it("still comes out of nothing when her film is known only after she was asked", () => {
    const play = new Play();
    play.be("asleep");
    play.restsAt(REST);
    expect(play.at).toBe(0);
  });
});
