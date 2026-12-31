// Who draws her pictures, and one of herself. What is connected already is not asked for again, the price is said before
// anything is drawn, the picture stands beside her with what it cost, and all of it can wait.

import { describe, expect, it } from "vitest";
import { t } from "../../locale/t";
import type { Kept } from "../kept";
import { engines, settings } from "../testing/daemon";
import { begun, type How, type Room } from "../testing/room";
import type { MakerView } from "../view";

/** Her first message is signed and answered, and the question who draws is next. */
const awake: Partial<Kept> = { name: "Alex", at: "draw", awake: true };
const PLAN = { codex: { readiness: "ready", sign_in: "signed_in", reason: undefined } } as const;
const with_ = (over: Parameters<typeof engines>[0], more: How["daemon"] = {}, kept: Partial<Kept> = {}): How => ({
  kept: { ...awake, ...kept },
  daemon: { view: { ...settings(engines(over)), engine: "claude_code", choice: "claude_code", source: "setting" }, ...more },
});
const makers = (room: Room) => (room.deck?.kind === "makers" ? room.deck : null);
const card = (room: Room, id: string) => makers(room)!.makers.find((c) => c.id === id) as MakerView;
const herself = (room: Room) => makers(room)?.herself;
const chosen = (room: Room, name: string) => room.until(() => makers(room)?.go === `Go on with ${name}` && herself(room)?.ready === true, `${name}, chosen`);

describe("who draws", () => {
  it("is asked right after her first thought, with both makers and nothing chosen", async () => {
    const room = await begun(with_(PLAN));
    await room.asked("draw", "leonardo");
    expect(room.said.at(-1)).toBe("d.q");
    expect(room.cards).toEqual(["chatgpt", "leonardo"]);
    expect(card(room, "chatgpt")).toMatchObject({ on: false, suggested: true, sub: "My plan, signed in", does: "Use my plan", beside: "or a key" });
    expect(card(room, "leonardo")).toMatchObject({ on: false, does: "Give a key", mark: "brush" });
    expect(makers(room)).toMatchObject({ go: "", herself: null });
    expect(room.daemon.told("drawer")).toEqual([]);
  });

  it("takes the plan on one press, keeps it as the default, and says what a picture costs", async () => {
    const room = await begun(with_(PLAN));
    await room.asked("draw", "leonardo");
    await room.press("chatgpt");
    await chosen(room, "ChatGPT");
    expect(room.daemon.told("drawer")).toEqual(["codex"]);
    expect(card(room, "chatgpt")).toMatchObject({ on: true, main: true, does: "" });
    expect(herself(room)).toEqual({ does: "Let her draw herself", says: "Counts towards my ChatGPT plan", problem: "", ready: true });
    expect(room.daemon.told("draw")).toEqual([]);
    room.meeting.deck({ do: "on" });
    await room.asked("pace");
    expect(room.kept.did).toContain("draw");
  });

  it("tries a key of Leonardo's at once, and either of the two can be the default", async () => {
    const room = await begun(with_(PLAN));
    await room.asked("draw", "leonardo");
    await room.press("chatgpt");
    await chosen(room, "ChatGPT");
    await room.press("leonardo");
    await room.until(() => makers(room)?.key?.maker === "leonardo", "the field");
    expect(makers(room)!.key).toMatchObject({ label: "My Leonardo key", note: t("meet.maker.key.note", { host: "cloud.leonardo.ai" }) });
    room.daemon.key = { check: "refused", kept: false };
    room.meeting.deck({ do: "save", key: "not-a-key" });
    await room.until(() => !!makers(room)?.key?.problem, "the refusal");
    expect(card(room, "leonardo").on).toBe(false);
    room.daemon.key = { check: "works", kept: true };
    room.meeting.deck({ do: "save", key: "a-key" });
    await room.until(() => card(room, "leonardo").on, "Leonardo, connected");
    expect(room.daemon.told("tryKey")).toEqual([{ provider: "leonardo", letters: 9 }, { provider: "leonardo", letters: 5 }]);
    expect(card(room, "leonardo")).toMatchObject({ main: false, does: "Make default" });
    await room.press("leonardo");
    await chosen(room, "Leonardo");
    expect(room.daemon.told("drawer")).toEqual(["codex", "leonardo"]);
    expect(herself(room)!.says).toBe(t("meet.draw.price.leonardo"));
  });

  it("knows what was connected for her thinking, and says the price on a key", async () => {
    const room = await begun({ ...with_({ openai_api: { readiness: "ready", reason: undefined } }), kept: { name: "Alex", at: "engine" } });
    await room.mind("chatgpt");
    await room.asked("engine", "20");
    await room.press("20");
    await room.sign();
    await room.asked("draw", "leonardo");
    await chosen(room, "ChatGPT");
    expect(card(room, "chatgpt")).toMatchObject({ on: true, main: true, sub: "Connected, on my key" });
    expect(herself(room)!.says).toBe("Up to $0.06 on my key, est.");
    expect(room.daemon.told("drawer")).toEqual(["openai"]);
  });

  it("leaves a choice of another day as it is", async () => {
    const room = await begun(with_(PLAN, { draws: { by: "leonardo" }, leonardo: true }));
    await room.asked("draw", "leonardo");
    await chosen(room, "Leonardo");
    expect(room.daemon.told("drawer")).toEqual([]);
  });

  it("shows why nobody can draw, and asks for no picture then", async () => {
    const room = await begun(with_(PLAN, { refuse: { drawer: "Pictures are off here." } }));
    await room.asked("draw", "leonardo");
    await room.press("chatgpt");
    await room.until(() => !!herself(room)?.problem, "the reason");
    expect(herself(room)).toMatchObject({ problem: "Pictures are off here.", ready: false });
    room.meeting.deck({ do: "self" });
    await room.pass(500);
    expect(room.daemon.told("draw")).toEqual([]);
    expect(room.view.picture).toBeNull();
  });

  it("opens the sign-in where that is all that is missing, and it can still wait", async () => {
    const room = await begun(with_({ codex: { readiness: "ready", sign_in: "signed_out", reason: undefined, sign_in_reason: "Codex is signed out: run `codex login`." } }));
    await room.asked("draw", "leonardo");
    await room.press("chatgpt");
    await room.hangs("ready");
    expect(room.daemon.told("signIn")).toEqual(["codex"]);
    expect(room.view.foot).toMatchObject({ later: true });
    room.daemon.view = settings(engines(PLAN));
    await chosen(room, "ChatGPT");
    expect(room.daemon.told("drawer")).toEqual(["codex"]);
  });

  it.each([
    ["the button", (room: Room) => Promise.resolve(room.meeting.act("later"))],
    ["a word", (room: Room) => room.type("no thanks")],
    ["skip", (room: Room) => room.type("skip this")],
  ])("can wait: %s", async (_how, says) => {
    const room = await begun(with_(PLAN));
    await room.asked("draw", "leonardo");
    await says(room);
    await room.asked("pace");
    expect(room.said).toContain("d.later");
    expect(room.daemon.told("drawer")).toEqual([]);
    expect(room.kept.did).toContain("draw");
  });

  it("is not asked where nothing was signed: she sleeps, and nothing of theirs has left", async () => {
    const room = await begun(with_(PLAN, { refuse: { send: "Nobody answers there." } }, { at: "engine", awake: false }));
    await room.mind("claude");
    await room.sign();
    await room.asked("sign", "later");
    await room.press("later");
    await room.asked("pace");
    expect(room.said).not.toContain("d.q");
    room.meeting.act("back");
    await room.asked("engine", "claude");
  });

  it("is where they come back to from the next question", async () => {
    const room = await begun(with_(PLAN, {}, { at: "pace" }));
    await room.asked("pace");
    room.meeting.act("back");
    await room.asked("draw", "leonardo");
  });
});

describe("a picture of herself", () => {
  /** The plan draws, and they have pressed for it. */
  async function asked(more: How["daemon"] = {}): Promise<Room> {
    const room = await begun(with_(PLAN, more));
    await room.asked("draw", "leonardo");
    await room.press("chatgpt");
    await chosen(room, "ChatGPT");
    room.meeting.deck({ do: "self" });
    await room.asked("draw", "stop");
    return room;
  }

  it("is waited for beside an empty frame, and comes on the stage with who drew it and what it cost", async () => {
    const room = await asked();
    expect(room.said).toContain("d.wait");
    expect(room.view.picture).toEqual({ image: null, says: "" });
    expect(room.daemon.told("draw")).toEqual(["codex"]);
    await room.until(() => /^ChatGPT is drawing, \d+ s$/.test(room.view.note?.text ?? ""), "the wait, counted");
    await room.asked("draw", "again");
    expect(room.said.at(-1)).toBe("d.made");
    expect(room.view.picture).toMatchObject({ image: expect.any(Blob), says: "Drawn by ChatGPT in 41 s · on my plan" });
    await room.press("on");
    await room.asked("pace");
    expect(room.view.picture).toBeNull();
  });

  it("is drawn again only when they ask for it, with the price on that card", async () => {
    const room = await asked();
    await room.asked("draw", "again");
    const { deck } = room;
    expect(deck?.kind === "cards" && deck.cards.find((c) => c.id === "again")).toMatchObject({ title: "Draw another one", sub: "Counts towards my ChatGPT plan" });
    await room.type("draw another one");
    await room.asked("draw", "stop");
    expect(room.said).toContain("Once more, then.");
    expect(room.daemon.told("draw")).toHaveLength(2);
    await room.asked("draw", "again");
    await room.type("go on");
    await room.asked("pace");
  });

  it("can be stopped, and the question stands there again", async () => {
    const room = await asked();
    await room.type("stop");
    await room.asked("draw", "leonardo");
    expect(room.view.picture).toBeNull();
    expect(room.said).not.toContain("d.made");
  });

  it("says why it did not come", async () => {
    const room = await asked({ refuse: { draw: "Your plan has no pictures left today." } });
    await room.until(() => room.said.includes("e.invite.no"), "that it did not work");
    expect(room.view.note?.text).toBe("Your plan has no pictures left today.");
    await room.asked("draw", "leonardo");
    expect(room.view.picture).toBeNull();
  });

  it("says what Leonardo itself said it cost", async () => {
    const room = await begun(with_({}, { draws: { by: "leonardo" }, leonardo: true, drawn: { engine: "leonardo", ms: 12_400, simulated: false, mime: "image/jpeg", credits: 9 } }));
    await room.asked("draw", "leonardo");
    await chosen(room, "Leonardo");
    await room.type("draw yourself");
    await room.asked("draw", "again");
    expect(room.view.picture!.says).toBe("Drawn by Leonardo in 12 s · 9 credits, on my key");
  });

  it("leaves the stage when they change something else", async () => {
    const room = await asked();
    await room.asked("draw", "again");
    room.meeting.label("light");
    await room.pass(200);
    expect(room.view.picture).toBeNull();
  });
});
