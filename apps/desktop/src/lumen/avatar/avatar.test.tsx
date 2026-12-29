// Her page (ADR 0128): three questions under her line, each kept the moment it is answered and worn by the window at
// once; what is only looked at is kept nowhere. She is the one the frame made (her/Her.tsx), over a stage that draws nothing
// (meeting/testing/quiet.ts).
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import { DaemonError } from "../../lib/daemon";
import type { LookBody, SettingsView } from "../../lib/contract";
import { parseHash, toHash } from "../../main/route";
import { resetMain, useMain } from "../../main/store";
import { tidy } from "../../testing/tidy";
import { Her } from "../her/Her";
import { useHer } from "../her/store";
import { setLocale } from "../locale/t";
import { ALL_FORMS } from "../meeting/forms";
import { settings } from "../meeting/testing/daemon";
import { quietLine, quietStage } from "../meeting/testing/quiet";
import type { Light } from "../meeting/types";
import { persistToSettings, setPrefsPersist, useLocalPrefs, useTrying } from "../prefs";
import { lookAfter } from "../settings/testing/look";
import { paletteAt } from "../theme/clock";
import { AvatarPlace } from "./AvatarPlace";
import { useKept } from "./now";

vi.mock("../../lib/api");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

/** Her files do not come. */
let slow = false;
/** There is no graphics card. */
let cardless = false;
const drawn = { size() {}, dispose() {} };
const made: { stage: ReturnType<typeof quietStage>; gone: boolean }[] = [];
vi.mock("../meeting/stage/stage", () => ({
  createStage: (_canvas: unknown, { light }: { light: Light }) => {
    const one = { stage: quietStage(light), gone: false };
    one.stage.card = !cardless;
    if (slow) one.stage.have = () => new Promise(() => {});
    made.push(one);
    return Object.assign(one.stage, drawn, { move() {}, paint() {}, detail: 0, soft: false, drawing: false, dispose: () => void (one.gone = true) });
  },
}));
vi.mock("../meeting/stage/line", () => ({ createLine: () => Object.assign(quietLine(), drawn, { frame() {}, light() {}, plain: false, goal: 400 }) }));

const scene = () => made.at(-1)!;
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const says = () => document.querySelector(".lm-mt-say")?.textContent?.trim() ?? "";
const page = () => screen.getByRole("region", { name: "Theming" });
const foot = () => within(screen.getByRole("navigation", { name: "What you can choose" }));
const sent = () => vi.mocked(api.setLook).mock.calls.map(([b]) => b);

/** Another question is asked, and its cards hang there: what hung there goes, and the next comes out of the line. */
async function ask(step: string) {
  act(() => useMain.setState({ route: parseHash(`#avatar/${step}`) }));
  await pass(350);
  await pass(20);
}

/** The page as the shell shows it: the step comes from the address, and she from the frame. */
function Page({ gone = false }: { gone?: boolean }) {
  const route = useMain((s) => s.route);
  const { palette } = useKept();
  return (
    <>
      {gone ? null : <AvatarPlace project={null} phase={null} step={route.view === "avatar" ? route.step : null} />}
      <Her palette={palette} />
    </>
  );
}

async function open(hash: string, view: SettingsView = settings()) {
  useMain.setState({ settings: view, route: parseHash(hash) });
  const shown = render(<Page />);
  await act(() => vi.dynamicImportSettled());
  await pass(1500);
  return shown;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "requestAnimationFrame", "cancelAnimationFrame", "performance", "Date"] });
  // jsdom measures nothing: her words are nowhere on the page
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
  slow = cardless = false;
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

  it("lets the birds of the flock begin under the bar, whatever is asked", async () => {
    const bar = document.head.appendChild(document.createElement("style"));
    bar.textContent = "[data-lumen] { --lm-bar: 58px }";
    try {
      await open("#avatar");
      // the line is at .58 of the window for her form, and at .655 for her light
      expect(scene().stage.goals.near).toBeCloseTo(1 - 58 / (0.58 * innerHeight), 5);
      act(() => useMain.setState({ route: parseHash("#avatar/light") }));
      await pass(500);
      expect(scene().stage.goals.near).toBeCloseTo(1 - 58 / (0.655 * innerHeight), 5);
    } finally {
      bar.remove();
    }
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

  it("lets one thing follow the other: she comes, and then she speaks", async () => {
    await open("#avatar");
    let ready = () => {};
    vi.spyOn(scene().stage, "have").mockImplementation(() => new Promise<void>((done) => (ready = done)));
    fireEvent.click(screen.getByRole("radio", { name: /^Stone/ }));
    await pass(1500);
    expect([scene().stage.form, says()]).toEqual(["flock", "How do you want to see me?"]);
    ready();
    await pass(1500);
    expect([scene().stage.form, says()]).toEqual(["stone", "Quiet as stone, until I talk."]);
  });

  it("asks the next question on its page, and says nothing any more about a form chosen on the last", async () => {
    await open("#avatar");
    let ready = () => {};
    vi.spyOn(scene().stage, "have").mockImplementation(() => new Promise<void>((done) => (ready = done)));
    fireEvent.click(screen.getByRole("radio", { name: /^Stone/ }));
    await pass(100);
    act(() => useMain.setState({ route: parseHash("#avatar/light") }));
    await pass(1500);
    const asks = says();
    ready();
    await pass(1500);
    expect(scene().stage.form).toBe("stone");
    expect(says()).toBe(asks);
  });

  it("says that she cannot be drawn here, and not that this one is missing, without a graphics card", async () => {
    cardless = true;
    await open("#avatar");
    expect(says()).toBe("This computer can't draw me right now. What you choose here, I keep.");
    expect(foot().getAllByRole("link")).toHaveLength(3); // everything can be chosen all the same
  });

  it("asks without her when she takes too long", async () => {
    slow = true;
    useMain.setState({ settings: settings(), route: parseHash("#avatar") });
    render(<Page />);
    await act(() => vi.dynamicImportSettled());
    await pass(600);
    expect(says()).toBe("");
    await pass(1500);
    expect([scene().stage.form, says()]).toEqual([null, "How do you want to see me?"]);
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

  it("does not speak as a form that was refused once the one before stands there again", async () => {
    await open("#avatar");
    let refuse: (why: Error) => void = () => {};
    vi.mocked(api.setLook).mockImplementationOnce(() => new Promise((_, no) => (refuse = no)));
    let ready = () => {};
    vi.spyOn(scene().stage, "have").mockImplementationOnce(() => new Promise<void>((done) => (ready = done)));
    fireEvent.click(screen.getByRole("radio", { name: /^Stone/ }));
    await pass(100);
    refuse(new DaemonError(400, "bad_request", "That form is not known here."));
    await pass(100);
    ready();
    await pass(1500);
    expect([page().dataset.her, scene().stage.form]).toEqual(["flock", "flock"]);
    expect(says()).toBe("How do you want to see me?");
  });

  it("takes the last light that was touched, and speaks once it has broken", async () => {
    await open("#avatar/light");
    const asks = says();
    fireEvent.click(screen.getByRole("radio", { name: /^Day/ }));
    fireEvent.click(screen.getByRole("radio", { name: /^Dusk/ }));
    await pass(300);
    expect(says()).toBe(asks);
    await pass(2500);
    expect(sent()).toEqual([{ palette: "dune", light_by: "hand" }]);
    expect([page().dataset.light, scene().stage.light]).toEqual(["dusk", "dusk"]);
    expect(says()).not.toBe(asks);
  });

  it("marks the light that was touched at once, and stands in it when she is ready for it", async () => {
    await open("#avatar/light");
    const checked = () => screen.getAllByRole("radio").filter((c) => c.getAttribute("aria-checked") === "true").map((c) => c.dataset.card);
    let ready = () => {};
    vi.spyOn(scene().stage, "have").mockImplementation(() => new Promise<void>((done) => (ready = done)));
    fireEvent.click(screen.getByRole("radio", { name: /^Day/ }));
    expect([checked(), page().dataset.light]).toEqual([["day"], "night"]);
    ready();
    await pass(1500);
    expect([checked(), page().dataset.light]).toEqual([["day"], "day"]);
    // the way back is refused: the card says what is kept
    vi.mocked(api.setLook).mockRejectedValueOnce(new DaemonError(400, "bad_request", "Not now."));
    fireEvent.click(screen.getByRole("radio", { name: /^By your clock/ }));
    expect(checked()).toEqual(["clock"]);
    await pass(1500);
    expect(checked()).toEqual(["day"]);
    // and the one that is there is taken back while another is on its way
    fireEvent.click(screen.getByRole("radio", { name: /^Night/ }));
    fireEvent.click(screen.getByRole("radio", { name: /^Day/ }));
    ready();
    await pass(1500);
    expect([checked(), page().dataset.light]).toEqual([["day"], "day"]);
  });

  it("says the same at the foot as on the card, from the click on, and takes both back together when it is refused", async () => {
    await open("#avatar/light");
    const card = () => screen.getAllByRole("radio").find((c) => c.getAttribute("aria-checked") === "true")!.dataset.card;
    const said = () => [card(), foot().getByRole("link", { name: /^Her light/ }).querySelector("b")!.textContent];
    let ready = () => {};
    vi.spyOn(scene().stage, "have").mockImplementation(() => new Promise<void>((done) => (ready = done)));
    fireEvent.click(screen.getByRole("radio", { name: /^Day/ }));
    expect([said(), page().dataset.light]).toEqual([["day", "Day"], "night"]);
    // it breaks before the daemon has said whether it keeps it
    let refuse: (why: Error) => void = () => {};
    vi.mocked(api.setLook).mockImplementationOnce(() => new Promise((_, no) => (refuse = no)));
    ready();
    await pass(1500);
    expect([said(), page().dataset.light]).toEqual([["day", "Day"], "day"]);
    refuse(new DaemonError(400, "bad_request", "Not now."));
    await pass(100);
    expect([said(), page().dataset.light]).toEqual([["night", "Night"], "night"]);
    let no: (why: Error) => void = () => {};
    vi.mocked(api.setLook).mockImplementationOnce(() => new Promise((_, refused) => (no = refused)));
    fireEvent.click(screen.getByRole("radio", { name: /^By your clock/ }));
    expect(said()).toEqual(["clock", "By your clock"]);
    no(new DaemonError(400, "bad_request", "Not now."));
    await pass(100);
    expect(said()).toEqual(["night", "Night"]);
  });

  it("does not let the clock take back a light that was touched after it", async () => {
    vi.setSystemTime(new Date(2026, 11, 27, 23));
    await open("#avatar/light");
    let kept: (view: SettingsView) => void = () => {};
    vi.mocked(api.setLook).mockImplementationOnce(() => new Promise((done) => (kept = done)));
    fireEvent.click(screen.getByRole("radio", { name: /^By your clock/ }));
    await pass(50);
    fireEvent.click(screen.getByRole("radio", { name: /^Day/ }));
    const now = useMain.getState().settings!;
    kept({ ...now, look: lookAfter(now.look, { light_by: "clock" }) });
    await pass(1500);
    expect(page().dataset.light).toBe("day");
    expect(screen.getByRole("radio", { name: /^Day/ }).getAttribute("aria-checked")).toBe("true");
  });

  it("makes her ready for the light a hand or the keyboard rests on, and not for one that is only passed", async () => {
    vi.setSystemTime(new Date(2026, 11, 27, 12));
    await open("#avatar/light");
    const have = vi.spyOn(scene().stage, "have");
    const card = (name: RegExp) => screen.getByRole("radio", { name });
    fireEvent.pointerEnter(card(/^Day/));
    await pass(60);
    fireEvent.pointerLeave(card(/^Day/));
    await pass(300);
    expect(have).not.toHaveBeenCalled();
    fireEvent.pointerEnter(card(/^Day/));
    await pass(200);
    expect(have.mock.calls).toEqual([["flock", "day"]]);
    fireEvent.pointerLeave(card(/^Day/));
    // the clock's light is the one of this hour
    act(() => card(/^By your clock/).focus());
    await pass(120); // and all of this before the cards have hung there long enough for her to be made ready anyway
    expect(have).toHaveBeenCalledTimes(2);
    expect(have).toHaveBeenLastCalledWith("flock", "day");
    expect(sent()).toEqual([]);
  });

  it("makes her ready for the other light once the question of it stands there, and gives that back when it is left", async () => {
    await open("#avatar");
    const have = vi.spyOn(scene().stage, "have");
    const keep = vi.spyOn(scene().stage, "keep");
    await ask("light");
    await pass(600);
    // the cards are still on their way
    expect(have).not.toHaveBeenCalled();
    await pass(150);
    expect(have.mock.calls).toEqual([["flock", "day"]]);
    expect(keep).not.toHaveBeenCalled();
    await ask("colour");
    expect(keep).toHaveBeenCalledOnce();
  });

  it("gives her other body back also when it comes after the question was left", async () => {
    await open("#avatar");
    let ready = () => {};
    vi.spyOn(scene().stage, "have").mockImplementation(() => new Promise<void>((done) => (ready = done)));
    await ask("light");
    await pass(750);
    await ask("colour");
    const keep = vi.spyOn(scene().stage, "keep");
    ready();
    await pass(10);
    expect(keep).toHaveBeenCalledOnce();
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
    await pass(100);
    expect(page().style.getPropertyValue("--lm-own-hue")).toBe("86");
    fireEvent.pointerLeave(amber);
    await pass(100);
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

  it("wears the colour Battoulah brings until the person chooses one, and says whose it is", async () => {
    const view = settings();
    await open("#avatar/colour", { ...view, look: { ...view.look, form: "battoulah" } });
    expect(page().style.getPropertyValue("--lm-own-hue")).toBe("300");
    const bead = screen.getByRole<HTMLInputElement>("slider", { name: "Your colour, along the line" });
    expect([bead.value, bead.getAttribute("aria-valuetext")]).toEqual(["300", "Her own"]);
    const hers = screen.getByRole("radio", { name: "Her own" });
    expect(hers.getAttribute("aria-checked")).toBe("true");
    expect(foot().getByText("Her own")).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Jade" }));
    await pass(500);
    expect(page().style.getPropertyValue("--lm-own-hue")).toBe("172");
    fireEvent.click(hers);
    await pass(1500);
    expect(sent()).toEqual([{ accent: 172 }, { accent: "own" }]);
    expect(page().style.getPropertyValue("--lm-own-hue")).toBe("300");
    expect(says()).toBe("Then wear mine.");
  });

  it("slides the colour along the line: worn on the way, kept when the bead is let go", async () => {
    await open("#avatar/colour");
    const bead = screen.getByRole("slider", { name: "Your colour, along the line" });
    expect(bead.getAttribute("aria-valuetext")).toBe("The light's own");
    fireEvent.change(bead, { target: { value: "300" } });
    fireEvent.change(bead, { target: { value: "330" } });
    // the bead is there at once, and the window with one of the next pictures
    expect(bead.getAttribute("aria-valuetext")).toBe("Orchid");
    await pass(40);
    expect(useTrying.getState()).toEqual({ accent: 330 });
    expect(sent()).toEqual([]);
    fireEvent.pointerUp(bead);
    await pass(500);
    expect(sent()).toEqual([{ accent: 330 }]);
    expect(useTrying.getState()).toEqual({});
  });

  it("gives back what was only tried on when it goes, and leaves her to the window", async () => {
    const { rerender } = await open("#avatar/colour");
    fireEvent.pointerEnter(screen.getByRole("radio", { name: "Rose" }));
    await pass(100);
    expect(useTrying.getState()).toEqual({ accent: 12 });
    expect(useHer.getState().her!.seat).toBe("avatar");
    rerender(<Page gone />);
    // she is the window's: her seat here is empty, and nobody loads her again for the next page
    expect([useHer.getState().her!.seat, made.map((m) => m.gone)]).toEqual([null, [false]]);
    expect(useTrying.getState()).toEqual({});
  });

  it("asks and keeps all the same where she cannot be drawn", async () => {
    vi.stubGlobal("WebGL2RenderingContext", undefined);
    await open("#avatar");
    expect([says(), made]).toEqual(["How do you want to see me?", []]);
    fireEvent.click(screen.getByRole("radio", { name: /^Stone/ }));
    await pass(1500);
    expect(sent()).toEqual([{ form: "stone" }]);
    expect(page().dataset.her).toBe("stone");
  });
});
