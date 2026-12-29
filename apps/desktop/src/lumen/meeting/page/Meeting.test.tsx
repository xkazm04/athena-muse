// The page of the first meeting put together: it is made once, gets the pointer and the keys of the window, begins
// where somebody left off, and leaves nothing behind. The stage and the ears are quiet ones here.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import type { AthenaCard, SettingsView } from "../../../lib/contract";
import { resetMain, useMain } from "../../../main/store";
import { resetShelf, useShelf } from "../../athenas/shelf";
import { cardFor, ID } from "../../athenas/testing/packages";
import { translate } from "../../locale/t";
import { FRESH, readKept, writeKept, type Kept } from "../kept";
import type { LineId } from "../talk/meet";
import { lineKey } from "../talk/speak";
import { settings } from "../testing/daemon";
import { quietLive, quietScene, quietSound } from "../testing/quiet";
import type { Light, Scene } from "../types";
import { MeetingPage } from "./Meeting";

vi.mock("../../../lib/api");

const made: { scene: ReturnType<typeof quietScene>; sound: ReturnType<typeof quietSound>; live: ReturnType<typeof quietLive>; gone: string[] }[] = [];
vi.mock("../live", () => ({
  createSound: () => {
    const sound = quietSound(true);
    made.push({ sound, gone: [] } as unknown as (typeof made)[number]);
    return sound;
  },
  createLive: (sound: ReturnType<typeof quietSound>) => {
    const live = quietLive(sound, { can: false, speaks: true });
    return (made.at(-1)!.live = live);
  },
  spokenText: (id: LineId) => translate("en", lineKey(id)),
}));
vi.mock("../stage/scene", () => ({
  createScene: (_parts: unknown, { light }: { light: Light }): Scene => {
    const scene = quietScene(light);
    const { gone } = made.at(-1)!;
    scene.dispose = () => void gone.push("scene");
    return (made.at(-1)!.scene = scene);
  },
}));

const main = () => screen.getByRole("main");
const say = () => document.querySelector(".lm-mt-say")?.textContent?.trim() ?? "";
const hint = () => document.querySelector(".lm-mt-hint")!.textContent!;
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
/** jsdom has no PointerEvent: a mouse event of the pointer's name. */
const touch = (on: Element = main()) => act(() => void on.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0, clientX: 640, clientY: 400 })));
/** Goes on until the page shows it. */
async function shows(text: string, where: () => string): Promise<void> {
  for (let i = 0; i < 200 && !where().includes(text); i++) await pass(100);
  expect(where()).toContain(text);
}

async function open(view: SettingsView | null = settings(), kept: Partial<Kept> = {}) {
  if (Object.keys(kept).length) writeKept({ ...FRESH, ...kept });
  if (view) vi.mocked(api.settings).mockResolvedValue(view);
  else vi.mocked(api.settings).mockRejectedValue(new Error("down"));
  const page = render(
    <StrictMode>
      <MeetingPage />
    </StrictMode>,
  );
  // React draws what came in only when `act` is over: once for the settings, once for her
  await pass(50);
  await pass(50);
  return page;
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 27, 19, 30) });
  made.length = 0;
  resetMain();
  localStorage.clear();
  resetShelf();
  window.location.hash = "#meet";
  vi.mocked(api.globalSpend).mockRejectedValue(new Error("none"));
  vi.mocked(api.liveStatus).mockRejectedValue(new Error("none"));
  vi.stubGlobal("CSS", { escape: (s: string) => s });
  const none = { left: 0, top: 0, right: 0, bottom: 0 };
  vi.spyOn(document, "createRange").mockReturnValue({ selectNodeContents() {}, getBoundingClientRect: () => none } as unknown as Range);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the first meeting", () => {
  it("is made once, stands in the light the person has, and waits for a touch", async () => {
    await open({ ...settings(), look: { ...settings().look, palette: "pearl", form: "sky" } });
    expect(made).toHaveLength(1);
    expect([main().dataset.light, main().dataset.palette, main().dataset.mode]).toEqual(["day", "pearl", "sleep"]);
    expect(made[0]!.scene.stage.form).toBe("sky");
    await shows("Touch the line", hint);
    expect(say()).toBe("");
    expect(document.querySelectorAll("canvas")).toHaveLength(3);
  });

  it.each<[string, AthenaCard[]]>([
    ["is not on this computer", []],
    ["is broken", [cardFor(undefined, { broken: "Something about her can't be shown." })]],
  ])("has the one she starts with on the stage when the one who was chosen %s, and keeps the choice", async (_, cards) => {
    useShelf.setState({ reading: "here", cards });
    await open({ ...settings(), look: { ...settings().look, form: ID } });
    expect(made[0]!.scene.stage.form).toBe("flock");
    expect(useMain.getState().settings?.look.form).toBe(ID);
    touch();
    await pass(3000);
    expect(vi.mocked(api.setLook)).not.toHaveBeenCalled();
  });

  it("begins with a touch on the ground, and with a key", async () => {
    await open();
    touch();
    await shows("Good evening", say);
    cleanup();
    await open();
    fireEvent.keyDown(window, { key: "Enter" });
    fireEvent.keyUp(window, { key: "Enter" });
    await shows("Good evening", say);
  });

  it("does not begin with a touch on one of the strips", async () => {
    await open();
    touch(screen.getByRole("button", { name: /^Light/ }));
    await pass(3000);
    expect(say()).toBe("");
  });

  it("goes on where it was left, with an engine that can think", async () => {
    const view = { ...settings(), engine: "claude_code" as const };
    await open(view, { name: "Alex", wish: { text: "I want to sell my car.", short: "sell my car", picture: "own" }, awake: true, did: ["engine", "voice"], at: "light" });
    await shows("Then we go on where we were", hint);
    touch();
    await shows("in what light?", say);
    expect(document.querySelector('[data-card="night"]')).toBeTruthy();
    expect(readKept().at).toBe("light");
  });

  it("begins from its beginning when it was over", async () => {
    await open(settings(), { name: "Alex", done: true });
    await shows("or press Enter", hint);
  });

  it("opens without settings: she begins with what this window kept", async () => {
    await open(null);
    expect(made).toHaveLength(1);
    expect(main().dataset.light).toBe("night");
  });

  it("leaves nothing behind", async () => {
    const page = await open();
    touch();
    await pass(2000);
    page.unmount();
    expect(made[0]!.gone).toEqual(["scene"]);
    expect(document.querySelectorAll("canvas")).toHaveLength(0);
    const spoken = made[0]!.sound.busy;
    fireEvent.keyDown(window, { key: " " });
    await pass(60_000);
    expect([spoken, made[0]!.sound.busy, vi.getTimerCount()]).toEqual([false, false, 0]);
  });

  it("can be left for the main settings on plain pages at any time", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Set up by hand" }));
    expect(useMain.getState().route).toMatchObject({ view: "setup", step: "engine" });
  });
});
