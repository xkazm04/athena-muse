// How she says things: her words come up as they are heard, she can be spoken over, and where there is no voice for a
// line, or none in this language, she writes it.

import { describe, expect, it } from "vitest";
import { setLocale } from "../../locale/t";
import { begun, meet, type How, type Room } from "../testing/room";
import type { Kept } from "../kept";
import { dayLine } from "./first";
import { hello } from "./opening";
import { sentenceAt, wordsOf } from "./speak";

const known: Partial<Kept> = { name: "Alex", awake: true, did: ["engine", "voice"], at: "light" };
const lit = (room: Room) => room.view.caption!.lit;

describe("her words", () => {
  it("come up one by one, and the cards open on the word that names them", async () => {
    const room = await begun({ kept: known });
    await room.until(() => room.words.includes("in what light?"), "her question");
    expect(room.view.hanging!.at).toBe("up");
    const { words } = room.view.caption!;
    const named = words.indexOf("Night,");
    await room.until(() => lit(room) > 0, "her first word");
    while (lit(room) <= named) {
      expect(room.view.hanging!.at).toBe("up");
      await room.pass(25);
    }
    expect(room.view.hanging!.at).toBe("down");
  });

  it("stand there at once when somebody answers before she has finished", async () => {
    const room = await begun({ kept: known });
    await room.until(() => room.words.includes("in what light?") && lit(room) > 1, "her question");
    await room.type("night");
    await room.asked("form");
    expect(room.kept.did).toContain("light");
  });

  it("are cut off by Space, and she does not begin again", async () => {
    const room = await begun({ kept: known });
    await room.asked("light");
    await room.type("can I change this later?");
    await room.pass(400);
    expect(room.sound.busy).toBe(true);
    await room.key(" ");
    expect(room.sound.busy).toBe(false);
    expect(lit(room)).toBe(room.view.caption!.words.length);
  });

  it("can be asked for again", async () => {
    const room = await begun({ kept: known });
    await room.asked("light");
    await room.type("can I change this later?");
    await room.quiet();
    await room.type("say that again");
    expect(room.words).toBe("And in what light? Night, dusk or day. Or I follow your clock.");
  });

  it("are written when nobody recorded them, one after the other, and nothing is claimed to be a voice", async () => {
    const room = await begun({ kept: known, recorded: false });
    await room.until(() => room.words.includes("in what light?"), "her question");
    expect(room.sound.busy).toBe(false);
    expect(lit(room)).toBeLessThan(5);
    await room.asked("light");
    await room.quiet();
    expect(lit(room)).toBe(room.view.caption!.words.length);
  });

  it("are never others than the ones that are heard: a line that was changed is written until it is recorded again", async () => {
    const room = await begun({ kept: known, stale: ["l.q"] });
    await room.until(() => room.words.includes("in what light?") && lit(room) > 3, "her question");
    expect(room.sound.busy).toBe(false);
    await room.asked("light");
    // the next one is heard again
    await room.type("can I change this later?");
    await room.pass(400);
    expect(room.sound.busy).toBe(true);
  });

  it("are written in a language her recordings are not in", async () => {
    setLocale("ar");
    try {
      const room = await begun({ kept: known, spoken: false });
      await room.asked("light");
      expect(room.words).toMatch(/[؀-ۿ]/);
      expect(room.sound.progress()).toBeNull();
      await room.quiet();
      await room.type("ليل");
      await room.asked("form");
    } finally {
      setLocale("en");
    }
  });

  it("carry their marks nowhere", () => {
    expect(wordsOf("I can  hear you. ^Your voice, ^here.")).toEqual({ words: ["I", "can", "hear", "you.", "Your", "voice,", "here."], cues: [4, 6] });
  });
});

describe("somebody speaks over her", () => {
  const ears: How = { ears: "here", kept: { ...known, awake: false, did: [], at: "name" } };

  /** She is in the middle of a sentence that is no question. */
  async function telling(): Promise<Room> {
    const room = await begun(ears);
    room.meeting.hands.dot();
    await room.asked("name");
    await room.type("later");
    await room.until(() => room.said.at(-1) === "in.mind.l" && lit(room) > 2, "a longer sentence");
    return room;
  }
  const over = (room: Room, part: number) => {
    room.live.emit("start");
    room.live.emit("interrupted", { id: "in.mind.l", heard: "", rest: "", part, more: part < 1, ms: 200 });
    room.sound.cut();
  };

  it("and she says it once more when little of it was heard", async () => {
    const room = await telling();
    over(room, 0.2);
    await room.say("hm, wait");
    await room.until(() => room.said.filter((x) => x === "in.mind.l").length === 2, "the same once more");
  });

  it("and goes on when most of it was heard", async () => {
    const room = await telling();
    over(room, 0.8);
    room.live.emit("lost", false);
    await room.asked("engine", "claude");
    expect(room.said.filter((x) => x === "in.mind.l")).toHaveLength(1);
  });

  it("and does not go back to it when it was long enough for them", async () => {
    const room = await telling();
    over(room, 0.2);
    await room.say("I know, next");
    await room.asked("engine", "claude");
    expect(room.said.filter((x) => x === "in.mind.l")).toHaveLength(1);
  });

  it("and says the rest when they tell her to go on", async () => {
    const room = await telling();
    over(room, 0.2);
    await room.say("Go on.");
    await room.asked("engine", "claude");
    expect(room.said.filter((x) => x === "in.mind.l")).toHaveLength(2);
  });

  describe("while a question is open", () => {
    /** She is answering something they asked, and has said this much of it. */
    async function answering(part: number, heard = ""): Promise<Room> {
      const room = await begun({ ears: "here", kept: known });
      room.meeting.hands.dot();
      await room.asked("light");
      await room.quiet();
      await room.say("can I change this later?");
      await room.until(() => room.said.at(-1) === "a.change" && lit(room) > 1, "her answer");
      room.live.emit("start");
      room.live.emit("interrupted", { id: "a.change", heard, rest: "", part, more: false, ms: 200 });
      room.sound.cut();
      return room;
    }
    const times = (room: Room, line: string) => room.said.filter((x) => x === line).length;

    it("and a word to go on brings it back, also after a moment they asked for", async () => {
      const room = await answering(0.3);
      await room.say("Hold on a second.");
      expect(room.said.at(-1)).toBe("g.wait");
      await room.pass(4000);
      await room.say("Go on.");
      expect(room.said.at(-1)).toBe("a.change");
      expect(times(room, "a.change")).toBe(2);
      await room.quiet();
      expect(room.words).toContain("in what light?");
    });

    it("and with nothing left to say she asks her question again: she did hear them", async () => {
      const room = await answering(0.9);
      await room.say("Hold on a second.");
      await room.pass(4000);
      const asked = times(room, "l.q");
      await room.say("Go on.");
      expect(times(room, "a.change")).toBe(1);
      expect(times(room, "l.q")).toBe(asked + 1);
      expect(room.said).not.toContain("g.huh");
      expect(room.kept.did).not.toContain("light");
    });

    it("and what they say instead counts, without the rest", async () => {
      const room = await answering(0.3);
      await room.say("Make it dusk, please.");
      await room.asked("form");
      expect(times(room, "a.change")).toBe(1);
    });
  });

  it("and what was made just now goes on with the sentence she was in", () => {
    const words = "Start with the guest list. It decides the room. Then the food.".split(" ");
    expect([0, 3, 5, 6, 9, 11, 40].map((i) => sentenceAt(words, i))).toEqual([0, 0, 5, 5, 9, 9, 9]);
    expect(sentenceAt("She said \u201cno.\u201d Then she left".split(" "), 4)).toBe(3);
  });

  it("and she waits when they ask for a moment, then goes on by herself", async () => {
    const room = await telling();
    over(room, 0.9);
    await room.say("give me a moment");
    expect(room.said).toContain("g.wait");
    await room.pass(8000);
    expect(room.said).not.toContain("g.go");
    await room.until(() => room.said.includes("g.go"), "her going on");
    await room.asked("engine", "claude");
  });
});

describe("the time of day", () => {
  const day = (h: number, d = 27) => new Date(2026, 11, d, h, 30);
  it("is in her first words", () => {
    expect([0, 4, 5, 11, 12, 16, 17, 22, 23].map((h) => hello(day(h)))).toEqual(["hi.n", "hi.n", "hi.m", "hi.m", "hi.a", "hi.a", "hi.e", "hi.e", "hi.n"]);
  });
  it("is in her first thought, and after midnight it is no new day yet", () => {
    expect([day(9), day(13), day(20), day(2, 28)].map(dayLine)).toEqual(["t.0.m", "t.0.a", "t.0.e", "t.n"]);
    expect(dayLine(day(5, 28))).toBe("t.1.m");
  });
});

describe("before the first touch", () => {
  it("nothing sounds and nothing is said, however long it takes", async () => {
    const room = await meet();
    await room.pass(60_000);
    expect(room.said).toEqual([]);
    expect(room.view).toMatchObject({ mode: "sleep", hint: "first", foot: null });
    expect(room.daemon.calls).toEqual([]);
    expect(room.scene.stage.form).toBe("flock");
  });

  it("begins with a key, too, and with less movement when that was asked for", async () => {
    const room = await meet({ calm: true });
    await room.key(" ");
    await room.asked("name");
    expect(room.said).toEqual(["hi.e", "n.name"]);
  });
});
