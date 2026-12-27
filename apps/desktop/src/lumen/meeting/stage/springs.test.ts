// @vitest-environment node
import { describe, expect, it } from "vitest";
import { move, spring, Springs } from "./springs";

const PICTURE = 1 / 60;

describe("a number that eases to its goal", () => {
  it("gets there and never beyond", () => {
    const s = spring(0, 3);
    s.goal = 1;
    let most = 0;
    for (let t = 0; t < 4; t += PICTURE) {
      move(s, PICTURE);
      most = Math.max(most, s.at);
    }
    expect(s.at).toBeCloseTo(1, 3);
    expect(most).toBeLessThanOrEqual(1);
  });

  it("takes as long on a slow machine as on a quick one", () => {
    const [quick, slow] = [spring(0, 5), spring(0, 5)];
    quick.goal = slow.goal = 1;
    for (let i = 0; i < 60; i++) move(quick, PICTURE);
    for (let i = 0; i < 10; i++) move(slow, 0.1);
    expect(Math.abs(slow.at - quick.at)).toBeLessThan(0.03);
    expect(slow.at).toBeLessThan(1);
  });

  it("does not shoot past it after a picture that took far too long", () => {
    const s = spring(0, 12);
    s.goal = 1;
    move(s, 3);
    expect(s.at).toBeCloseTo(1, 2);
  });

  it("keeps its speed when the goal changes on the way", () => {
    const s = spring(0, 3);
    s.goal = 1;
    for (let i = 0; i < 12; i++) move(s, PICTURE);
    const [at, v] = [s.at, s.v];
    s.goal = -1;
    move(s, PICTURE);
    // it still goes on for a moment, and turns without a jerk
    expect(s.at).toBeGreaterThan(at);
    expect(Math.abs(s.v - v)).toBeLessThan(v);
  });
});

describe("a set of them", () => {
  const make = () => new Springs<"a" | "b">({ a: [0, 3], b: [1, 6] });

  it("goes at another speed only for the goal it was asked for", () => {
    const [own, asked] = [make(), make()];
    own.to({ a: 1 });
    asked.to({ a: 1 }, 12);
    own.move(0.1);
    asked.move(0.1);
    expect(asked.now("a")).toBeGreaterThan(own.now("a"));
    asked.jump({ a: 0 });
    own.jump({ a: 0 });
    for (const s of [own, asked]) s.to({ a: 1 });
    own.move(0.1);
    asked.move(0.1);
    expect(asked.now("a")).toBeCloseTo(own.now("a"));
  });

  it("does not hear a goal that is undefined", () => {
    const s = make();
    s.to({ a: undefined, b: 2 });
    s.jump({ a: undefined });
    expect([s.goal("a"), s.goal("b")]).toEqual([0, 2]);
  });

  it("rests before it moves and after it has arrived", () => {
    const s = make();
    expect(s.resting()).toBe(true);
    s.to({ a: 1 });
    expect(s.resting()).toBe(false);
    for (let i = 0; i < 400; i++) s.move(PICTURE);
    expect(s.resting()).toBe(true);
  });
});
