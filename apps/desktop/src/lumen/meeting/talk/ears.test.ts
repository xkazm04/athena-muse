// Her ears in the meeting: she asks, she never takes; what has to be downloaded for them says its size first; and when
// they cannot be had, writing is all it needs.

import { describe, expect, it } from "vitest";
import { begun, type Room } from "../testing/room";
import type { Kept } from "../kept";

const known: Partial<Kept> = { name: "Alex", wish: { text: "I want to sell my car.", short: "sell my car", picture: "own" }, awake: true, did: ["engine", "voice"], at: "light" };
const card = (room: Room, id: string) => (room.deck?.kind === "cards" ? room.deck.cards.find((c) => c.id === id) : undefined);

describe("her ears", () => {
  it("are asked for, and the microphone opens inside the touch that says yes", async () => {
    const room = await begun({ ears: "here" });
    await room.asked("ears");
    expect(room.live.mic).toBe(false);
    expect(card(room, "yes")!.sub).not.toMatch(/\d/);
    room.meeting.press("yes");
    // the browser gives it only there
    expect(room.live.mic).toBe(true);
    await room.asked("name");
    expect(room.said).toContain("ear.ok");
    expect(room.view.ears.at).toBe("open");
  });

  it("come as a download whose size stands on the card, and only when they said yes", async () => {
    const room = await begun({ ears: "away" });
    await room.asked("ears");
    expect(card(room, "yes")!.sub).toContain("92");
    expect(room.daemon.told("installLive")).toEqual([]);
    await room.press("yes");
    await room.asked("name");
    expect(room.daemon.told("installLive")).toEqual([{ part: "ears", size_mb: 92 }]);
    // she introduces herself meanwhile, and says how far they are
    expect(room.said).toEqual(expect.arrayContaining(["ear.yes", "in.ai"]));
    const { live_ } = room.daemon;
    room.daemon.tellLive({ ...live_, ears: { ...live_.ears, state: "installing", progress: 40 } });
    expect(room.view.ears).toEqual({ at: "coming", percent: 40 });
    room.daemon.tellLive({ ...live_, ears: { ...live_.ears, state: "ready" } });
    await room.pass(50);
    expect(room.view.ears.at).toBe("open");
    // she is still at the name: that they are here stands in the field
    await room.quiet();
    expect(room.said).not.toContain("ear.ready");
  });

  it("bring her quick voice with them, and the card names the size of both", async () => {
    const room = await begun({ ears: "away" });
    room.daemon.tellLive({ ...room.daemon.live_, voice: { ...room.daemon.live_.voice, offered: true } });
    await room.asked("ears");
    expect(card(room, "yes")!.sub).toContain("176");
    await room.press("yes");
    await room.asked("name");
    expect(room.daemon.told("installLive")).toEqual([
      { part: "ears", size_mb: 92 },
      { part: "voice", size_mb: 84 },
    ]);
  });

  it("come alone on a computer too small for both", async () => {
    Object.defineProperty(navigator, "deviceMemory", { value: 4, configurable: true });
    try {
      const room = await begun({ ears: "away" });
      room.daemon.tellLive({ ...room.daemon.live_, voice: { ...room.daemon.live_.voice, offered: true } });
      await room.asked("ears");
      expect(card(room, "yes")!.sub).toContain("92");
      await room.press("yes");
      await room.asked("name");
      expect(room.daemon.told("installLive")).toEqual([{ part: "ears", size_mb: 92 }]);
    } finally {
      Reflect.deleteProperty(navigator, "deviceMemory");
    }
  });

  it("are a question with a size in it whenever they are not here yet, whoever asks for them", async () => {
    const room = await begun({ ears: "away", kept: known });
    await room.asked("light");
    const nothing = () => {
      expect(room.live.mic).toBe(false);
      expect(room.daemon.told("installLive")).toEqual([]);
    };
    // the dot at the top, and then no
    room.meeting.hands.dot();
    await room.asked("ears");
    nothing();
    expect(card(room, "yes")!.sub).toContain("92");
    await room.press("no");
    await room.asked("light");
    nothing();
    // a sentence, and then no
    await room.type("Can we talk?");
    await room.asked("ears");
    nothing();
    await room.type("I'd rather type.");
    await room.asked("light");
    nothing();
    // the dot a second time is the yes to what she asks, inside the touch
    room.meeting.hands.dot();
    await room.asked("ears");
    nothing();
    room.meeting.hands.dot();
    expect(room.live.mic).toBe(true);
    await room.asked("light");
    expect(room.daemon.told("installLive")).toEqual([{ part: "ears", size_mb: 92 }]);
    expect(room.said).toContain("ear.yes");
  });

  it("are asked about in the middle of the introduction, and she goes on with it", async () => {
    const room = await begun({ ears: "away" });
    await room.asked("ears");
    await room.press("no");
    await room.asked("name");
    room.meeting.hands.dot();
    await room.asked("ears");
    expect(room.view).toMatchObject({ mode: "intro", big: true });
    await room.press("yes");
    await room.asked("name");
    expect(room.view).toMatchObject({ mode: "intro", ears: { at: "coming" } });
  });

  it("are not opened, and nothing is fetched, on a page in a language they do not know", async () => {
    const room = await begun({ ears: "away", spoken: false, kept: known });
    await room.asked("light");
    for (const words of ["Listen to me.", "\u0627\u0633\u062a\u0645\u0639\u064a"]) {
      await room.type(words);
      await room.quiet();
      expect(room.said.at(-1)).toBe("a.language");
    }
    expect(room.live.mic).toBe(false);
    expect(room.daemon.told("installLive")).toEqual([]);
  });

  it("stay closed when they change their mind while the computer is still asking", async () => {
    const room = await begun({ ears: "here", kept: known });
    await room.asked("light");
    const { open } = room.live;
    let allow = () => {};
    room.live.open = async () => {
      await new Promise<void>((r) => (allow = r));
      await open();
    };
    room.meeting.hands.dot();
    await room.pass(50);
    expect(room.view.ears.at).toBe("coming");
    room.meeting.hands.dot();
    expect(room.view.ears.at).toBe("off");
    allow();
    await room.pass(50);
    expect(room.live.mic).toBe(false);
    expect(room.view.ears.at).toBe("off");
    await room.quiet();
    expect(room.said).not.toContain("g.mic.on");
    expect(room.said).not.toContain("ear.fail");
  });

  it("close at once when they would rather write from now on", async () => {
    const at = { ...known, did: ["engine", "voice", "light", "form", "manner", "candour"], at: "hear" } as Partial<Kept>;
    const room = await begun({ ears: "here", kept: at });
    room.meeting.hands.dot();
    await room.asked("hear");
    expect(room.live.mic).toBe(true);
    await room.say("Only text, please.");
    await room.until(() => room.kept.did.includes("hear"), "their choice");
    expect(room.live.mic).toBe(false);
    expect(room.view.ears.at).toBe("off");
    // said in passing it is the same
    const other = await begun({ ears: "here", kept: known });
    other.meeting.hands.dot();
    await other.asked("light");
    await other.say("Only text from now on.");
    await other.until(() => other.kept.did.includes("hear"), "their choice");
    expect(other.live.mic).toBe(false);
  });

  it("that arrive in the middle of the talk are told once, when nobody is speaking", async () => {
    const room = await begun({ ears: "away", kept: known });
    room.meeting.hands.dot();
    await room.asked("ears");
    await room.press("yes");
    await room.asked("light");
    const { live_ } = room.daemon;
    room.daemon.tellLive({ ...live_, ears: { ...live_.ears, state: "ready" } });
    await room.until(() => room.said.includes("ear.ready"), "her word for it");
    await room.until(() => room.words.includes("in what light?"), "her question");
    room.meeting.hands.dot();
    await room.pass(50);
    room.meeting.hands.dot();
    await room.quiet();
    expect(room.said.filter((x) => x === "ear.ready")).toHaveLength(1);
  });

  it("are not asked for where they cannot work", async () => {
    const room = await begun();
    await room.asked("name");
    expect(room.said).not.toContain("m.ear");
    expect(room.view.ears.at).toBe("never");
  });

  it("are not there when the browser or the person says no, and typing goes on", async () => {
    const room = await begun({ ears: "here" });
    room.live.refused = true;
    await room.asked("ears");
    await room.press("yes");
    await room.asked("name");
    expect(room.said).toContain("ear.fail");
    await room.type("Alex");
    await room.asked("wish");
  });

  it("that did not arrive are given up, once and in plain words", async () => {
    const room = await begun({ ears: "away", kept: known });
    room.meeting.hands.dot();
    await room.asked("ears");
    await room.press("yes");
    await room.asked("light");
    const { live_ } = room.daemon;
    room.daemon.tellLive({ ...live_, ears: { ...live_.ears, state: "broken" } });
    await room.until(() => room.said.includes("ear.lost"), "her words for it");
    expect(room.live.mic).toBe(false);
    expect(room.view.ears.at).toBe("never");
  });

  it("close with one touch, or with a word", async () => {
    const room = await begun({ ears: "here", kept: known });
    room.meeting.hands.dot();
    await room.asked("light");
    expect(room.live.mic).toBe(true);
    await room.say("Stop listening.");
    expect(room.live.mic).toBe(false);
    expect(room.said.at(-1)).toBe("g.mic.off");
    await room.quiet();
    room.meeting.hands.dot();
    await room.pass(50);
    expect(room.live.mic).toBe(true);
    expect(room.said.at(-1)).toBe("g.mic.on");
  });

  it("do not guess: twice nothing, and she says that she did not catch it", async () => {
    const room = await begun({ ears: "here", kept: known });
    room.meeting.hands.dot();
    await room.asked("light");
    await room.quiet();
    for (let i = 0; i < 2; i++) {
      room.live.emit("lost", true);
      await room.pass(50);
    }
    expect(room.said.at(-1)).toBe("g.huh");
    expect(room.kept.did).not.toContain("light");
  });

  it("raise the card that is meant while it is still being said, and choose nothing yet", async () => {
    const room = await begun({ ears: "here", kept: known });
    room.meeting.hands.dot();
    await room.asked("light");
    room.live.emit("words", "daylight", false, 0.8);
    await room.pass(900);
    expect(room.view.hanging!.near).toBe("day");
    expect(room.view.light).toBe("day");
    room.live.emit("lost", false);
    await room.pass(900);
    expect(room.view.hanging!.near).toBeNull();
    expect(room.view.light).toBe("night");
    expect(room.kept.did).not.toContain("light");
  });

  it("do not work in a language they do not know", async () => {
    const room = await begun({ ears: "here", spoken: false });
    await room.asked("name");
    expect(room.view.ears.at).toBe("never");
  });
});
