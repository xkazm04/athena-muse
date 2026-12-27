// What goes out is what lay there to be signed, and nothing else; what is out is never called unsent; and an answer that
// came is neither thrown away nor paid for twice.

import { describe, expect, it } from "vitest";
import type { CandidateProbe } from "../../../lib/contract";
import type { Kept, StepId } from "../kept";
import { engines, settings, THOUGHT } from "../testing/daemon";
import { begun, type How, type Room } from "../testing/room";

const CAR = { text: "I want to sell my car.", short: "sell my car", picture: "own" as const };
const known: Partial<Kept> = { name: "Alex", wish: CAR, at: "engine" };
const BOTH = engines({ codex: { readiness: "ready", sign_in: "signed_in", reason: undefined } });
const both = (how: How = {}): How => ({ ...how, kept: { ...known, ...how.kept }, daemon: { view: settings(BOTH), ...how.daemon } });

const rows = (room: Room) => (room.deck?.kind === "paper" ? room.deck.rows : []);
const whole = (room: Room) => room.until(() => room.deck?.kind === "paper" && !room.deck.busy, "the whole paper");
async function paper(room: Room, engine = "claude"): Promise<void> {
  await room.asked("engine", engine);
  await room.press(engine);
  await room.hangs("paper");
  await whole(room);
}

describe("the paper", () => {
  it("says what goes out, to whom, what comes back and where that is kept, what it costs, and what holds from then on", async () => {
    const room = await begun(both());
    await paper(room);
    expect(rows(room).map((r) => r.term)).toEqual(["What I'd send, word for word", "What goes with it", "It goes to", "It brings back", "It costs", "From then on"]);
    expect(rows(room)[1]).toMatchObject({ text: "You are Athena.", short: expect.stringMatching(/^A short instruction: who I am/) as string });
    expect(rows(room)[3]!.text).toBe("One answer. I keep it on this computer");
  });

  it("is never filled with what came late for an older one", async () => {
    const room = await begun(both());
    const { preview } = room.daemon;
    let late = () => {};
    const slow = new Promise<void>((r) => (late = r));
    room.daemon.preview = async (engine, text, model): Promise<CandidateProbe> => {
      const p = await preview(engine, text, model);
      const to = engine === "codex" ? "OpenAI" : "Anthropic";
      if (engine === "claude_code" && text !== undefined) await slow;
      return { ...p, sent: { ...p.sent, to } };
    };
    await room.asked("engine", "claude");
    await room.press("claude");
    await room.hangs("paper");
    room.meeting.act("back");
    await paper(room, "chatgpt");
    expect(rows(room).map((r) => r.text)).toContain("OpenAI");
    late();
    await room.pass(1000);
    expect(rows(room).map((r) => r.text)).toContain("OpenAI");
    await room.sign();
    expect(room.daemon.told("send")).toEqual([{ engine: "codex", text: CAR.text }]);
  });

  it("is written anew when they put it in other words, and those go out", async () => {
    const room = await begun(both());
    await paper(room);
    await room.type("No, I meant I want to sell my boat.");
    await room.until(() => rows(room)[0]?.text.includes("boat") === true, "the other words");
    expect(room.said).toContain("n.a");
    await room.quiet();
    await room.sign();
    expect(room.daemon.told<{ text: string }>("send").map((x) => x.text)).toEqual([room.kept.wish!.text]);
    expect(room.kept.wish!.text).toContain("boat");
  });

  it("names the model of this computer that will answer, and that one it is", async () => {
    const room = await begun({ kept: known, daemon: { view: settings(engines({ claude_code: { readiness: "not_installed" } })), local: ["qwen3:8b"] } });
    await room.asked("engine", "local");
    expect(room.deck?.kind === "cards" && room.deck.cards.find((c) => c.id === "local")?.sub).toContain("qwen3:8b");
    await room.press("local");
    await room.hangs("paper");
    await room.sign();
    await room.until(() => room.kept.awake, "her eyes");
    expect(room.daemon.told("send")).toEqual([{ engine: "local", text: CAR.text, model: "qwen3:8b" }]);
    expect(room.daemon.told("choose")).toEqual([{ engine: "local", model: "qwen3:8b" }]);
  });

  it("keeps the model they had chosen in the settings before", async () => {
    const view = { ...settings(), engine: "claude_code" as const, choice: "claude_code" as const, choice_model: "their-model" };
    const room = await begun({ kept: known, daemon: { view } });
    await paper(room);
    await room.sign();
    await room.until(() => room.kept.awake, "her eyes");
    expect(room.daemon.told("choose")).toEqual([{ engine: "claude_code", model: "their-model" }]);
  });
});

describe("an answer that came while the engine could not be stored", () => {
  it("is kept: only the storing is tried again, and nothing is sent twice", async () => {
    const room = await begun(both());
    await paper(room);
    room.daemon.refuse.choose = "The disk is full.";
    await room.sign();
    await room.asked("sign", "again");
    expect(room.said.at(-1)).toBe("g.unkept");
    expect(room.said).not.toContain("s.fail");
    expect(room.deck?.kind === "cards" && room.deck.cards[0]).toMatchObject({ title: "Try again", sub: "The answer is here. Nothing is sent again" });
    delete room.daemon.refuse.choose;
    await room.press("again");
    await room.until(() => room.kept.awake, "her eyes");
    expect(room.daemon.told("send")).toHaveLength(1);
  });

  it("is still there after another engine was looked at", async () => {
    const room = await begun(both());
    await paper(room);
    room.daemon.refuse.choose = "The disk is full.";
    await room.sign();
    await room.asked("sign", "other");
    await room.press("other");
    delete room.daemon.refuse.choose;
    await room.asked("engine", "claude");
    await room.press("claude");
    await room.until(() => room.kept.awake, "her eyes");
    expect(room.daemon.told("send")).toHaveLength(1);
  });

  it("goes in all the same when a project wants to look first and they insist", async () => {
    const room = await begun(both());
    await paper(room);
    room.daemon.refuse.choose = "switch_held";
    await room.sign();
    await room.asked("sign", "again");
    expect(room.deck?.kind === "cards" && room.deck.cards[0]).toMatchObject({ title: "Use it anyway" });
    delete room.daemon.refuse.choose;
    await room.press("again");
    await room.until(() => room.kept.awake, "her eyes");
    expect(room.daemon.told("send")).toHaveLength(1);
    expect(room.daemon.told("choose").at(-1)).toEqual({ engine: "claude_code", insist: true });
  });
});

describe("a message that is still out", () => {
  /** Signed, and she goes on without the answer. */
  async function out(think = 600_000, how: How = {}): Promise<Room> {
    const room = await begun(both({ ...how, daemon: { think, ...how.daemon } }));
    await paper(room);
    await room.sign();
    await room.asked("pace", "ask");
    return room;
  }

  it("counts its seconds on her label, wherever they are", async () => {
    const room = await out();
    await room.pass(3000);
    expect(room.view.labels.mind.busy).toMatch(/^Thinking, \d+ s$/);
  });

  it("is not signed twice by somebody who goes back and stays with the same engine", async () => {
    const room = await out();
    room.meeting.act("back");
    await room.asked("engine", "claude");
    await room.press("claude");
    await room.asked("pace", "ask");
    expect(room.daemon.told("send")).toHaveLength(1);
  });

  it("is called back when they want something else, and when that is not sent, nothing wakes her", async () => {
    const room = await out(60_000);
    room.meeting.act("back");
    await room.asked("engine", "claude");
    room.meeting.act("back");
    await room.asked("wish");
    await room.type("I want to plan my mother's birthday.");
    await paper(room);
    expect(rows(room)[0]!.text).toContain("birthday");
    room.meeting.deck({ do: "other" });
    await room.asked("pace", "ask");
    expect(room.said).toContain("s.asleep");
    await room.pass(70_000);
    await room.press("ask");
    await room.asked("voice");
    expect(room.kept).toMatchObject({ awake: false, wish: { text: expect.stringContaining("birthday") } });
    expect(room.kept.wish!.asked).toBeUndefined();
    expect(room.daemon.told("choose")).toEqual([]);
    expect(room.view.labels.mind.busy).toBeFalsy();
  });

  it("is called back when they correct their words later on, and the new ones are signed", async () => {
    const room = await out();
    await room.press("ask");
    await room.asked("voice");
    await room.type("My wish is to sell my boat.");
    await room.hangs("paper");
    await whole(room);
    expect(rows(room)[0]!.text).toContain("boat");
    room.daemon.think = 500;
    await room.sign();
    await room.until(() => room.kept.awake, "her eyes");
    await room.until(() => room.words === THOUGHT && room.view.foot !== null, "her first thought");
    expect(room.view.foot).toMatchObject({ later: true });
    await room.type("The papers.");
    // and the meeting goes on where it was
    await room.asked("voice");
    expect(room.kept.wish).toMatchObject({ text: expect.stringContaining("boat"), told: "The papers." });
  });

  const did: StepId[] = ["engine", "voice", "light", "form", "manner", "candour", "hear"];
  /** The meeting is about to end, and nothing has come back. */
  async function late(think: number): Promise<Room> {
    const room = await out(think);
    await room.press("auto");
    await room.asked("summary", "yes");
    return room;
  }

  it("is never called unsent at the end: they wait for it, and it is not sent twice", async () => {
    const room = await late(95_000);
    expect(room.said.at(-1)).toBe("z.out");
    expect(room.said).not.toContain("z.wake");
    // it comes while the question is still there
    await room.until(() => room.kept.awake, "her eyes");
    expect(room.daemon.told("send")).toHaveLength(1);
    expect(did.every((s) => room.kept.did.includes(s))).toBe(true);
  });

  it("is called back when they do not want to wait, and only then she says that nothing goes out", async () => {
    const room = await late(600_000);
    await room.press("yes");
    await room.asked("summary", "yes");
    expect(room.said.filter((x) => x === "z.out")).toHaveLength(2);
    await room.type("no");
    await room.until(() => room.page.ended !== null, "the end");
    expect(room.said).not.toContain("z.wake");
    expect(room.said.at(-1)).toBe("f.wait");
    expect(room.page.ended).toEqual({ at: "home", words: CAR.text });
    await room.pass(600_000);
    expect(room.daemon.told("choose")).toEqual([]);
  });
});

describe("another mind for somebody who is awake", () => {
  const awake = (at: StepId, did: StepId[]): How => {
    const view = { ...settings(BOTH), engine: "claude_code" as const, choice: "claude_code" as const, source: "setting" as const };
    return both({ kept: { at, did, awake: true, wish: { ...CAR, asked: "Which part?" } }, daemon: { view } });
  };

  it("takes over only when its message was signed", async () => {
    const room = await begun(awake("light", ["engine", "voice"]));
    await room.asked("light");
    room.meeting.label("mind");
    await paper(room, "chatgpt");
    room.meeting.deck({ do: "other" });
    await room.asked("light");
    expect(room.view.labels.mind.value).toBe("Claude");
    expect(room.said).toContain("s.no");
    expect(room.said).not.toContain("s.asleep");
    room.meeting.label("mind");
    await paper(room, "chatgpt");
    await room.sign();
    await room.asked("light");
    expect(room.view.labels.mind.value).toBe("ChatGPT");
    expect(room.daemon.told("choose")).toEqual([{ engine: "codex" }]);
  });

  it("is let go when they leave its paper for another part of her", async () => {
    const room = await begun(awake("candour", ["engine", "voice", "light", "form", "manner"]));
    await room.asked("candour");
    room.meeting.label("mind");
    await paper(room, "chatgpt");
    room.meeting.label("light");
    await room.asked("light");
    expect(room.view.labels.mind.value).toBe("Claude");
    await room.press("day");
    await room.asked("candour");
    await room.press("once");
    await room.asked("hear");
    await room.press("text");
    // she is awake, so she can still learn to write like them
    await room.asked("twin");
    expect(room.daemon.told("send")).toEqual([]);
    expect(room.kept.awake).toBe(true);
  });

  it("is asked about the same way for somebody who goes back to it", async () => {
    const room = await begun(awake("pace", ["engine"]));
    await room.asked("pace");
    room.meeting.act("back");
    await paper(room, "chatgpt");
    room.meeting.deck({ do: "other" });
    await room.asked("pace");
    expect(room.view.labels.mind.value).toBe("Claude");
    expect(room.said).not.toContain("s.asleep");
    room.meeting.act("back");
    await room.asked("engine", "claude");
    await room.press("claude");
    await room.asked("pace");
    expect(room.daemon.told("send")).toEqual([]);
  });

  it("says what follows when it does not answer: she keeps the one she has", async () => {
    const room = await begun(awake("light", ["engine", "voice"]));
    await room.asked("light");
    room.meeting.label("mind");
    await paper(room, "chatgpt");
    room.daemon.refuse.send = "The network is down.";
    await room.sign();
    await room.asked("sign", "later");
    expect(room.deck?.kind === "cards" && room.deck.cards.find((c) => c.id === "later")?.sub).toBe("You keep the mind you have");
    await room.press("later");
    await room.asked("light");
    expect(room.view.labels.mind.value).toBe("Claude");
    expect(room.kept.awake).toBe(true);
  });
});
