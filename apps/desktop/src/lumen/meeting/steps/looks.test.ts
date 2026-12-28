// Her voice, her light and her form: what is chosen by hearing and seeing it is played and shown first, and nothing
// holds until somebody keeps it.

import { describe, expect, it } from "vitest";
import { ALL_FORMS } from "../forms";
import type { Kept, StepId } from "../kept";
import { begun, type How, type Room } from "../testing/room";

const at = (step: StepId, how: How = {}): How => {
  const before: StepId[] = ["engine", "voice", "light", "form", "manner", "candour", "hear"];
  const kept: Partial<Kept> = { name: "Alex", wish: { text: "I want to sell my car.", short: "sell my car", picture: "own" }, awake: true, at: step, did: before.slice(0, before.indexOf(step)) };
  return { ...how, kept: { ...kept, ...how.kept } };
};
const last = (room: Room) => room.said.at(-1);

describe("her form", () => {
  it("is chosen from all of them at once", async () => {
    const room = await begun(at("form"));
    await room.asked("form");
    expect(room.cards).toEqual([...ALL_FORMS]);
    expect(room.cards).toHaveLength(11);
    // no line of hers counts them, so one can be taken away without a new recording
    expect(room.said.join(" ")).not.toMatch(/\beleven\b|11/);
  });

  it.each([...ALL_FORMS].filter((f) => f !== "flock"))("%s is seen first, says one sentence, and is kept by a second touch", async (form) => {
    const room = await begun(at("form"));
    await room.asked("form");
    await room.press(form);
    expect(room.daemon.told("setLook")).toEqual([]);
    await room.until(() => last(room) === `form.${form}`, "her sentence");
    expect(room.scene.stage.form).toBe(form);
    await room.press(form);
    await room.asked("manner");
    expect(room.daemon.told("setLook")).toEqual([{ form }]);
    expect(room.view.labels.form.at).toBe("set");
  });

  it("is found by its name, and kept by a yes", async () => {
    const room = await begun(at("form"));
    await room.asked("form");
    await room.type("the stone");
    await room.until(() => last(room) === "form.stone", "her sentence");
    await room.type("yes");
    await room.asked("manner");
    expect(room.daemon.view.look.form).toBe("stone");
  });

  it("is asked about in fewer words once one of them was tried", async () => {
    const room = await begun(at("form"));
    await room.asked("form");
    expect(last(room)).toBe("form.q");
    await room.press("stone");
    await room.until(() => last(room) === "form.stone", "her sentence");
    await room.until(() => room.view.caption!.words.join(" ") === "How do you want to see me?", "the question again");
  });

  it("is found with the arrow keys, which pass over the ones in between", async () => {
    const room = await begun(at("form"));
    await room.asked("form");
    for (let i = 0; i < 3; i++) await room.key("ArrowRight", 30);
    await room.until(() => last(room)!.startsWith("form.") && last(room) !== "form.q", "her sentence");
    expect(room.scene.stage.worn).toEqual(["flock", ALL_FORMS[3]]);
    await room.key("Enter");
    await room.asked("manner");
    expect(room.daemon.view.look.form).toBe(ALL_FORMS[3]);
  });

  it("shows each of them when they ask for all, until they touch one", async () => {
    const room = await begun(at("form"));
    await room.asked("form");
    await room.type("show me all of them");
    await room.until(() => room.scene.stage.worn.length === 4, "the fourth");
    await room.press("ink");
    await room.until(() => last(room) === "form.ink", "the one they wanted");
    await room.pass(20_000);
    expect(room.scene.stage.form).toBe("ink");
  });

  it("stays as it was when it is put off, or when they go back", async () => {
    const room = await begun(at("form"));
    await room.asked("form");
    await room.press("glass");
    await room.until(() => room.scene.stage.form === "glass", "glass");
    await room.type("later");
    await room.asked("manner");
    expect(room.scene.stage.form).toBe("flock");
    expect(room.kept.later).toEqual(["form"]);
    expect(room.daemon.told("setLook")).toEqual([]);
  });

  it("says so when one of them cannot be had, and the one who stands there stays", async () => {
    const room = await begun(at("form", { missing: ["frost"] }));
    await room.asked("form");
    await room.press("frost");
    await room.until(() => last(room) === "form.no", "her sentence");
    expect(room.scene.stage.form).toBe("flock");
    expect(room.deck).toMatchObject({ kind: "seats", chosen: "flock", tried: null });
  });

  it("takes the last wish when several come quickly", async () => {
    const room = await begun(at("form"));
    await room.asked("form");
    for (const form of ["glass", "stone", "sky", "breath"]) await room.press(form);
    await room.until(() => last(room) === "form.breath", "the last one");
    expect(room.scene.stage.worn.at(-1)).toBe("breath");
    expect(room.said.filter((x) => /^form\.(glass|stone|sky)$/.test(x))).toEqual([]);
  });

  it("is not asked about when she cannot be drawn at all, and the meeting goes on without her", async () => {
    const room = await begun(at("voice", { missing: ["flock"] }));
    await room.asked("voice");
    expect(room.view.foot!.place).toEqual({ step: "voice", n: 1, of: 5 });
    await room.press("af_heart");
    room.meeting.deck({ do: "keep" });
    await room.asked("light");
    await room.press("night");
    await room.asked("manner");
    expect(room.view.labels.form.at).toBe("open");
  });
});

describe("her light", () => {
  it("is seen under the hand, and goes when the hand goes", async () => {
    const room = await begun(at("light"));
    await room.asked("light");
    room.meeting.hands.move(300, 400, true, false);
    room.meeting.over("day");
    await room.pass(1200);
    expect(room.view.light).toBe("day");
    room.meeting.over(null);
    await room.pass(1200);
    expect(room.view.light).toBe("night");
    expect(room.daemon.told("setLook")).toEqual([]);
  });

  it("is not shown because its card came to lie under a hand that rests", async () => {
    const room = await begun(at("light"));
    room.meeting.hands.move(300, 400, true, false);
    await room.asked("light");
    room.meeting.over("day");
    room.meeting.hands.move(300, 400, true, false); // the browser reports the hand, and it has not moved
    await room.pass(2500);
    expect(room.view.light).toBe("night");
    room.meeting.hands.move(304, 400, true, false);
    await room.pass(1200);
    expect(room.view.light).toBe("day");
  });

  it("follows the keyboard at once", async () => {
    const room = await begun(at("light"));
    await room.asked("light");
    room.meeting.over("dusk", true);
    await room.pass(1200);
    expect(room.view.light).toBe("dusk");
  });

  it("is shown when they ask to see it, and kept by a yes", async () => {
    const room = await begun(at("light"));
    await room.asked("light");
    await room.type("show me dusk");
    await room.pass(1200);
    expect(room.view.light).toBe("dusk");
    expect(last(room)).toBe("g.keep");
    await room.type("no");
    await room.pass(1200);
    expect(room.view.light).toBe("night");
    await room.type("show me day");
    await room.pass(1200);
    await room.type("yes");
    await room.asked("form");
    expect(room.daemon.told("setLook")).toEqual([{ light_by: "hand", palette: "pearl" }]);
  });

  it("goes by the clock when they want that, and stands in the light of this hour", async () => {
    const room = await begun(at("light", { now: new Date("2026-12-27T18:00:00") }));
    await room.asked("light");
    await room.press("sun");
    await room.asked("form");
    expect(room.daemon.told("setLook")).toEqual([{ light_by: "clock", palette: "dune" }]);
    expect(room.view.light).toBe("dusk");
    expect(room.said).toContain("l.sun.a");
  });

  it("changes by the button at the top at any time, and what was decided changes with it", async () => {
    const room = await begun(at("candour"));
    await room.asked("candour");
    room.meeting.light();
    await room.pass(1200);
    expect(room.view.light).toBe("dusk");
    expect(room.daemon.view.look.palette).toBe("dune");
    expect(room.view.labels.light.value).toBe("Dusk");
  });
});

describe("her voice", () => {
  it("is played before it is chosen, and the first one stays when it is put off", async () => {
    const room = await begun(at("voice"));
    await room.asked("voice");
    await room.type("George");
    expect(last(room)).toBe("v.pv");
    expect(room.sound.voice).toBe("bm_george");
    expect(room.daemon.told("setTone")).toEqual([]);
    await room.type("later");
    await room.asked("light");
    expect(room.sound.voice).toBe("af_heart");
    expect(room.kept.later).toEqual(["voice"]);
  });

  it("is chosen with the arrow keys and Enter", async () => {
    const room = await begun(at("voice"));
    await room.asked("voice");
    await room.key("ArrowRight");
    await room.key("ArrowRight");
    expect(room.sound.voice).toBe("af_bella");
    await room.key("Enter");
    await room.asked("light");
    expect(room.daemon.told("setTone")).toEqual([{ talking: { voice: "af_bella" } }]);
  });
});

describe("a choice the daemon cannot store", () => {
  it("is not claimed: its label says later, the reason stands there, and she brings it up again", async () => {
    const room = await begun(at("light", { daemon: { refuse: { setLook: "The disk is full." } } }));
    await room.asked("light");
    await room.press("day");
    await room.until(() => room.view.note?.text === "The disk is full.", "the reason");
    expect(room.view.labels.light.at).toBe("later");
    expect(room.kept.later).toContain("light");
    await room.until(() => room.said.includes("g.unkept"), "her words for it");
  });
});
