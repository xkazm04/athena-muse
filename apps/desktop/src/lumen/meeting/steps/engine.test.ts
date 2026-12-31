// What she thinks with: the one step nobody can skip. What each engine still needs is said in the daemon's words, she
// notices by herself when it is there, and a key comes with a limit.

import { describe, expect, it } from "vitest";
import type { EngineOption } from "../../../lib/contract";
import { t } from "../../locale/t";
import type { MakerId, MakerView } from "../view";
import type { Kept } from "../kept";
import { engines, invited, settings, TAKEN } from "../testing/daemon";
import { begun, type How, type Room } from "../testing/room";
import { commandsIn, stateOf } from "./needs";

const known: Partial<Kept> = { name: "Alex", at: "engine" };
const OUT = { sign_in: "signed_out", sign_in_reason: "Claude Code is signed out: run `claude` and type `/login`." } as const;
const withEngines = (over: Parameters<typeof engines>[0], more: How["daemon"] = {}): How => ({ kept: known, daemon: { view: settings(engines(over)), ...more } });
/** An engine changes on this computer while she is talking. */
const change = (room: Room, id: EngineOption["id"], over: Partial<EngineOption>) =>
  (room.daemon.view = { ...room.daemon.view, engines: room.daemon.view.engines.map((e) => (e.id === id ? { ...e, ...over } : e)) });
const cards = (room: Room) => {
  const { deck } = room;
  return Object.fromEntries((deck?.kind === "makers" ? [...deck.makers, ...deck.more] : []).map((c) => [c.id, c]));
};
const maker = (room: Room, id: MakerId) => cards(room)[id] as MakerView;
const field = (room: Room) => (room.deck?.kind === "makers" ? room.deck.key : null);
const connected = (room: Room, go: string) => room.until(() => room.deck?.kind === "makers" && room.deck.go === go, go);

describe("the engine", () => {
  it.each([
    ["claude, which is signed in here", {}, null, "claude", "e.q"],
    ["ChatGPT, when Claude is not here", { claude_code: { readiness: "not_installed" }, codex: { readiness: "ready", sign_in: "signed_in" } }, null, "chatgpt", "e.q.gpt"],
    ["a key that is kept here", { claude_code: OUT, openai_api: { readiness: "ready" } }, null, "chatgpt", "e.q.key"],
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
    expect(room.deck).toMatchObject({ reason: OUT.sign_in_reason, commands: ["claude", "/login"], signs: true, checking: false });
    expect(room.daemon.told("signIn")).toEqual(["claude_code"]); // "Sign in" opened it
    change(room, "claude_code", { sign_in: "signed_in", sign_in_reason: undefined });
    await connected(room, "Go on with Claude");
    expect(room.said).toContain("e.there");
    expect(maker(room, "claude")).toMatchObject({ on: true, main: true, does: "" });
    await room.until(() => room.said.at(-1) === "e.q.more", "what else");
    await room.type("yes, go on");
    await room.hangs("paper");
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
    const room = await begun(withEngines({ codex: { readiness: "refused", reason: "Only engines on this computer are allowed." }, openai_api: { readiness: "refused" } }));
    await room.asked("engine", "claude");
    expect(cards(room).chatgpt).toMatchObject({ closed: true });
    await room.press("chatgpt");
    expect(room.said.at(-1)).toBe("e.no");
    expect(room.view.note!.text).toBe("Only engines on this computer are allowed.");
    expect(room.deck?.kind).toBe("makers");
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
    expect(room.daemon.told("send")).toEqual([{ engine: "scripted", text: t("meet.paper.wake") }]);
    expect(room.daemon.told("choose")).toEqual([]);
  });
});

describe("the makers", () => {
  const TWO = { codex: { readiness: "ready", sign_in: "signed_in", reason: undefined } } as const;

  it("say what is true about each here, and one button does the rest", async () => {
    const room = await begun(withEngines({ codex: { readiness: "ready", ...OUT, reason: undefined } }));
    await room.asked("engine", "claude");
    expect(["claude", "chatgpt", "muse"].map((id) => maker(room, id as MakerId)).map((c) => [c.sub, c.does, c.beside])).toEqual([
      ["My plan, signed in", "Use my plan", "or a key"],
      ["My plan, one sign-in", "Sign in", "or a key"],
      ["My plan. It isn't installed yet", "Set it up", "or a key"],
    ]);
    expect(room.cards).toEqual(["claude", "chatgpt", "muse", "local"]);
    expect(room.deck).toMatchObject({ go: "" });
  });

  it("can be connected one after the other, and one of them is the default", async () => {
    const room = await begun(withEngines(TWO));
    await room.asked("engine", "claude");
    await room.press("claude");
    await connected(room, "Go on with Claude");
    expect(room.said.at(-1)).toBe("e.claude.a");
    await room.press("chatgpt");
    await room.until(() => maker(room, "chatgpt").on, "ChatGPT");
    expect(maker(room, "claude").main).toBe(true); // the first one stays it
    expect(maker(room, "chatgpt")).toMatchObject({ main: false, does: "Make default" });
    await room.press("chatgpt");
    expect([maker(room, "claude").main, maker(room, "chatgpt").main]).toEqual([false, true]);
    room.meeting.deck({ do: "on" });
    await room.hangs("paper");
    expect(room.view.labels.mind).toMatchObject({ value: "ChatGPT", mark: "openai" });
    expect(room.daemon.told("choose")).toEqual([]); // nothing is in force before it is signed
    await room.sign();
    await room.until(() => room.kept.awake, "her eyes");
    expect(room.daemon.told("choose")).toEqual([{ engine: "codex" }]);
  });

  it("are taken by a word at once, and she goes on", async () => {
    const room = await begun(withEngines(TWO));
    await room.asked("engine", "claude");
    await room.type("ChatGPT, please");
    await room.hangs("paper");
    expect(room.said).toContain("e.chatgpt.a");
  });

  it("take a key that is tried at once, and it is typed on the card", async () => {
    const room = await begun(withEngines({}));
    await room.asked("engine", "claude");
    room.meeting.deck({ do: "beside", maker: "muse" });
    await room.pass(100);
    expect(field(room)).toMatchObject({ maker: "muse", label: "My Meta key", note: expect.stringContaining("api.meta.ai") as string, problem: "" });
    room.meeting.deck({ do: "save", key: "not-a-real-key" });
    await connected(room, "Go on with Muse");
    expect(room.daemon.told("tryKey")).toEqual([{ provider: "meta", letters: 14 }]);
    expect(maker(room, "muse")).toMatchObject({ on: true, main: true, sub: "Connected, on my key" });
    expect(field(room)).toBeNull();
    room.meeting.deck({ do: "on" });
    await room.asked("engine", "10"); // and what runs on a key has a limit
    await room.press("10");
    await room.hangs("paper");
    expect(room.view.labels.mind.value).toBe("Muse, $10 a month");
  });

  it("keep no key that was refused, and one that nobody could try only when they say so", async () => {
    const room = await begun(withEngines({ claude_code: OUT }));
    await room.asked("engine", "claude");
    room.meeting.deck({ do: "beside", maker: "claude" });
    room.daemon.key = { check: "refused", kept: false };
    room.meeting.deck({ do: "save", key: "wrong" });
    await room.pass(100);
    expect(maker(room, "claude")).toMatchObject({ on: false, asked: true });
    expect(field(room)).toMatchObject({ busy: false, unsure: false, problem: "Anthropic refused it. It was not kept." });
    room.daemon.key = { check: "unchecked", kept: false, why: "no_answer", held: "h1" };
    room.meeting.deck({ do: "save", key: "perhaps" });
    await room.pass(100);
    expect(field(room)).toMatchObject({ unsure: true, problem: "It could not be checked. No answer came from Anthropic." });
    room.meeting.deck({ do: "anyway" });
    await connected(room, "Go on with Claude");
    expect(room.daemon.told("keepKey")).toEqual(["h1"]);
  });

  it("take a key without a word on whose it is, and know it by its shape", async () => {
    const room = await begun(withEngines({}));
    await room.asked("engine", "claude");
    await room.type("I have a key");
    expect(field(room)).toMatchObject({ maker: null, label: "My key" });
    expect(room.said.at(-1)).toBe("e.key.whose");
    room.meeting.deck({ do: "save", key: "no-shape-she-knows" });
    await room.pass(100);
    expect(room.daemon.told("tryKey")).toEqual([]); // it goes to nobody while nobody said whose it is
    await room.type("Meta");
    expect(field(room)).toMatchObject({ maker: "muse" });
    await room.type("no");
    await room.type("a key");
    // and one that is pasted at the foot goes into that field, unseen
    await room.type(`sk-proj-${"a1B2".repeat(12)}`);
    await connected(room, "Go on with ChatGPT");
    expect(room.daemon.told("tryKey")).toMatchObject([{ provider: "openai" }]);
  });
});

describe("the paper they sign", () => {
  it.each([
    ["a plan", {}, null, ["claude"], "I think with Claude. What you tell me goes there, with your name and what we said before, until you change it"],
    ["a key", { claude_code: { readiness: "refused" }, claude_api: { readiness: "ready" } }, null, ["claude", "20"], "I think with Claude on your key, up to $20 a month. What you tell me goes there, with your name and what we said before"],
    ["a model here", { claude_code: OUT }, ["llama3.2"], ["local"], "I think with the model on this computer. What you tell me goes there, with your name and what we said before, until you change it"],
  ] as const)("says what goes to the engine from then on: %s", async (_what, over, local, presses, words) => {
    const room = await begun(withEngines(over, { local }));
    for (const id of presses) {
      if (id === "claude") await room.mind(id);
      else await room.asked("engine", id).then(() => room.press(id));
    }
    await room.hangs("paper");
    expect(room.deck?.kind === "paper" && room.deck.rows.at(-1)).toMatchObject({ term: "From then on", text: words });
  });
});

describe("a key of their own", () => {
  const toLimit = async (room: Room) => {
    await room.asked("engine", "claude");
    await room.type("my own key");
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
});

describe("an invitation", () => {
  const withOne = (over: Parameters<typeof invited>[0] = {}): How => ({ kept: known, daemon: { view: settings([...engines({ claude_code: { readiness: "not_installed" } }), invited(over)]) } });
  const asked = async (how = withOne()) => {
    const room = await begun(how);
    await room.asked("engine", "invite");
    await room.press("invite");
    await room.hangs("invite");
    await room.pass(100);
    return room;
  };

  it("is a way of its own only where there is a service it can be taken to, and she does not push it", async () => {
    const without = await begun(withEngines({}));
    await without.asked("engine", "claude");
    expect(without.cards).toEqual(["claude", "chatgpt", "muse", "local"]);
    const room = await begun(withOne());
    await room.asked("engine", "invite");
    expect(room.cards).toEqual(["claude", "chatgpt", "muse", "local", "invite"]);
    expect(cards(room).invite).toMatchObject({ title: "I have an invitation", mark: "theta", suggested: false });
  });

  it("opens the browser at once, waits and says so, and goes on like the others", async () => {
    const room = await asked();
    expect(room.daemon.told("askTrial")).toHaveLength(1);
    expect(room.deck).toMatchObject({ kind: "invite", waiting: true, problem: "" });
    expect(room.said).toContain("e.invite");
    room.daemon.tellTrial(TAKEN);
    await room.hangs("paper");
    expect(room.said).toContain("e.there");
    expect(room.view.labels.mind).toMatchObject({ value: "An invitation", mark: "theta" });
    expect(room.daemon.told("choose")).toEqual([]); // that happens with the first message, once it is signed
    await room.sign();
    await room.until(() => room.kept.awake, "her eyes");
    expect(room.daemon.told("choose")).toEqual([{ engine: "athena_trial" }]);
  });

  it("takes a typed code, on its card or at the foot", async () => {
    const card = await asked();
    card.meeting.deck({ do: "code", code: "ABCD-2345" });
    await card.hangs("paper");
    expect(card.daemon.told("trialCode")).toEqual(["ABCD-2345"]);
    const foot = await asked();
    await foot.type("abcd 2345");
    await foot.hangs("paper");
    expect(foot.daemon.told("trialCode")).toEqual(["abcd 2345"]);
  });

  it("says each failure in the daemon's words, and can be tried again", async () => {
    const room = await asked();
    room.daemon.refuse.trialCode = "That code did not work.";
    room.meeting.deck({ do: "code", code: "ABCD-2345" });
    await room.until(() => room.said.includes("e.invite.no"), "her words for it");
    expect(room.deck).toMatchObject({ kind: "invite", problem: "That code did not work.", busy: false });
    delete room.daemon.refuse.trialCode;
    room.meeting.deck({ do: "code", code: "ABCD-2346" });
    await room.hangs("paper");
  });

  it("says why the browser came back with nothing, and opens it once more", async () => {
    const room = await asked();
    room.daemon.tellTrial({ reason: "x", reason_code: { code: "trial.refused.not_invited", values: {} } });
    await room.until(() => room.said.includes("e.invite.no"), "her words for it");
    expect(room.deck).toMatchObject({ waiting: false, problem: "This Google account has no invitation yet." });
    room.meeting.deck({ do: "open" });
    await room.pass(100);
    expect(room.deck).toMatchObject({ waiting: true, problem: "" });
  });

  it("is waited for no more when they take another one", async () => {
    const room = await asked();
    room.meeting.deck({ do: "other" });
    await room.asked("engine", "invite");
    expect(room.daemon.told("unaskTrial")).toHaveLength(1);
  });

  it("that was taken here before is used without the browser", async () => {
    const room = await begun(withOne({ readiness: "ready", reason: undefined }));
    await room.asked("engine", "invite");
    expect(room.said.at(-1)).toBe("e.q.invite");
    await room.press("invite");
    await room.hangs("paper");
    expect(room.daemon.told("askTrial")).toEqual([]);
  });

  it("on this computer only, is closed with the reason", async () => {
    const room = await begun(withOne({ readiness: "refused", reason: "Local-only is on." }));
    await room.asked("engine", "invite");
    expect(cards(room).invite).toMatchObject({ closed: true });
  });

  it("the paper says what stands between and what is kept there", async () => {
    const how = withOne({ readiness: "ready", reason: undefined });
    const room = await begun(how);
    const plain = room.daemon.preview.bind(room.daemon);
    room.daemon.preview = async (id, text, model) => {
      const p = await plain(id, text, model);
      return { ...p, sent: { ...p.sent, to: "Our service, then Anthropic", kept: "What each call cost, never a word." } };
    };
    await room.asked("engine", "invite");
    await room.press("invite");
    await room.hangs("paper");
    const rows = room.deck?.kind === "paper" ? room.deck.rows : [];
    expect(rows.find((r) => r.term === "It goes to")!.text).toBe("Our service, then Anthropic");
    expect(rows.at(-1)).toMatchObject({ term: "From then on" });
    expect(rows.at(-1)!.text).toMatch(/^I think with Claude through our service\. .*The service keeps what each call cost, never a word of it$/);
  });
});

describe("what the daemon says about an engine", () => {
  const o = (over: Partial<EngineOption>): EngineOption => ({ ...engines()[0]!, ...over });
  it("becomes one of seven states", () => {
    expect(stateOf(undefined)).toBe("closed");
    expect(stateOf(o({}))).toBe("ready");
    expect(stateOf(o({ sign_in: "signed_out" }))).toBe("out");
    expect(stateOf(o({ sign_in: "unknown" }))).toBe("unread");
    expect(stateOf(o({ readiness: "not_installed" }))).toBe("missing");
    expect(stateOf(o({ readiness: "no_key" }))).toBe("nokey");
    expect(stateOf(o({ readiness: "no_pass" }))).toBe("nopass");
    expect(stateOf(o({ readiness: "refused" }))).toBe("closed");
    expect(stateOf(o({ readiness: "planned" }))).toBe("closed");
  });
  it("names the commands to copy", () => {
    expect(commandsIn("Run `npm i -g x`, then `x login`.")).toEqual(["npm i -g x", "x login"]);
    expect(commandsIn(undefined)).toEqual([]);
  });
});
