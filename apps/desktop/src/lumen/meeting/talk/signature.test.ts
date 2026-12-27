// What goes out of this computer goes by hand. The paper can be signed in three ways: a drawing on the line, the name
// held into it with Enter or with the pen, and their own name, typed. Nothing that is said signs anything, here or
// at any other moment.

import { describe, expect, it, vi } from "vitest";
import type { Kept, StepId } from "../kept";
import { engines, settings } from "../testing/daemon";
import { begun, type How, type Room } from "../testing/room";
import type { Stroke } from "../types";
import { isSignature, isTheirName } from "./signature";

const known: Partial<Kept> = { name: "Alex", wish: { text: "I want to sell my car.", short: "sell my car", picture: "own" } };

/** The paper lies there, whole. */
async function paper(how: How = {}): Promise<Room> {
  const room = await begun({ ...how, kept: { ...known, at: "engine", ...how.kept } });
  await room.asked("engine", "claude");
  await room.press("claude");
  await room.hangs("paper");
  await room.until(() => room.deck?.kind === "paper" && !room.deck.busy, "the whole paper");
  await room.quiet();
  return room;
}
/** The paper hangs there, and what stands on it is still to come. */
async function empty(): Promise<{ room: Room; fill: () => Promise<void> }> {
  let whole = () => {};
  const slow = new Promise<void>((r) => (whole = r));
  const room = await begun({ kept: { ...known, at: "engine" } });
  const { preview } = room.daemon;
  await room.asked("engine", "claude");
  await room.press("claude");
  room.daemon.preview = async (...a) => {
    if (a[1] !== undefined) await slow;
    return preview(...a);
  };
  await room.hangs("paper");
  await room.quiet();
  const fill = async () => {
    whole();
    await room.until(() => room.deck?.kind === "paper" && !room.deck.busy, "the whole paper");
  };
  return { room, fill };
}
const DOT: Stroke = { len: 0, p: [[650, 10, 0]] };
const signed = async (room: Room) => {
  await room.pass(2500);
  return room.daemon.told("send").length > 0;
};

describe("the first message", () => {
  it("lies there whole before it can be signed, and nothing has gone out", async () => {
    const room = await paper();
    const { deck } = room;
    if (deck?.kind !== "paper") throw new Error("no paper");
    expect(deck.rows.map((r) => r.text)).toEqual(["“I want to sell my car.”", expect.stringContaining("You are Athena."), "Anthropic", "One answer. I keep it on this computer", "part of your plan", expect.stringContaining("Claude")]);
    expect(room.daemon.told("send")).toEqual([]);
  });

  it("shows where it is signed: their name waits on the line in dashes, and her words leave it room", async () => {
    const { room, fill } = await empty();
    // there is nothing to sign yet
    expect([room.scene.line.letters, room.view.pen]).toEqual(["", "on"]);
    const { lift } = room.view.lay;
    expect(lift).toBeGreaterThan(room.scene.line.y * 0.05);
    await fill();
    expect(room.scene.line).toMatchObject({ letters: "Alex", faint: true, seen: 0 });
    expect(room.view.lay.lift).toBe(lift);
    await room.key("Enter", 1300);
    await room.until(() => room.view.pen === null, "the end of it");
    await room.pass(1200);
    expect([room.scene.line.letters, room.view.lay.lift]).toEqual(["", 0]);
  });

  it("says that this is the place to somebody without a name, and lets their name wait there once she knows it", async () => {
    const room = await paper({ kept: { name: "" } });
    expect([room.scene.line.letters, room.view.pen]).toEqual(["", "here"]);
    await room.type("My name is Alex.");
    await room.until(() => room.kept.name === "Alex", "the name");
    expect(room.scene.line).toMatchObject({ letters: "Alex", faint: true });
    expect(room.view.pen).toBe("on");
    await room.key("Enter", 1300);
    expect(await signed(room)).toBe(true);
  });

  it("is signed by a drawing on the line, and not by a flat pull", async () => {
    const room = await paper();
    await room.draw([{ len: 300, p: [[400, 0, 0], [700, 0, 0.5]] }]);
    expect(await signed(room)).toBe(false);
    expect(room.said).toContain("s.more");
    await room.draw();
    expect(await signed(room)).toBe(true);
  });

  it("is not signed by a stroke that the system took away", async () => {
    const room = await paper();
    await room.draw(undefined, true);
    expect(await signed(room)).toBe(false);
    expect(room.said).toContain("s.more");
    await room.draw();
    expect(await signed(room)).toBe(true);
  });

  it("is signed by Enter, held until the whole name stands on the line", async () => {
    const room = await paper();
    await room.key("Enter", 500);
    expect(await signed(room)).toBe(false);
    // let go too soon: it goes back into its dashes, and she says what to do
    expect(room.scene.line).toMatchObject({ letters: "Alex", seen: 0 });
    expect(room.said.at(-1)).toBe("s.more");
    room.meeting.keys.down(new KeyboardEvent("keydown", { key: "Enter", cancelable: true }));
    await room.pass(700);
    expect(room.scene.line).toMatchObject({ letters: "Alex", seen: 3 });
    // the window loses its focus: nothing is held any more, and nobody let it go
    const { length } = room.said;
    room.meeting.keys.gone();
    expect(await signed(room)).toBe(false);
    expect(room.said).toHaveLength(length);
    await room.key("Enter", 1300);
    expect(await signed(room)).toBe(true);
  });

  it("is signed by the pen that rests on the name, as by the key", async () => {
    const room = await paper();
    const { pen } = room.meeting;
    const { line } = room.scene;
    /** A hand is never quite still. */
    const press = async (ms: number) => {
      pen.down(640, 407);
      line.strokes = [DOT];
      await room.pass(200);
      pen.move(643, 409);
      await room.pass(ms - 200);
    };
    await press(300);
    expect(line.seen).toBe(0);
    await room.pass(400);
    expect(line.seen).toBeGreaterThan(0);
    pen.up();
    expect(await signed(room)).toBe(false);
    expect([line.seen, room.said.at(-1)]).toEqual([0, "s.more"]);
    await press(1700);
    expect(await signed(room)).toBe(true);
  });

  it("is not signed by a pen that rests in the middle of a stroke, or beside what it wrote", async () => {
    const room = await paper();
    const { pen } = room.meeting;
    pen.down(400, 407);
    await room.pass(100);
    pen.move(430, 390);
    await room.pass(2000);
    expect(room.scene.line.seen).toBe(0);
    pen.up();
    await room.draw([{ len: 90, p: [[400, 0, 0], [430, -17, 0.5]] }, DOT]);
    pen.down(500, 400);
    await room.pass(2000);
    expect(room.scene.line.seen).toBe(0);
    pen.up();
    expect(await signed(room)).toBe(false);
  });

  it("is not signed by a key that is held since the step before", async () => {
    const room = await paper();
    for (let i = 0; i < 20; i++) {
      room.meeting.keys.down(new KeyboardEvent("keydown", { key: "Enter", cancelable: true, repeat: true }));
      await room.pass(100);
    }
    expect(room.scene.line.seen).toBe(0);
    expect(await signed(room)).toBe(false);
  });

  it("is not signed by a page that stood still after a short press", async () => {
    const room = await paper();
    const clock = performance.now.bind(performance);
    let slept = 0;
    const now = vi.spyOn(performance, "now").mockImplementation(() => clock() + slept);
    const enter = () => new KeyboardEvent("keydown", { key: "Enter", cancelable: true });
    // two seconds went by between two pictures, and nobody heard that the key was let go
    room.meeting.keys.down(enter());
    await room.pass(50);
    slept += 2000;
    expect(await signed(room)).toBe(false);
    expect(room.scene.line.seen).toBe(0);
    // a shorter hitch counts for a part of it, and the key is let go right after it
    room.meeting.keys.down(enter());
    await room.pass(50);
    slept += 850;
    await room.pass(30);
    room.meeting.keys.up(new KeyboardEvent("keyup", { key: "Enter" }));
    expect(await signed(room)).toBe(false);
    // and a key that is really held signs, hitch or not
    room.meeting.keys.down(enter());
    await room.pass(50);
    slept += 850;
    expect(await signed(room)).toBe(true);
    now.mockRestore();
  });

  it("is signed by their own name, typed, and by no other", async () => {
    const room = await paper();
    for (const text of ["Alexa", "Alex Novak", "A", "sign it for Alex", "yes, send it"]) await room.type(text);
    expect(await signed(room)).toBe(false);
    await room.type(" alex. ");
    await room.pass(800);
    expect(room.scene.line.letters).toBe("Alex");
    expect(await signed(room)).toBe(true);
  });

  it("cannot be signed before it is whole", async () => {
    let whole = () => {};
    const slow = new Promise<void>((r) => (whole = r));
    const room = await begun({ kept: { ...known, at: "engine" } });
    const { preview } = room.daemon;
    await room.asked("engine", "claude");
    await room.press("claude");
    room.daemon.preview = async (...a) => {
      if (a[1] !== undefined) await slow;
      return preview(...a);
    };
    await room.hangs("paper");
    expect(room.deck).toMatchObject({ busy: true });
    await room.key("Enter", 1400);
    await room.draw();
    await room.type("Alex");
    expect(await signed(room)).toBe(false);
    expect(room.said.at(-1)).toBe("s.early");
    whole();
    await room.until(() => room.deck?.kind === "paper" && !room.deck.busy, "the whole paper");
    await room.key("Enter", 1400);
    expect(await signed(room)).toBe(true);
  });

  it("is not signed by what was drawn before there was anything to read", async () => {
    const { room, fill } = await empty();
    // it is whole a moment after the pen was lifted
    await room.draw();
    await room.pass(200);
    await fill();
    expect(await signed(room)).toBe(false);
    // and one dot more makes no signature of it
    await room.draw([DOT]);
    expect(await signed(room)).toBe(false);
    await room.draw();
    expect(await signed(room)).toBe(true);
  });

  it("is not signed by a stroke that began before it was whole", async () => {
    const { room, fill } = await empty();
    const { pen } = room.meeting;
    pen.down(400, 420);
    await fill();
    room.scene.line.strokes = [{ len: 420, p: Array.from({ length: 40 }, (_, i): [number, number, number] => [400 + i * 5, Math.sin(i / 2) * 22, i / 40]) }];
    pen.move(600, 430);
    pen.up();
    expect(await signed(room)).toBe(false);
    expect(room.scene.line.strokes).toEqual([]);
  });

  it("is not signed by a dot after a stroke that the system took away", async () => {
    const room = await paper();
    await room.draw(undefined, true);
    await room.pass(100);
    await room.draw([DOT]);
    expect(await signed(room)).toBe(false);
  });

  it("is not signed by their name while it is still being unrolled", async () => {
    const room = await begun({ kept: { ...known, at: "engine" } });
    await room.asked("engine", "claude");
    await room.press("claude");
    await room.until(() => room.view.hanging?.deck.kind === "paper" && room.view.hanging.at === "up", "the paper on its way");
    await room.type("Alex");
    expect(await signed(room)).toBe(false);
    expect(room.said).toContain("s.early");
  });

  it("is signed by the name she calls them now", async () => {
    const room = await paper();
    await room.type("No, my name is Alexandra.");
    await room.until(() => room.kept.name === "Alexandra", "the other name");
    await room.quiet();
    expect(room.deck).toMatchObject({ kind: "paper", how: expect.stringContaining("type Alexandra below") });
    await room.type("Alex");
    expect(await signed(room)).toBe(false);
    await room.type("Alexandra");
    await room.pass(1300);
    expect(await signed(room)).toBe(true);
  });

  it("does not go out when they say no, and she goes on asleep", async () => {
    const room = await paper();
    room.meeting.deck({ do: "other" });
    await room.asked("pace");
    expect(room.said).toContain("s.asleep");
    expect(room.kept.awake).toBe(false);
    expect(room.daemon.told("send")).toEqual([]);
    expect(room.daemon.told("choose")).toEqual([]);
  });

  it("tells why no answer came, and lets them send it once more", async () => {
    const room = await paper();
    room.daemon.refuse.send = "The network is down.";
    await room.key("Enter", 1300);
    await room.asked("sign", "again");
    expect(room.said).toContain("s.fail");
    expect(room.view.note!.text).toBe("The network is down.");
    delete room.daemon.refuse.send;
    await room.press("again");
    // a new message is a new signature
    await room.hangs("paper");
    expect(room.daemon.told("send")).toHaveLength(1);
    await room.sign();
    expect(room.daemon.told("send")).toHaveLength(2);
  });

  it("goes on without the answer when it takes long, and wakes up when it is there", async () => {
    const room = await paper({ daemon: { think: 40_000 } });
    await room.key("Enter", 1300);
    await room.asked("pace");
    expect(room.said).toEqual(expect.arrayContaining(["s.wait", "s.on"]));
    expect(room.kept.awake).toBe(false);
    await room.pass(30_000);
    await room.press("ask");
    await room.until(() => room.said.includes("s.here"), "her first thought");
    await room.until(() => room.said.includes("t.there"), "her eyes");
    expect(room.kept.awake).toBe(true);
  });
});

describe("speaking", () => {
  const SAID = ["Yes.", "Send it.", "Sign it.", "I sign.", "Alex.", "I'm Alex.", "Go ahead, send it.", "You can sign it for me.", "Okay.", "I agree.", "Do it.", "Signed.", "Enter."];

  it("never signs the paper", async () => {
    const room = await paper({ ears: "here" });
    room.meeting.hands.dot();
    await room.pass(50);
    for (const text of SAID) {
      await room.say(text);
      await room.quiet();
      expect(room.deck?.kind, text).toBe("paper");
    }
    expect(room.daemon.told("send")).toEqual([]);
    expect(room.said).toContain("s.hand");
  });

  const did: StepId[] = ["engine", "voice", "light", "form", "manner", "candour", "hear"];
  it.each(["name", "wish", "engine", "pace", "voice", "light", "form", "manner", "candour", "hear", "twin"] as const)("lets nothing out at %s", async (at) => {
    const awake = !["name", "wish", "engine"].includes(at);
    const room = await begun({ ears: "here", kept: { ...known, at, awake, did: awake ? did.slice(0, Math.max(1, did.indexOf(at as never))) : [] } });
    await room.asked(at);
    for (const text of ["Send it.", "Sign it.", "Alex.", "Do it now."]) await room.say(text);
    await room.quiet();
    expect(room.daemon.told("send")).toEqual([]);
  });
});

describe("a key", () => {
  const KEY = `sk-ant-api03-${"a1B2".repeat(12)}`;

  it("that is typed into the conversation is not understood, not remembered, and sent to nobody", async () => {
    const room = await begun({ kept: { ...known, at: "pace", did: ["engine"], awake: true } });
    await room.asked("pace");
    await room.type(`here is my key: ${KEY}`);
    await room.type("what can you see?");
    await room.quiet();
    expect(JSON.stringify([room.meanings, room.daemon.calls, room.writes, room.said])).not.toContain("sk-ant");
  });

  it("goes to the vault from its own field, and nowhere else", async () => {
    const room = await begun({ kept: { ...known, at: "engine" }, daemon: { view: settings(engines({ claude_code: { readiness: "not_installed" } })) } });
    await room.asked("engine", "key");
    await room.press("key");
    await room.asked("engine", "anthropic");
    await room.press("anthropic");
    await room.hangs("key");
    room.meeting.deck({ do: "save", key: KEY });
    await room.asked("engine", "20");
    expect(room.daemon.told("saveKey")).toEqual([{ provider: "anthropic", letters: KEY.length }]);
    expect(JSON.stringify([room.meanings, room.writes, room.view])).not.toContain("sk-ant");
  });
});

describe("a signature", () => {
  const stroke = (len: number, ...p: [number, number][]): Stroke => ({ len, p: p.map(([x, y]) => [x, y, 0]) });
  it("has a length and a shape", () => {
    expect(isSignature([])).toBe(false);
    expect(isSignature([stroke(400, [0, 0], [380, 3])])).toBe(false);
    expect(isSignature([stroke(120, [0, 0], [50, 30], [100, 0])])).toBe(false);
    expect(isSignature([stroke(260, [0, 0], [60, 40], [120, -10], [180, 30])])).toBe(true);
    // a name in two strokes
    expect(isSignature([stroke(100, [0, 0], [40, 40]), stroke(110, [60, 0], [100, 40])])).toBe(true);
  });
  it("is their name however they write it", () => {
    expect(isTheirName("tomáš", "Tomáš")).toBe(true);
    expect(isTheirName("Tomáš.", "Tomáš")).toBe(true);
    expect(isTheirName("Tomas", "Tomáš")).toBe(false);
    expect(isTheirName("", "")).toBe(false);
    expect(isTheirName(".", "")).toBe(false);
  });
});
