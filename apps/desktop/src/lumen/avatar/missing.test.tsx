// The one who was chosen is not here, or cannot be shown (ADR 0192): her page and Settings say why, somebody else
// stands there, and what the person chose stays chosen. She is the one the frame made (her/Her.tsx), over a stage that
// draws nothing (meeting/testing/quiet.ts), and the packages are nobody's (athenas/testing/packages.ts).
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { AthenaCard } from "../../lib/contract";
import { resetMain, useMain } from "../../main/store";
import { tidy } from "../../testing/tidy";
import { readShelf, resetShelf, wears } from "../athenas/shelf";
import { cardFor, fakeDaemon, ID, manifestFor } from "../athenas/testing/packages";
import { WhyNot } from "../athenas/WhyNot";
import { Her } from "../her/Her";
import { useHer } from "../her/store";
import { setLocale } from "../locale/t";
import { settings } from "../meeting/testing/daemon";
import { quietLine, quietStage } from "../meeting/testing/quiet";
import type { Light } from "../meeting/types";
import { persistToSettings, setPrefsPersist, useLocalPrefs } from "../prefs";
import { AvatarPlace } from "./AvatarPlace";

vi.mock("../../lib/api");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));
const drawn = { size() {}, dispose() {} };
const made: ReturnType<typeof quietStage>[] = [];
vi.mock("../meeting/stage/stage", () => ({
  createStage: (_canvas: unknown, { light }: { light: Light }) =>
    Object.assign(made[made.push(quietStage(light)) - 1]!, drawn, { move() {}, paint() {}, detail: 0, soft: false, drawing: false }),
}));
vi.mock("../meeting/stage/line", () => ({ createLine: () => Object.assign(quietLine(), drawn, { frame() {}, light() {}, plain: false, goal: 400 }) }));

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const stands = () => made.at(-1)!.form;
const why = () => document.querySelector(".lm-her-why")?.textContent ?? null;
const kept = () => useMain.getState().settings!.look.form;

async function open(cards: AthenaCard[]) {
  const daemon = fakeDaemon(cards);
  const view = settings();
  useMain.setState({ settings: { ...view, look: { ...view.look, form: ID } }, route: { view: "avatar", step: null } as never });
  wears(ID);
  await readShelf();
  render(
    <>
      <AvatarPlace project={null} phase={null} step={null} />
      <Her palette="lumen" />
    </>,
  );
  await act(() => vi.dynamicImportSettled());
  await pass(2000);
  return daemon;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "requestAnimationFrame", "cancelAnimationFrame", "performance", "Date"] });
  vi.spyOn(document, "createRange").mockReturnValue({ selectNodeContents() {}, getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0 }) } as unknown as Range);
  localStorage.clear();
  made.length = 0;
  vi.stubGlobal("WebGL2RenderingContext", class {});
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  useHer.setState({ her: null, seen: null, missing: null });
  setLocale("en");
  resetMain();
  resetShelf();
  useLocalPrefs.getState().reread();
  setPrefsPersist(persistToSettings);
  vi.mocked(api.setLook).mockReset();
});
tidy();
afterEach(() => setPrefsPersist(() => undefined));

describe("her page", () => {
  it.each([
    ["is not on this computer", [], /not on this computer/],
    ["brings a program of her own", [cardFor(undefined, { trust: "signed", matter: undefined })], /Ember can't be shown .*later version/],
    ["is made of something this version cannot draw", [cardFor(undefined, { matter: "glass" as never })], /Ember can't be shown .*later version/],
    ["is broken", [cardFor(undefined, { broken: "Part of her was changed." })], /Ember .*Part of her was changed\./],
  ])("says why and shows the default when she %s, and the choice stays", async (_, cards, said) => {
    await open(cards);
    expect(stands()).toBe("flock");
    expect(why()).toMatch(said);
    expect(why()).toContain("Flock");
    expect(kept()).toBe(ID);
    expect(api.setLook).not.toHaveBeenCalled();
  });

  it("lets her come back by herself, and says nothing any more", async () => {
    const daemon = await open([]);
    daemon.cards = [cardFor()];
    await act(async () => void (await readShelf()));
    await pass(3000);
    expect(stands()).toBe(ID);
    expect(why()).toBeNull();
    expect(api.setLook).not.toHaveBeenCalled();
  });

  it("says nothing at all when she is here", async () => {
    await open([cardFor()]);
    expect(stands()).toBe(ID);
    expect(why()).toBeNull();
    expect(screen.getByRole("radio", { name: /^Ember/ }).getAttribute("aria-checked")).toBe("true");
  });

  it("lets the person choose somebody else meanwhile", async () => {
    await open([]);
    fireEvent.click(screen.getByRole("radio", { name: /^Glass/ }));
    await pass(3000);
    expect(api.setLook).toHaveBeenCalledWith(expect.objectContaining({ form: "glass" }));
  });
});

it("a stranger's name is text in the sentence, too", async () => {
  const name = "<img src=x onerror=alert(1)>";
  fakeDaemon([cardFor(manifestFor(ID, { name }), { broken: "No." })]);
  await readShelf();
  render(<WhyNot form={ID} />);
  expect(document.querySelector("img")).toBeNull();
  expect(screen.getByRole("status").textContent).toContain(name);
});
