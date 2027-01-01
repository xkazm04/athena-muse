// What goes out of this computer goes by hand: one thing is held until it is full, with the pointer, Enter or Space.
// Nothing that is said or typed signs anything, here or at any other moment.

import { describe, expect, it, vi } from "vitest";
import { t } from "../../locale/t";
import type { Kept, StepId } from "../kept";
import { engines, settings } from "../testing/daemon";
import { begun, type How, type Room } from "../testing/room";

const known: Partial<Kept> = { name: "Alex" };

/** The paper lies there, whole. */
async function paper(how: How = {}): Promise<Room> {
  const room = await begun({ ...how, kept: { ...known, at: "engine", ...how.kept } });
  await room.asked("engine", "claude");
  await room.mind("claude");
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
  await room.mind("claude");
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
/** How full it is, told as it is told to the page. */
const full = (room: Room) => {
  const told: number[] = [];
  room.meeting.seal.watch((share) => told.push(share));
  return told;
};
const enter = (more: KeyboardEventInit = {}) => new KeyboardEvent("keydown", { key: "Enter", cancelable: true, ...more });
const signed = async (room: Room) => {
  await room.pass(2500);
  return room.daemon.told("send").length > 0;
};

describe("the first message", () => {
  it("lies there whole before it can be signed, and nothing has gone out", async () => {
    const room = await paper();
    const { deck } = room;
    if (deck?.kind !== "paper") throw new Error("no paper");
    expect(deck.rows.map((r) => r.text)).toEqual([`“${t("meet.paper.wake")}”`, expect.stringContaining("You are Athena."), "Anthropic", "One answer. I keep it on this computer", "part of your plan", expect.stringContaining("Claude")]);
    expect(room.daemon.told("send")).toEqual([]);
  });

  it("says whose name it is, to whom it goes, the message, and where and for how much, before it is whole", async () => {
    const { room, fill } = await empty();
    expect(room.deck).toMatchObject({ engine: "Claude", mark: "claude", name: "Alex", words: t("meet.paper.wake"), says: [], rows: [], busy: true });
    await fill();
    expect(room.deck).toMatchObject({ says: ["Anthropic", "part of your plan"] });
  });

  it.each([
    ["Enter", (room: Room, ms: number) => room.key("Enter", ms)],
    ["the pointer", (room: Room, ms: number) => room.hold(ms)],
  ])("is signed by %s, held until it is full", async (_, hold) => {
    const room = await paper();
    const told = full(room);
    await hold(room, 500);
    expect(await signed(room)).toBe(false);
    // let go too soon: it empties, and she says what to do
    expect(told.at(-1)).toBe(0);
    expect(Math.max(...told)).toBeGreaterThan(0.3);
    expect(room.said.at(-1)).toBe("s.more");
    await hold(room, 1300);
    expect(told.at(-1)).toBe(1);
    expect(await signed(room)).toBe(true);
  });

  it("is signed by Space only on what is held, and Space stops her anywhere else", async () => {
    const room = await paper();
    await room.key(" ", 1400);
    expect(await signed(room)).toBe(false);
    const held = document.body.appendChild(document.createElement("button"));
    held.dataset.hold = "";
    held.focus();
    // its own click would come of it otherwise
    const down = new KeyboardEvent("keydown", { key: " ", cancelable: true });
    room.meeting.keys.down(down);
    room.meeting.keys.up(new KeyboardEvent("keyup", { key: " " }));
    expect(down.defaultPrevented).toBe(true);
    expect(await signed(room)).toBe(false);
    await room.key(" ", 1400, true);
    held.remove();
    expect(await signed(room)).toBe(true);
  });

  it("lets go without a word when nobody let it go", async () => {
    const room = await paper();
    const told = full(room);
    const { length } = room.said;
    room.meeting.keys.down(enter());
    await room.pass(700);
    room.meeting.keys.gone();
    expect(told.at(-1)).toBe(0);
    await room.hold(700, true);
    expect(await signed(room)).toBe(false);
    expect(room.said).toHaveLength(length);
  });

  it("is not signed by a key that is held since the step before", async () => {
    const room = await paper();
    const told = full(room);
    for (let i = 0; i < 20; i++) {
      room.meeting.keys.down(enter({ repeat: true }));
      await room.pass(100);
    }
    expect(told).toEqual([]);
    expect(await signed(room)).toBe(false);
  });

  it("is not signed by a page that stood still after a short press", async () => {
    const room = await paper();
    const told = full(room);
    const clock = performance.now.bind(performance);
    let slept = 0;
    const now = vi.spyOn(performance, "now").mockImplementation(() => clock() + slept);
    // two seconds went by between two pictures, and nobody heard that the key was let go
    room.meeting.keys.down(enter());
    await room.pass(50);
    slept += 2000;
    expect(await signed(room)).toBe(false);
    expect(told.at(-1)).toBe(0);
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

  it("is not signed by anything that is typed, and not by their name", async () => {
    const room = await paper();
    for (const text of ["Alex", "sign it for Alex", "yes, send it"]) await room.type(text);
    expect(await signed(room)).toBe(false);
    expect(room.deck?.kind).toBe("paper");
  });

  it("cannot be signed before it is whole, nor by a hand that came down before that", async () => {
    const { room, fill } = await empty();
    await room.key("Enter", 1400);
    expect(await signed(room)).toBe(false);
    expect(room.said.at(-1)).toBe("s.early");
    room.meeting.seal.press(true);
    await fill();
    expect(await signed(room)).toBe(false);
    room.meeting.seal.press(false);
    await room.key("Enter", 1400);
    expect(await signed(room)).toBe(true);
  });

  it("is not signed while it is still being unrolled", async () => {
    const room = await begun({ kept: { ...known, at: "engine" } });
    await room.asked("engine", "claude");
    await room.mind("claude");
    await room.until(() => room.view.hanging?.deck.kind === "paper" && room.view.hanging.at === "up", "the paper on its way");
    room.meeting.seal.press(true);
    expect(await signed(room)).toBe(false);
  });

  it("can be read whole, and is not signed while it is read", async () => {
    const room = await paper();
    room.meeting.seal.press(true);
    await room.pass(400);
    room.meeting.deck({ do: "read", on: true });
    expect(room.deck).toMatchObject({ whole: true });
    expect(await signed(room)).toBe(false);
    await room.key("Enter", 1400);
    expect(await signed(room)).toBe(false);
    room.meeting.deck({ do: "read", on: false });
    expect(room.deck).not.toHaveProperty("whole");
    await room.key("Enter", 1400);
    expect(await signed(room)).toBe(true);
  });

  it("carries the name she calls them now", async () => {
    const room = await paper({ kept: { name: "" } });
    expect(room.deck).toMatchObject({ name: "" });
    await room.type("My name is Alexandra.");
    await room.until(() => room.kept.name === "Alexandra", "the name");
    expect(room.deck).toMatchObject({ kind: "paper", name: "Alexandra" });
    await room.key("Enter", 1300);
    expect(await signed(room)).toBe(true);
  });

  it("makes room for what stands on the line, as long as it lies there", async () => {
    const room = await paper();
    room.meeting.deck({ do: "room", px: 40 });
    expect(room.view.lay.lift).toBe(40);
    room.meeting.deck({ do: "other" });
    await room.asked("pace");
    expect(room.view.lay.lift).toBe(0);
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
    await room.undrawn();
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
  it.each(["name", "engine", "pace", "voice", "light", "form", "manner", "candour", "hear"] as const)("lets nothing out at %s", async (at) => {
    const awake = !["name", "engine"].includes(at);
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
    await room.asked("engine", "claude");
    room.meeting.deck({ do: "beside", maker: "claude" });
    room.meeting.deck({ do: "save", key: KEY });
    await room.until(() => room.deck?.kind === "makers" && room.deck.go !== "", "Claude");
    expect(room.daemon.told("tryKey")).toEqual([{ provider: "anthropic", letters: KEY.length }]);
    expect(JSON.stringify([room.meanings, room.writes, room.view])).not.toContain("sk-ant");
  });
});
