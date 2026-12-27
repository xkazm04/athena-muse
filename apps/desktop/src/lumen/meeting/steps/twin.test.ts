// The twin: learned from messages the person wrote, shown as habits that stand in their own words, and tried on one
// message that is made up. Nothing goes out here.

import { describe, expect, it } from "vitest";
import type { Piece, TwinDetail } from "../../../lib/contract";
import type { Kept } from "../kept";
import { settings } from "../testing/daemon";
import { begun, type How, type Room } from "../testing/room";
import { cut, habitsOf } from "./twin";

const did: Kept["did"] = ["engine", "voice", "light", "form", "manner", "candour", "hear"];
const at = (how: How = {}): How => ({
  ...how,
  kept: { name: "Alex", wish: { text: "I want to sell my car.", short: "sell my car", picture: "own" }, awake: true, at: "twin", did, ...how.kept },
  daemon: { view: { ...settings(), engine: "claude_code" }, ...how.daemon },
});
const last = (room: Room) => room.said.at(-1);
const TEXTS = ["Quick one, are we still on? Cheers", "Sounds good, see you at six. Cheers", "I'll be late, sorry."];
const page = (room: Room) => {
  if (room.deck?.kind !== "twin") throw new Error(`no page of the twin: ${room.deck?.kind}`);
  return room.deck.page;
};
/** They have pasted three messages, and she has read them. */
async function read(how: How = {}): Promise<Room> {
  const room = await begun(at(how));
  await room.asked("twin", "paste");
  await room.press("paste");
  await room.hangs("twin");
  room.meeting.deck({ do: "texts", texts: TEXTS });
  await room.until(() => last(room) === "w.you", "what she found");
  await room.pass(2000);
  return room;
}

describe("the twin", () => {
  it("is learned from pasted messages, and every habit stands in their own words", async () => {
    const room = await read();
    expect(room.daemon.told("paste")).toEqual(TEXTS);
    expect(room.daemon.told("learn")).toEqual([["s1", "s2", "s3"]]);
    const p = page(room);
    if (p.at !== "read") throw new Error(p.at);
    expect(p.habits.map((h) => [h.title, h.seen, h.on, h.lit])).toEqual([
      ["Ends with cheers", "In 2 of 3", true, true],
      ["Opens with a quick one", "In 1 of 3", true, true],
    ]);
    expect(p.items[0]!.parts).toEqual([
      { text: "Quick one", habit: "p_quick" },
      { text: ", are we still on? ", habit: "" },
      { text: "Cheers", habit: "p_cheers" },
    ]);
    // the head is made of the same words
    expect(room.scene.twin.lines[2]!.map((x) => x.t).join("")).toBe("I'll be late, sorry. ");
  });

  it("keeps only what they say is true, shows one draft, and sends nothing", async () => {
    const room = await read();
    await room.type("the quick one is not me");
    room.meeting.deck({ do: "habit", id: "p_quick" });
    await room.pass(100);
    const p = page(room);
    const on = p.at === "read" ? p.habits.filter((h) => h.on).map((h) => h.id) : [];
    expect(on).toEqual(["p_cheers"]);
    room.meeting.deck({ do: "keep" });
    await room.until(() => last(room) === "d.q", "the draft");
    expect(room.daemon.told("dropHabits")).toEqual([["p_quick"]]);
    expect(room.daemon.told("keepHabits")).toEqual([["p_cheers"]]);
    expect(page(room)).toMatchObject({ at: "draft", asks: "Are you joining on Friday?", draft: "Quick one: yes, count me in. Cheers" });
    await room.type("a bit shorter");
    await room.until(() => last(room) === "d.short", "the shorter one");
    expect(room.daemon.told("dial")).toEqual([{ length: 2, detail: 2 }]);
    await room.press("yes");
    room.meeting.deck({ do: "keep" });
    await room.until(() => room.said.includes("d.limit"), "what it may not do");
    expect(room.kept.did).toContain("twin");
    expect(room.view.labels.twin.at).toBe("set");
    expect(room.daemon.told("send")).toEqual([]);
  });

  it("does not take a remark about a habit for a verdict", async () => {
    const room = await read();
    await room.type("tell me about the quick one");
    await room.pass(200);
    const p = page(room);
    expect(p.at === "read" && p.habits.every((h) => h.on)).toBe(true);
  });

  it("is nobody when no habit is true", async () => {
    const room = await read();
    for (const id of ["p_quick", "p_cheers"]) room.meeting.deck({ do: "habit", id });
    room.meeting.deck({ do: "keep" });
    await room.until(() => room.said.includes("r.none"), "her words for it");
    expect(room.kept.later).toEqual(["twin"]);
    expect(room.daemon.told("keepHabits")).toEqual([]);
  });

  it("keeps what was pasted when her mind does not answer, and says why", async () => {
    const room = await begun(at({ daemon: { refuse: { learn: "Your plan is used up." } } }));
    await room.asked("twin", "paste");
    await room.press("paste");
    await room.hangs("twin");
    room.meeting.deck({ do: "texts", texts: TEXTS });
    await room.until(() => last(room) === "w.fail", "her words for it");
    expect(room.view.note!.text).toBe("Your plan is used up.");
    await room.hangs("twin");
    expect(page(room)).toMatchObject({ at: "paste", texts: TEXTS, problem: "Your plan is used up." });
    // the same three again: none of them is handed over a second time
    room.daemon.refuse.learn = undefined;
    room.meeting.deck({ do: "texts", texts: TEXTS });
    await room.until(() => last(room) === "w.you", "what she found");
    expect(room.daemon.told("paste")).toHaveLength(3);
  });

  it("takes a message that is written into her own line, and leaves a remark alone", async () => {
    const room = await begun(at());
    await room.asked("twin", "paste");
    await room.press("paste");
    await room.hangs("twin");
    await room.type("Running late, start without me, back at three.");
    // a question in it is a question to somebody else: it goes nowhere before they say that it may be read
    await room.type("Can you send me the keys tomorrow?");
    expect(page(room)).toMatchObject({ at: "paste", texts: ["Running late, start without me, back at three.", "Can you send me the keys tomorrow?"] });
    await room.type("hello");
    expect(last(room)).toBe("g.hello");
    await room.type("the red one");
    expect(last(room)).toBe("g.huh");
    await room.pass(3000);
    expect(room.daemon.told("ask")).toEqual([]);
    // and later on she does not tell her mind about them either
    room.meeting.act("back");
    await room.asked("twin", "paste");
    await room.type("does it cost you anything to dream?");
    await room.until(() => room.daemon.told("ask").length > 0, "a question to her");
    expect(JSON.stringify(room.daemon.told("ask"))).not.toMatch(/keys|three|red one/);
  });

  it("takes one that is pasted into her line at once, whole and with its lines", async () => {
    const room = await begun(at());
    await room.asked("twin", "paste");
    const text = "Hi Mira,\n\nThursday works, I'll bring the slides.";
    expect(room.meeting.hands.pasted(text)).toBe(true);
    await room.until(() => room.deck?.kind === "twin", "the page for it");
    expect(page(room)).toMatchObject({ at: "paste", texts: [text] });
    expect(room.meeting.hands.pasted("Could you send me the keys?\n\n\nSee you all on Sunday then")).toBe(true);
    expect(page(room)).toMatchObject({ texts: [text, "Could you send me the keys?", "See you all on Sunday then"] });
    // a key of a provider is no message, and a word or two are written into the line as anywhere
    expect(room.meeting.hands.pasted("this is my key sk-synthetic-not-a-real-key-0000")).toBe(false);
    expect(room.meeting.hands.pasted("go back")).toBe(false);
    expect(room.daemon.calls.filter((c) => c.what !== "setLook")).toEqual([]);
  });

  it("begins no twin before there is something to learn from", async () => {
    const room = await begun(at());
    await room.asked("twin", "paste");
    await room.press("paste");
    await room.hangs("twin");
    room.meeting.act("later");
    await room.until(() => room.said.includes("g.later"), "her words for it");
    expect(room.daemon.told("makeTwin")).toEqual([]);
    expect(room.kept.later).toEqual(["twin"]);
  });

  it("leaves nothing of a message behind that is taken out after it could not be read", async () => {
    const room = await begun(at({ daemon: { refuse: { learn: "Your plan is used up." } } }));
    await room.asked("twin", "paste");
    await room.press("paste");
    await room.hangs("twin");
    room.meeting.deck({ do: "texts", texts: TEXTS });
    await room.until(() => last(room) === "w.fail", "her words for it");
    await room.until(() => room.deck?.kind === "twin" && last(room) === "w.paste.q", "the page once more");
    // one goes, and the others are read
    room.meeting.deck({ do: "lie", texts: [TEXTS[0]!, TEXTS[2]!] });
    room.daemon.refuse.learn = undefined;
    room.meeting.deck({ do: "texts", texts: [TEXTS[0]!, TEXTS[2]!] });
    await room.until(() => last(room) === "w.you", "what she found");
    expect(room.daemon.told("unpaste")).toEqual(["s2"]);
    expect(room.daemon.told("learn").at(-1)).toEqual(["s1", "s3"]);
  });

  it("leaves nothing of them behind either when all are taken out and they put it off", async () => {
    const room = await begun(at({ daemon: { refuse: { learn: "Your plan is used up." } } }));
    await room.asked("twin", "paste");
    await room.press("paste");
    await room.hangs("twin");
    room.meeting.deck({ do: "texts", texts: TEXTS });
    await room.until(() => last(room) === "w.fail", "her words for it");
    await room.until(() => room.deck?.kind === "twin" && last(room) === "w.paste.q", "the page once more");
    room.meeting.deck({ do: "lie", texts: [] });
    room.meeting.act("later");
    await room.until(() => room.said.includes("g.later"), "her words for it");
    expect(room.daemon.told("unpaste")).toEqual(["s1", "s2", "s3"]);
    expect(room.daemon.twin_!.samples).toEqual([]);
  });

  it("still has what they pasted when they went back and came again", async () => {
    const room = await begun(at());
    await room.asked("twin", "paste");
    await room.press("paste");
    await room.hangs("twin");
    room.meeting.deck({ do: "lie", texts: TEXTS });
    room.meeting.act("back");
    await room.asked("twin", "paste");
    await room.press("paste");
    await room.until(() => room.deck?.kind === "twin", "the page once more");
    expect(page(room)).toMatchObject({ at: "paste", texts: TEXTS });
  });

  it("is left out when she is asked to decide: whose words she may read is theirs to say", async () => {
    const room = await begun(at());
    await room.asked("twin", "paste");
    await room.type("you decide");
    await room.until(() => room.said.includes("w.no.a"), "her words for it");
    expect(room.kept.later).toEqual(["twin"]);
    expect(room.daemon.told("makeTwin")).toEqual([]);
  });

  it("waits when she has no mind to read with", async () => {
    const room = await begun(at({ kept: { awake: false }, daemon: { view: settings() } }));
    // without an engine the meeting goes back to it first
    await room.asked("engine", "claude");
    expect(room.daemon.told("makeTwin")).toEqual([]);
  });
});

describe("where nothing is signed in", () => {
  it("has no card for a mailbox, and somebody who names one hears what it needs", async () => {
    const room = await begun(at());
    await room.asked("twin", "paste");
    expect(room.cards).toEqual(["paste", "no"]);
    await room.type("from my gmail");
    expect(last(room)).toBe("w.account.h");
    await room.pass(3000);
    expect(room.cards).toEqual(["paste", "no"]);
  });

  it.each(["later", "skip it"])("%s is the card that says not now", async (words) => {
    const room = await begun(at());
    await room.asked("twin", "paste");
    expect(room.view.foot!.later).toBe(false);
    await room.type(words);
    await room.until(() => last(room) === "w.no.a" || room.said.includes("w.no.a"), "her words for it");
    expect(room.said).not.toContain("g.later");
    expect(room.view.labels.twin).toMatchObject({ at: "later", value: "Not now" });
  });
});

describe("from an account", () => {
  const mail = (over: How["daemon"] = {}) => at({ daemon: { boxes: [{ kind: "gmail", account: "alex@example.test" }], ...over } });
  /** She has shown them what they sent last. */
  async function shown(over: How["daemon"] = {}): Promise<Room> {
    const room = await begun(mail(over));
    await room.asked("twin", "gmail");
    await room.press("gmail");
    await room.until(() => last(room) === "w.sent.q", "what they sent");
    return room;
  }
  const items = (room: Room) => {
    const p = page(room);
    if (p.at !== "sent") throw new Error(p.at);
    return p.items;
  };

  it("nothing is opened because somebody said yes: first she says what she would read", async () => {
    const room = await begun(mail());
    await room.asked("twin", "gmail");
    await room.type("yes");
    expect(last(room)).toBe("w.mail.h");
    expect(room.daemon.told("sent")).toEqual([]);
    await room.type("yes");
    await room.until(() => last(room) === "w.sent.q", "what they sent");
    expect(room.daemon.told("sent")).toEqual(["gmail"]);
  });

  it("they see what would be read, and by whom, before anything reads it or keeps it", async () => {
    const room = await shown();
    expect(items(room)).toEqual([
      { id: "m0", text: "Quick one, are we still on? Cheers", about: "Friday", to: "Mira Soleil", day: "Dec 18", on: true },
      { id: "m1", text: "Sounds good, see you at six. Cheers", about: "Re: dinner", to: "Juno Park", day: "Dec 17", on: true },
    ]);
    expect(page(room)).toMatchObject({ note: expect.stringMatching(/^Claude reads these once and whole: your words, to whom, the subject and the date\./) as string });
    await room.pass(8000);
    for (const what of ["makeTwin", "list", "learn", "ask"]) expect(room.daemon.told(what)).toEqual([]);
    // Enter is no yes here: it took the card before
    room.key("Enter");
    await room.pass(500);
    expect(room.daemon.told("learn")).toEqual([]);

    await room.type("yes");
    await room.until(() => last(room) === "w.you", "what she found");
    expect(room.daemon.told("makeTwin")).toHaveLength(1);
    expect(room.daemon.told("list")).toEqual(["gmail"]);
    expect(room.daemon.told("learn")).toEqual([["m0", "m1"]]);
    expect(room.daemon.told("paste")).toEqual([]);
    expect(room.said.filter((x) => x === "w.look")).toHaveLength(1);
  });

  it("one of them can be left out, by hand and by its name", async () => {
    const room = await shown();
    room.meeting.deck({ do: "letter", id: "m0" });
    expect(items(room).map((i) => i.on)).toEqual([false, true]);
    room.meeting.deck({ do: "letter", id: "m0" });
    await room.type("the one to Juno Park");
    expect(items(room).map((i) => i.on)).toEqual([true, false]);
    room.meeting.deck({ do: "keep" });
    await room.until(() => last(room) === "w.you", "what she found");
    expect(room.daemon.told("learn")).toEqual([["m0"]]);
  });

  it.each([
    ["no", async (room: Room) => room.type("no"), "w.no.a"],
    ["not now, on its button", async (room: Room) => room.meeting.deck({ do: "other" }), "w.no.a"],
    ["later", async (room: Room) => room.meeting.act("later"), "g.later"],
  ])("%s leaves everything where it is", async (_name, act, says) => {
    const room = await shown();
    await act(room);
    await room.until(() => room.said.includes(says as never), "her words for it");
    for (const what of ["makeTwin", "list", "learn"]) expect(room.daemon.told(what)).toEqual([]);
    expect(room.kept.later).toEqual(["twin"]);
  });

  it("one that cannot be read, or has nothing in it, says so and asks again where from", async () => {
    const room = await begun(mail({ sent: [] }));
    await room.asked("twin", "gmail");
    await room.press("gmail");
    await room.until(() => last(room) === "w.fail", "her words for it");
    expect(room.view.note!.text).toBe("I found no message there that you wrote.");
    expect(room.daemon.told("makeTwin")).toEqual([]);
    await room.asked("twin", "gmail");
    room.daemon.refuse.sent = "Gmail needs you to sign in again.";
    await room.press("gmail");
    await room.until(() => room.view.note?.text === "Gmail needs you to sign in again.", "the reason");
    expect(room.daemon.told("makeTwin")).toEqual([]);
  });

  it("on Slack there is no subject, and a place without a name of its own is Slack", async () => {
    const chat = (id: string, to: string) => ({ id, to, subject: "Slack message", date: "2026-12-18", words: 4, excerpt: "On it, sending tonight.", suggest: true, picked: false, channel: "slack" as const });
    const room = await begun(at({ daemon: { boxes: [{ kind: "slack", account: "alex" }], sent: [chat("D1/1", "A direct message"), chat("C1/2", "#studio")] } }));
    await room.asked("twin", "slack");
    await room.press("slack");
    await room.until(() => last(room) === "w.sent.q", "what they sent");
    expect(items(room).map((i) => [i.about, i.to])).toEqual([
      ["", "Slack"],
      ["", "#studio"],
    ]);
  });
});

describe("a twin of theirs", () => {
  it("that works already is left as it is", async () => {
    const room = await begun(at({ daemon: { works: true, boxes: [{ kind: "gmail", account: "alex@example.test" }] } }));
    await room.until(() => room.said.includes("w.have"), "her words for it");
    await room.pass(3000);
    expect(room.said).not.toContain("w.q");
    expect(room.kept.did).toContain("twin");
    expect(room.view.labels.twin.at).toBe("set");
    for (const what of ["makeTwin", "sent", "list", "learn", "paste"]) expect(room.daemon.told(what)).toEqual([]);
  });

  it("that was begun before is read by the engine of its own project, and the page says so", async () => {
    const room = await begun(at({ daemon: { reader: "local", twin_: { id: "tw_9", space_id: "sp_9", state: "setting_up", pieces: [], samples: [], dials: [] } as unknown as TwinDetail } }));
    await room.asked("twin", "paste");
    await room.press("paste");
    await room.hangs("twin");
    expect(page(room)).toMatchObject({ note: "They are read on this computer, and stay on it, with your twin." });
  });
});

describe("a message with habits in it", () => {
  const habit = (id: string, ...words: string[]): Piece => ({ id, place: "voice", label: id, origin: "athena", confirmed: false, evidence: ["a"], shown: words.map((w) => ({ sample: "a", words: w })) });

  it("is cut where they show, and nothing of it is lost", () => {
    const text = "Hi Jo, sounds good. Cheers, A.";
    const parts = cut("a", text, [habit("x", "sounds good"), habit("y", "Cheers"), habit("z", "good. Cheers")]);
    expect(parts.map((p) => p.text).join("")).toBe(text);
    expect(parts.filter((p) => p.habit).map((p) => [p.habit, p.text])).toEqual([["x", "sounds good"], ["y", "Cheers"]]);
  });

  it("shows nothing that is not in it", () => {
    expect(cut("a", "Hello.", [habit("x", "Cheers"), habit("y", "")])).toEqual([{ text: "Hello.", habit: "" }]);
    expect(cut("b", "Cheers", [habit("x", "Cheers")])).toEqual([{ text: "Cheers", habit: "" }]);
  });

  it("counts the best proved habits first, four at most, and only hers from these messages", () => {
    const seen = (id: string, evidence: string[], shown = true): Piece => ({ ...habit(id, ...(shown ? ["w"] : [])), evidence });
    const mine: Piece = { ...seen("mine", ["a", "b"]), origin: "you" };
    const detail = { pieces: [seen("none", ["a", "b", "c"], false), seen("one", ["a"]), seen("two", ["a", "b"]), seen("old", ["z"]), mine, seen("three", ["a", "b", "c"]), seen("more", ["c"])] } as TwinDetail;
    expect(habitsOf(detail, ["a", "b", "c"]).map((p) => p.id)).toEqual(["three", "two", "one", "more"]);
  });
});
