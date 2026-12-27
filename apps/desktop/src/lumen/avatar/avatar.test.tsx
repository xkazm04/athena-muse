// Her page (ADR 0116): three questions under her line, each kept the moment it is answered and worn by the window at
// once; what is only looked at is kept nowhere. The stage draws nothing here (meeting/testing/quiet.ts).
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import { DaemonError } from "../../lib/daemon";
import type { LookBody, SettingsView } from "../../lib/contract";
import { parseHash, toHash } from "../../main/route";
import { resetMain, useMain } from "../../main/store";
import { tidy } from "../../testing/tidy";
import { setLocale } from "../locale/t";
import { ALL_FORMS } from "../meeting/forms";
import { settings } from "../meeting/testing/daemon";
import { quietScene } from "../meeting/testing/quiet";
import type { Light, Scene } from "../meeting/types";
import { persistToSettings, setPrefsPersist, useLocalPrefs, useTrying } from "../prefs";
import { lookAfter } from "../settings/testing/look";
import { paletteAt } from "../theme/clock";
import { AvatarPlace } from "./AvatarPlace";

vi.mock("../../lib/api");

const made: { scene: ReturnType<typeof quietScene>; gone: boolean }[] = [];
vi.mock("../meeting/stage/scene", () => ({
  createScene: (_parts: unknown, { light }: { light: Light }): Scene => {
    const one = { scene: quietScene(light), gone: false };
    one.scene.dispose = () => void (one.gone = true);
    made.push(one);
    return one.scene;
  },
}));

const scene = () => made.at(-1)!.scene;
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const says = () => document.querySelector(".lm-mt-say")?.textContent?.trim() ?? "";
const page = () => screen.getByRole("region", { name: "Athena, as you see her" });
const foot = () => within(screen.getByRole("navigation", { name: "What you can choose" }));
const sent = () => vi.mocked(api.setLook).mock.calls.map(([b]) => b);

/** The page as the shell shows it: the step comes from the address. */
function Page() {
  const route = useMain((s) => s.route);
  return <AvatarPlace project={null} phase={null} step={route.view === "avatar" ? route.step : null} />;
}

async function open(hash: string, view: SettingsView = settings()) {
  useMain.setState({ settings: view, route: parseHash(hash) });
  const shown = render(<Page />);
  await pass(1500);
  return shown;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "requestAnimationFrame", "cancelAnimationFrame", "performance", "Date"] });
  // jsdom measures nothing: her words are nowhere on the page
  vi.spyOn(document, "createRange").mockReturnValue({ selectNodeContents() {}, getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0 }) } as unknown as Range);
  localStorage.clear();
  made.length = 0;
  setLocale("en");
  resetMain();
  useLocalPrefs.getState().reread();
  setPrefsPersist(persistToSettings);
  vi.mocked(api.setLook).mockReset();
  vi.mocked(api.setLook).mockImplementation(async (b: LookBody) => {
    const { settings: now, putSettings } = useMain.getState();
    const next = { ...now!, look: lookAfter(now!.look, b) };
    putSettings(next);
    return next;
  });
});
tidy();
afterEach(() => setPrefsPersist(() => undefined));

describe("her page", () => {
  it("has an address for each question, and any other asks the first", async () => {
    for (const hash of ["#avatar", "#avatar/light", "#avatar/colour"]) expect(toHash(parseHash(hash))).toBe(hash);
    await open("#avatar/shoes");
    expect(says()).toBe("How do you want to see me?");
    expect(foot().getAllByRole("link").map((a) => [a.getAttribute("href"), a.textContent, a.getAttribute("aria-current")])).toEqual([
      ["#avatar/form", "Her formFlock", "step"],
      ["#avatar/light", "Her lightNight", null],
      ["#avatar/colour", "Your colourThe light's own", null],
    ]);
  });

  it("calls the form that is touched onto the stage, keeps it, and wears her light at once", async () => {
    await open("#avatar");
    expect(scene().stage.form).toBe("flock");
    const seats = within(screen.getByRole("radiogroup", { name: "How do you want to see her?" }));
    expect(seats.getAllByRole("radio")).toHaveLength(ALL_FORMS.length);
    fireEvent.click(seats.getByRole("radio", { name: /^Stone/ }));
    await pass(1500);
    expect(sent()).toEqual([{ form: "stone" }]);
    expect(scene().stage.worn).toEqual(["flock", "stone"]);
    expect(says()).toBe("Quiet as stone, until I talk.");
    expect(page().dataset.her).toBe("stone");
    // she is there already: nothing is kept twice
    fireEvent.click(seats.getByRole("radio", { name: /^Stone/ }));
    expect(sent()).toHaveLength(1);
  });

  it("says so when she cannot be had, and names what the daemon refused", async () => {
    await open("#avatar");
    scene().stage.missing.add("ink");
    vi.mocked(api.setLook).mockRejectedValueOnce(new DaemonError(400, "bad_request", "That form is not known here."));
    fireEvent.click(screen.getByRole("radio", { name: /^Ink/ }));
    await pass(1500);
    expect(screen.getByRole("alert").textContent).toContain("That form is not known here.");
    expect(page().dataset.her).toBe("flock");
  });

  it("breaks the chosen light at the line, over the whole window, and keeps it by hand", async () => {
    await open("#avatar/light");
    const card = (name: RegExp) => screen.getByRole("radio", { name });
    expect(card(/^Night/).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(card(/^Day/));
    await pass(1500);
    expect(sent()).toEqual([{ palette: "pearl", light_by: "hand" }]);
    expect(scene().stage.light).toBe("day");
    expect([page().dataset.light, page().dataset.palette]).toEqual(["day", "pearl"]);
  });

  it("leaves the light to the clock once the settings hold it", async () => {
    vi.setSystemTime(new Date(2026, 11, 27, 12));
    await open("#avatar/light");
    fireEvent.click(screen.getByRole("radio", { name: /^By your clock/ }));
    await pass(1500);
    expect(sent()).toEqual([{ light_by: "clock" }]);
    expect(page().dataset.palette).toBe(paletteAt(new Date()));
    expect(screen.getByRole("radio", { name: /^By your clock/ }).getAttribute("aria-checked")).toBe("true");
  });

  it("shows a colour while a hand is on it, and keeps it when it is chosen", async () => {
    await open("#avatar/colour");
    const amber = screen.getByRole("radio", { name: "Amber" });
    fireEvent.pointerEnter(amber);
    expect(page().style.getPropertyValue("--lm-own-hue")).toBe("86");
    fireEvent.pointerLeave(amber);
    expect(page().hasAttribute("data-accent")).toBe(false);
    expect(sent()).toEqual([]);
    fireEvent.click(amber);
    await pass(500);
    expect(sent()).toEqual([{ accent: 86 }]);
    expect(page().hasAttribute("data-accent")).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: "The light's own" }));
    await pass(500);
    expect(sent().at(-1)).toEqual({ accent: "own" });
    expect(page().hasAttribute("data-accent")).toBe(false);
  });

  it("slides the colour along the line: worn on the way, kept when the bead is let go", async () => {
    await open("#avatar/colour");
    const bead = screen.getByRole("slider", { name: "Your colour, along the line" });
    expect(bead.getAttribute("aria-valuetext")).toBe("The light's own");
    fireEvent.change(bead, { target: { value: "300" } });
    fireEvent.change(bead, { target: { value: "330" } });
    expect(useTrying.getState()).toEqual({ accent: 330 });
    expect(bead.getAttribute("aria-valuetext")).toBe("Orchid");
    expect(sent()).toEqual([]);
    fireEvent.pointerUp(bead);
    await pass(500);
    expect(sent()).toEqual([{ accent: 330 }]);
    expect(useTrying.getState()).toEqual({});
  });

  it("gives everything back when it goes, what was only tried on too", async () => {
    const { unmount } = await open("#avatar/colour");
    fireEvent.pointerEnter(screen.getByRole("radio", { name: "Rose" }));
    unmount();
    expect(made.map((m) => m.gone)).toEqual([true]);
    expect(useTrying.getState()).toEqual({});
  });
});
