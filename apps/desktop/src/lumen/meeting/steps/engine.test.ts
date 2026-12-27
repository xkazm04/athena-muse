// What she thinks with: the one step nobody can skip. What each engine still needs is said in the daemon's words, she
// notices by herself when it is there, and a key comes with a limit.

import { describe, expect, it } from "vitest";
import type { CandidateProbe, EngineOption } from "../../../lib/contract";
import type { Kept } from "../kept";
import { engines, settings } from "../testing/daemon";
import { begun, type How, type Room } from "../testing/room";
import { commandsIn, stateOf } from "./engine";

const known: Partial<Kept> = { name: "Alex", wish: { text: "I want to sell my car.", short: "sell my car", picture: "own" }, at: "engine" };
const OUT = { sign_in: "signed_out", sign_in_reason: "Claude Code is signed out: run `claude` and type `/login`." } as const;
const withEngines = (over: Parameters<typeof engines>[0], more: How["daemon"] = {}): How => ({ kept: known, daemon: { view: settings(engines(over)), ...more } });
/** An engine changes on this computer while she is talking. */
const change = (room: Room, id: EngineOption["id"], over: Partial<EngineOption>) =>
  (room.daemon.view = { ...room.daemon.view, engines: room.daemon.view.engines.map((e) => (e.id === id ? { ...e, ...over } : e)) });
const cards = (room: Room) => {
  const { deck } = room;
  return deck?.kind === "cards" ? Object.fromEntries(deck.cards.map((c) => [c.id, c])) : {};
};

describe("the engine", () => {
  it.each([
    ["claude, which is signed in here", {}, null, "claude", "e.q"],
    ["ChatGPT, when Claude is not here", { claude_code: { readiness: "not_installed" }, codex: { readiness: "ready", sign_in: "signed_in" } }, null, "chatgpt", "e.q.gpt"],
    ["a key that is kept here", { claude_code: OUT, openai_api: { readiness: "ready" } }, null, "key", "e.q.key"],
    ["a model that runs here, when there is nothing else", { claude_code: OUT }, ["llama3.2"], "local", "e.q.local"],
    ["nothing, when nothing here can think", { claude_code: OUT }, null, undefined, "e.q.none"],
  ] as const)("she suggests %s", async (_what, over, local, pick, line) => {
    const room = await begun(withEngines(over, { local }));
    await room.asked("engine", "claude");
    expect(room.said.at(-1)).toBe(line);
    expect(Object.values(cards(room)).find((c) => c.suggested)?.id).toBe(pick);
  });

  it("is noticed the moment they have signed in, without a word from them", async () => {
    const room = await begun(withEngines({ claude_code: OUT }));
    await room.asked("engine", "claude");
    await room.press("claude");
    await room.hangs("ready");
    expect(room.said.at(-1)).toBe("e.signin");
    expect(room.deck).toMatchObject({ reason: OUT.sign_in_reason, commands: ["claude", "/login"], checking: false });
    change(room, "claude_code", { sign_in: "signed_in", sign_in_reason: undefined });
    await room.hangs("paper");
    expect(room.said).toContain("e.there");
  });

  it("looks again when they say that they are done, and says so when it is not there yet", async () => {
    const room = await begun(withEngines({ claude_code: OUT }));
    await room.asked("engine", "claude");
    await room.press("claude");
    await room.hangs("ready");
    await room.type("I'm signed in");
    await room.until(() => room.said.includes("e.still"), "her answer");
    expect(room.deck?.kind).toBe("ready");
  });

  it("can be another one at any moment, by its name", async () => {
    const room = await begun(withEngines({ claude_code: OUT, codex: { readiness: "ready", sign_in: "signed_in" } }));
    await room.asked("engine", "claude");
    await room.press("claude");
    await room.hangs("ready");
    await room.type("then ChatGPT");
    await room.hangs("paper");
    expect(room.said).toContain("e.chatgpt.a");
  });

  it("does not start when it is refused here, and says the daemon's reason", async () => {
    const room = await begun(withEngines({ codex: { readiness: "refused", reason: "Only engines on this computer are allowed." } }));
    await room.asked("engine", "claude");
    expect(cards(room).chatgpt).toMatchObject({ closed: true });
    await room.press("chatgpt");
    expect(room.said.at(-1)).toBe("e.no");
    expect(room.view.note!.text).toBe("Only engines on this computer are allowed.");
    expect(room.deck?.kind).toBe("cards");
  });

  it("on this computer needs a model, and she names the command that gets one", async () => {
    const room = await begun(withEngines({}));
    await room.asked("engine", "local");
    await room.press("local");
    await room.hangs("ready");
    expect(room.deck).toMatchObject({ commands: ["ollama pull a-model"] });
    room.daemon.local = ["llama3.2"];
    await room.hangs("paper");
  });

  it("is the simulated one in a showcase, and nobody is asked", async () => {
    const room = await begun({ kept: known, daemon: { practising: true } });
    await room.hangs("paper");
    expect(room.said).not.toContain("e.q");
    expect(room.view.labels.mind).toMatchObject({ at: "set", value: "Simulated" });
    await room.sign();
    await room.until(() => room.kept.awake, "her eyes");
    expect(room.daemon.told("send")).toEqual([{ engine: "scripted", text: "I want to sell my car." }]);
    expect(room.daemon.told("choose")).toEqual([]);
  });
});

describe("the paper they sign", () => {
  it.each([
    ["a plan", {}, null, ["claude"], "I think with Claude, and start on what's on your mind. What you tell me goes there, with your name and what we said before, until you change it"],
    ["a key", { claude_api: { readiness: "ready" } }, null, ["key", "20"], "I think with Claude on your key, up to $20 a month, and start on what's on your mind. What you tell me goes there, with your name and what we said before"],
    ["a model here", { claude_code: OUT }, ["llama3.2"], ["local"], "I think with the model on this computer, and start on what's on your mind. What you tell me goes there, with your name and what we said before, until you change it"],
  ] as const)("says what goes to the engine from then on, and that she starts there: %s", async (_what, over, local, presses, words) => {
    const room = await begun(withEngines(over, { local }));
    for (const id of presses) {
      await room.asked("engine", id);
      await room.press(id);
    }
    await room.hangs("paper");
    expect(room.deck?.kind === "paper" && room.deck.rows.at(-1)).toMatchObject({ term: "From then on", text: words });
  });
});

describe("the paper of somebody with nothing on their mind", () => {
  it("promises no work", async () => {
    const how = withEngines({});
    const room = await begun({ ...how, kept: { ...how.kept, wish: null } });
    await room.asked("engine", "claude");
    await room.press("claude");
    await room.hangs("paper");
    expect(room.deck?.kind === "paper" && room.deck.rows.at(-1)!.text).toBe("I think with Claude. What you tell me goes there, with your name and what we said before, until you change it");
  });
});

describe("a key of their own", () => {
  const toLimit = async (room: Room) => {
    await room.asked("engine", "key");
    await room.press("key");
    await room.asked("engine", "10");
  };
  const kept: How = withEngines({ claude_api: { readiness: "ready" } });

  it("comes with a limit, which is set at once", async () => {
    const room = await begun(kept);
    await toLimit(room);
    expect(room.cards).toEqual(["5", "10", "20", "50"]);
    await room.press("20");
    await room.hangs("paper");
    expect(room.daemon.told("setCap")).toEqual([20]);
    expect(room.view.labels.mind.value).toContain("$20");
  });

  it("takes an amount that is on no card, and takes no question for one", async () => {
    const room = await begun(kept);
    await toLimit(room);
    await room.type("is 20 enough?");
    await room.quiet();
    expect(room.daemon.told("setCap")).toEqual([]);
    expect(room.deck?.kind).toBe("cards");
    await room.type("35");
    await room.hangs("paper");
    expect(room.daemon.told("setCap")).toEqual([35]);
  });

  it("is not used when the limit could not be set", async () => {
    const room = await begun(kept);
    await toLimit(room);
    room.daemon.refuse.setCap = "The disk is full.";
    await room.press("10");
    await room.until(() => room.said.includes("g.unkept"), "her words for it");
    await room.asked("engine", "claude");
    expect(room.view.labels.mind.at).toBe("open");
  });

  it("is looked at before it counts", async () => {
    const room = await begun(withEngines({ claude_code: OUT }));
    await room.asked("engine", "key");
    await room.press("key");
    await room.asked("engine", "openai");
    await room.type("no");
    expect(room.said.at(-1)).toBe("a.key");
    await room.press("openai");
    await room.hangs("key");
    room.daemon.preview = async (engine) => ({ ok: false, engine, error: "That key was refused." }) as CandidateProbe;
    room.meeting.deck({ do: "save", key: "sk-wrong" });
    await room.pass(100);
    expect(room.deck).toMatchObject({ kind: "key", problem: "That key was refused.", busy: false });
  });
});

describe("what the daemon says about an engine", () => {
  const o = (over: Partial<EngineOption>): EngineOption => ({ ...engines()[0]!, ...over });
  it("becomes one of six states", () => {
    expect(stateOf(undefined)).toBe("closed");
    expect(stateOf(o({}))).toBe("ready");
    expect(stateOf(o({ sign_in: "signed_out" }))).toBe("out");
    expect(stateOf(o({ sign_in: "unknown" }))).toBe("unread");
    expect(stateOf(o({ readiness: "not_installed" }))).toBe("missing");
    expect(stateOf(o({ readiness: "no_key" }))).toBe("nokey");
    expect(stateOf(o({ readiness: "refused" }))).toBe("closed");
    expect(stateOf(o({ readiness: "planned" }))).toBe("closed");
  });
  it("names the commands to copy", () => {
    expect(commandsIn("Run `npm i -g x`, then `x login`.")).toEqual(["npm i -g x", "x login"]);
    expect(commandsIn(undefined)).toEqual([]);
  });
});
