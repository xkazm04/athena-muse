// What is left to her. She keeps whatever the settings say already, to the last dial, and writes nothing over
// it: neither when she takes all the short questions at once, nor when one of them is left to her.

import { describe, expect, it } from "vitest";
import type { SettingsView } from "../../../lib/contract";
import type { StepId } from "../kept";
import { engines, settings, voiceHere } from "../testing/daemon";
import { begun, type How, type Room } from "../testing/room";

const ORDER: StepId[] = ["engine", "voice", "light", "form", "manner", "candour", "hear"];
const WISH = { text: "I want to sell my car.", short: "sell my car", picture: "own" as const };
const at = (step: StepId, how: How = {}): How => ({
  ...how,
  kept: { name: "Alex", wish: WISH, awake: true, at: step, did: step === "pace" ? ["engine"] : ORDER.slice(0, ORDER.indexOf(step)), ...how.kept },
});

/** Somebody who set her up long ago, and opens the welcome again: dials between two places, a gist read aloud,
 *  a light by the clock, a form and a voice of their own. */
function long(over: { tone?: Partial<SettingsView["tone"]>; look?: Partial<SettingsView["look"]> } = {}): SettingsView {
  const view = settings();
  const { tone, look } = view;
  return {
    ...view,
    look: { ...look, light_by: "clock", palette: "dune", form: "stone", ...over.look },
    tone: {
      writing: { warmth: 4, brevity: 0, challenge: 4, initiative: 3 },
      talking: { ...tone.talking, mode: "summaries", voice: "bf_emma" },
      hearing: { ...tone.hearing, mode: "whisper" },
      ...over.tone,
    },
  };
}
const DUSK = new Date("2026-12-27T18:00:00");
const written = (room: Room) => (["setLook", "setTone", "setVoice", "installVoice"] as const).flatMap((what) => room.daemon.told(what));
const suggested = (room: Room) => (room.deck?.kind === "cards" ? room.deck.cards.filter((c) => c.suggested).map((c) => c.id) : []);
const values = (room: Room) => Object.fromEntries(Object.entries(room.view.labels).map(([id, l]) => [id, l.value]));

describe("everything left to her", () => {
  it("stays as it was set, and she says of herself what is so", async () => {
    const view = long();
    const room = await begun(at("pace", { now: DUSK, light: "dusk", form: "stone", daemon: { view } }));
    await room.asked("pace");
    await room.press("auto");
    await room.until(() => room.kept.did.includes("hear"), "the last of them");
    expect(written(room)).toEqual([]);
    expect(room.daemon.view.tone).toEqual(view.tone);
    expect(values(room)).toMatchObject({ voice: "Emma", light: "By your clock", form: "Stone", tone: "Kind and full, pushes back", hear: "We talk, right here" });
    expect(room.sound.voice).toBe("bf_emma");
    expect(room.scene.stage.form).toBe("stone");
  });

  it("does not say that she talks where she was asked to write back", async () => {
    const view = long({ tone: { talking: { ...settings().tone.talking, mode: "text" } } });
    const room = await begun(at("pace", { now: DUSK, light: "dusk", form: "stone", daemon: { view } }));
    await room.asked("pace");
    await room.press("auto");
    await room.until(() => room.kept.did.includes("hear"), "the last of them");
    expect(written(room)).toEqual([]);
    expect(room.view.labels.hear.value).toBe("You talk, I write");
  });

  it("keeps the light they changed at the top, by hand from then on", async () => {
    const room = await begun(at("pace", { now: DUSK, light: "dusk", form: "stone", daemon: { view: long() } }));
    await room.asked("pace");
    room.meeting.light();
    await room.press("auto");
    await room.until(() => room.kept.did.includes("hear"), "the last of them");
    expect(written(room)).toEqual([{ light_by: "hand", palette: "pearl" }]);
    expect(room.view.light).toBe("day");
    expect(room.view.labels.light.value).toBe("Day");
  });

  it("writes nothing while nobody can say what the settings hold", async () => {
    const room = await begun(at("pace"));
    await room.asked("pace");
    room.daemon.settings = () => null;
    await room.press("auto");
    await room.until(() => room.kept.did.includes("hear"), "the last of them");
    expect(written(room)).toEqual([]);
  });
});

describe("one question left to her", () => {
  it.each([
    ["voice", "light", "g.decide", { voice: "Emma" }],
    ["light", "form", "g.decide", { light: "By your clock" }],
    ["form", "manner", "g.decide", { form: "Stone" }],
    ["manner", "candour", "o.a.2", { tone: "Kind and full" }],
    ["candour", "hear", "g.decide", { tone: "Kind and full, pushes back" }],
    ["hear", "summary", "g.decide", { hear: "We talk, right here" }],
  ] as const)("keeps what was set before: %s", async (step, then, line, label) => {
    const room = await begun(at(step, { now: DUSK, light: "dusk", form: "stone", daemon: { view: long(), voice_: voiceHere() } }));
    await room.asked(step);
    await room.type("you decide");
    await room.until(() => room.kept.at === then, "what comes after it");
    expect(room.said).toContain(line);
    expect(written(room)).toEqual([]);
    expect(values(room)).toMatchObject(label);
  });

  it("begins at what was set, and an untouched point changes no dial", async () => {
    const room = await begun(at("manner", { kept: { quick: true }, daemon: { view: long() } }));
    await room.asked("manner");
    expect(room.said.at(-1)).not.toBe("o.q.b");
    expect(room.deck).toMatchObject({ on: "22" });
    await room.key("Enter");
    await room.asked("candour");
    expect(suggested(room)).toEqual(["push"]);
    expect(written(room)).toEqual([]);
  });

  it("suggests the light and the way of talking they have", async () => {
    const room = await begun(at("light", { now: DUSK, light: "dusk", form: "stone", daemon: { view: long() } }));
    await room.asked("light");
    expect(suggested(room)).toEqual(["sun"]);
    room.meeting.dispose();
    const other = await begun(at("hear", { daemon: { view: long() } }));
    await other.asked("hear");
    expect(suggested(other)).toEqual(["here"]);
  });

  it("is written all the same once they changed it here: the settings may not have heard of it yet", async () => {
    const room = await begun(at("candour"));
    await room.asked("candour");
    await room.press("push");
    await room.asked("hear");
    await room.type("go back");
    await room.asked("candour");
    await room.press("once");
    await room.asked("hear");
    expect(room.daemon.told("setTone")).toEqual([{ writing: { challenge: 3 } }, { writing: { challenge: 2 } }]);
  });
});

describe("what she thinks with", () => {
  it("is suggested as they had it, as long as it works", async () => {
    const both = engines({ codex: { readiness: "ready", sign_in: "signed_in", reason: undefined } });
    const view: SettingsView = { ...settings(both), choice: "codex" };
    const room = await begun({ kept: { name: "Alex", wish: WISH, at: "engine" }, daemon: { view } });
    await room.asked("engine");
    expect(suggested(room)).toEqual(["chatgpt"]);
    room.meeting.dispose();
    const out: SettingsView = { ...settings(engines({ codex: { readiness: "ready", sign_in: "signed_out" } })), choice: "codex" };
    const other = await begun({ kept: { name: "Alex", wish: WISH, at: "engine" }, daemon: { view: out } });
    await other.asked("engine");
    expect(suggested(other)).toEqual(["claude"]);
  });
});
