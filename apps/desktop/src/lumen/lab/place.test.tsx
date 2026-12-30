// Think lab in the window, over a simulated daemon: the door that begins a design, the design at its
// project's address, one question answered with one click, what was done and the way back, the person's own
// words from either box, and every reason why nothing happens. How it looks is held by the real window
// (scripts/lab_walk.mjs, scripts/stage.mjs).
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import { LAB_SENTENCE_MAX, LAB_WORDS_MAX, type AppEvent, type Lab, type SpaceSummary } from "../../lib/contract";
import * as daemon from "../../lib/daemon";
import { lumenRoute } from "../../main/route";
import { useMain } from "../../main/store";
import { setLocale } from "../locale/t";
import { useLocalPrefs } from "../prefs";
import { resetShell } from "../shell/state";
import { resetTurn } from "../shell/turn";
import { resetVoice } from "../shell/words";
import { panels, resetLab, useLab } from "./store";
import { askFor, FakeLab } from "./testing/fake";
import { show } from "./views/Switch";
import { LABS } from "./testing/variants";
import { openShell } from "../../testing/shell";

vi.mock("../../lib/api");
vi.mock("./views/CanvasView", () => import("./testing/plain"));
vi.mock("../../lib/windows");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const first: Lab = { ...LABS.first, tools: { ...LABS.first.tools, search: { on: false } }, asks: [askFor("one", "a_creatures", "p_roles"), askFor("two", "a_fights")], doing: [], last: undefined };
const space: SpaceSummary = { id: first.space_id, name: "Lighthouse keepers (simulated)", brief: first.sentence, apps: [], hue: 205, created: "2026-12-26T09:00:00Z", updated: "2026-12-26T09:00:00Z", counts: { episodes: 0, facts: 0 }, lab: true };

let d: FakeLab;
async function open(lab: Lab = first, hash = `#p/${space.id}/use`) {
  d = new FakeLab(lab);
  vi.mocked(daemon.subscribe).mockImplementation((fn: (e: AppEvent) => void) => d.subscribe(fn));
  await openShell(hash, { spaces: [space] });
  await act(async () => undefined);
}
/** The words that are seen: a button waiting for a reason to be there is not. */
const said = (el: HTMLElement) => {
  const copy = el.cloneNode(true) as HTMLElement;
  for (const gone of copy.querySelectorAll("[hidden]")) gone.remove();
  return copy.textContent;
};
const panel = () => screen.getByRole("region", { name: "Athena" });
const press = (name: string | RegExp, within_: HTMLElement = document.body) => act(async () => void fireEvent.click(within(within_).getByRole("button", { name })));
const option = (name: RegExp) => within(panel()).getByRole("button", { name });
const heading = () => panel().querySelector(".lm-dc-q__ask")!.textContent;
const box = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Ask Athena" });
const typed = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const underlined = () => [...document.querySelectorAll<HTMLElement>("[data-plain-view] [data-asked]")].map((e) => e.dataset.rove);

beforeEach(() => {
  show("canvas");
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  resetLab();
  panels.set(space.id, true); // the question stands open
  vi.mocked(api.setActiveSpace).mockImplementation(async (id) => ({ space_id: id }));
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.labs).mockResolvedValue([]);
  vi.mocked(api.usageSettings).mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.restoreAllMocks();
  setLocale("en");
});

describe("the door", () => {
  it("begins a design from one sentence and opens it", async () => {
    await open(first, "#lab");
    vi.mocked(api.startLab).mockResolvedValue({ ...LABS.empty, space_id: space.id });
    vi.mocked(api.spaces).mockResolvedValue([space]);
    const sentence = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "What do you want to design?" });
    expect(document.activeElement).toBe(sentence);
    // too long is said beside it, and nothing is cut
    const long = "a".repeat(LAB_SENTENCE_MAX + 3);
    typed(sentence, long);
    await act(async () => void fireEvent.keyDown(sentence, { key: "Enter" }));
    expect([screen.getByRole("alert").textContent, sentence.value]).toEqual([`3 letters too many: ${LAB_SENTENCE_MAX} fit here. Nothing was cut.`, long]);
    expect(api.startLab).not.toHaveBeenCalled();
    typed(sentence, "  A game about keepers  ");
    await act(async () => void fireEvent.keyDown(sentence, { key: "Enter" }));
    expect(api.startLab).toHaveBeenCalledWith({ sentence: "A game about keepers" });
    await waitFor(() => expect(window.location.hash).toBe(`#p/${space.id}`));
  });

  it("keeps the sentence where it was refused, with the reason", async () => {
    await open(first, "#lab");
    vi.mocked(api.startLab).mockRejectedValue(new daemon.DaemonError(409, "space_limit" as never, "You have as many projects as you allow."));
    typed(screen.getByRole("textbox", { name: "What do you want to design?" }), "A game");
    await press("Begin");
    expect(screen.getByRole("alert").textContent).toBe("You have as many projects as you allow.");
    expect(screen.getByRole<HTMLTextAreaElement>("textbox", { name: "What do you want to design?" }).value).toBe("A game");
  });

  it("lists the designs there are, each a way in", async () => {
    vi.mocked(api.labs).mockResolvedValue([{ space_id: space.id, name: space.name, sentence: first.sentence, areas: 3, points: 14, updated: "2026-12-26T09:00:00Z" }]);
    await open(first, "#lab");
    await press(/Lighthouse keepers.*3 areas, 14 points/);
    expect(window.location.hash).toBe(`#p/${space.id}`);
  });
});

describe("a design at its project's address", () => {
  it("stands whole, without a project's steps, and sends nothing to her chat", async () => {
    await open();
    expect(document.querySelector("[data-plain-view]")).not.toBeNull();
    expect(document.querySelector(".lm-stepper")).toBeNull();
    expect(d.asked).toEqual(["read", "think", "rounds"]);
    expect(api.conversation).not.toHaveBeenCalled();
  });

  it("begins with the sentence, what she is on, for how long, and a way to stop her", async () => {
    await open({ ...LABS.empty, space_id: space.id, asks: [], doing: [{ id: "d", what: "asks", since: new Date(Date.now() - 7500).toISOString() }] });
    expect(screen.getByRole("heading", { name: LABS.empty.sentence })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Athena" })).toBeNull();
    expect(screen.getByText("for 7 seconds")).toBeTruthy();
    await press("Stop");
    expect(d.asked).toContain("stop");
    await press("Prepare the next question");
    expect(d.asked[d.asked.length - 1]).toBe("think");
  });
});

describe("one question", () => {
  it("has everything to decide it, and goes with one click", async () => {
    await open();
    expect(within(panel()).getByRole("heading", { name: "(Simulated) one?" })).toBeTruthy();
    expect(option(/Yes to one/).textContent).toBe("Yes to oneIt gives more and costs time.I would take this. Because of one.");
    expect(option(/No to one/).textContent).not.toContain("I would take this.");
    expect(screen.queryByRole("button", { name: /Send answers/ })).toBeNull();
    option(/Yes to one/).focus();
    await press(/Yes to one/, panel());
    const told = screen.getByRole("region", { name: "What you last did" });
    expect(said(told)).toBe("You chose “Yes to one”.Take it backNew: Point of one.");
    // the next one stands under it, and the keyboard goes on from it, not from one of its answers
    expect(document.activeElement).toBe(within(panel()).getByRole("heading", { name: "(Simulated) two?" }));
  });

  it("the next question's answer that came under a resting hand is not pointed at until the hand moves or a key is on it", async () => {
    await open();
    await press(/Yes to one/, panel());
    const under = option(/No to two/);
    fireEvent.pointerEnter(under);
    expect(under.dataset.over).toBeUndefined();
    fireEvent.focus(under);
    expect(under.dataset.over).toBe("");
  });

  it("is not answered by the second half of a double click", async () => {
    await open();
    await act(async () => void fireEvent.click(option(/Yes to one/), { detail: 1 }));
    await act(async () => void fireEvent.click(option(/Yes to two/), { detail: 2 }));
    expect(d.asked.filter((r) => r === "answer")).toHaveLength(1);
  });

  it("is not answered by a hand that lay still while it came, and an answer that came under it steps aside", async () => {
    await open();
    const moves = (y: number) => fireEvent(window, Object.defineProperty(new MouseEvent("pointermove", { clientX: 300, clientY: y, bubbles: true }), "movementY", { value: 4 }));
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const i = this.classList.contains("lm-lab-opt") ? [...this.parentElement!.children].indexOf(this) : -1;
      return (i < 0 ? { left: 0, right: 0, top: 0, bottom: 0 } : { left: 200, right: 500, top: 100 + i * 100, bottom: 190 + i * 100 }) as DOMRect;
    });
    moves(120);
    await act(async () => new Promise<void>((r) => setTimeout(r, 5)));
    await act(async () => void fireEvent.click(option(/Yes to one/), { detail: 1 }));
    await waitFor(() => expect(heading()).toBe("(Simulated) two?"));
    // all it lay on is a gap now, and those before it stand where they stood
    expect(option(/Yes to two/).style.marginBlockStart).toBe("26px");
    expect(option(/No to two/).style.marginBlockStart).toBe("");
    await act(async () => void fireEvent.click(option(/Yes to two/), { detail: 1 }));
    expect(d.asked.filter((r) => r === "answer")).toHaveLength(1);
    await act(async () => new Promise<void>((r) => setTimeout(r, 5)));
    moves(150);
    await act(async () => void fireEvent.click(option(/Yes to two/), { detail: 1 }));
    expect(d.asked.filter((r) => r === "answer")).toHaveLength(2);
  });

  it("underlines only what the option pointed at would change", async () => {
    await open();
    expect(underlined()).toEqual(["p_roles"]);
    fireEvent.pointerEnter(option(/Yes to one/));
    fireEvent.focus(option(/Yes to one/));
    expect(underlined()).toEqual([]);
    fireEvent.focus(option(/No to one/));
    expect(underlined()).toEqual(["p_roles"]);
  });

  it("says what is shaken, on what it rested, and what did not fit", async () => {
    await open();
    const real = vi.mocked(api.answerLab).getMockImplementation()!;
    vi.mocked(api.answerLab).mockImplementation(async (...a) => {
      const moved = await real(...a);
      return { ...moved, round: { ...moved.round, dropped: 2 } };
    });
    await press(/No to one/, panel());
    const told = screen.getByRole("region", { name: "What you last did" }).textContent;
    expect(told).toContain("rested on Three jobs: guard, striker, helper. Look at them again.");
    expect(told).toContain("2 changes did not fit and were left out.");
  });

  it("can be put away, taken back, and taken back once more", async () => {
    await open();
    await press(/Yes to one/, panel());
    await press("Not now", panel());
    expect(panel().textContent).toContain("Put aside: “(Simulated) two?”");
    await press("Take it back", panel());
    expect(within(panel()).getByRole("heading", { name: "(Simulated) two?" })).toBeTruthy();
    // what goes next is named before it goes
    await press("Take back “Yes to one” too", panel());
    expect(within(panel()).getByRole("heading", { name: "(Simulated) one?" })).toBeTruthy();
    expect(panel().textContent).toContain("Taken back: “Yes to one”.");
    expect(screen.queryByRole("button", { name: /^Take/ })).toBeNull();
  });

  it("keeps the place of a picture that is being drawn, and never waits for it", async () => {
    const one = askFor("one", "a_creatures");
    await open({ ...first, tools: { ...first.tools, pictures: { on: true } }, asks: [{ ...one, kind: "look", options: one.options.map((o) => ({ ...o, draw: "a sea" })) }] });
    expect(screen.getAllByText("Being drawn")).toHaveLength(2);
    await press(/Yes to one/, panel());
    expect(d.asked).toContain("answer");
  });

  it("about the look says once, quietly, that nothing draws", async () => {
    await open({ ...first, tools: { ...first.tools, pictures: { on: false, why: "Pictures for a design are off in Settings." } }, asks: [{ ...askFor("one", "a_creatures"), kind: "look" }] });
    expect(screen.getAllByText("Pictures for a design are off in Settings.")).toHaveLength(1);
    await press("Open Settings", panel());
    expect(window.location.hash).toBe("#settings/lab");
  });
});

describe("the person's own words", () => {
  it("answer the question in its own box, which holds them until they are taken", async () => {
    await open();
    await press("In my own words", panel());
    const own = within(panel()).getByRole<HTMLTextAreaElement>("textbox");
    expect(document.activeElement).toBe(own);
    typed(own, "a".repeat(LAB_WORDS_MAX + 1));
    expect(within(panel()).getByRole("alert").textContent).toBe(`1 letter too many: 2,000 fit here. Nothing was cut.`);
    await act(async () => void fireEvent.keyDown(own, { key: "Enter" }));
    expect(api.sayInLab).not.toHaveBeenCalled();
    typed(own, "Neither: both at once");
    await act(async () => void fireEvent.keyDown(own, { key: "Enter" }));
    expect(api.sayInLab).toHaveBeenCalledWith(space.id, { text: "Neither: both at once", ask_id: "one" });
    expect(within(panel()).getByText("Athena is reading what you said")).toBeTruthy();
    await act(async () => d.reading!.fail(503, "Say it another way."));
    expect(within(panel()).getByRole("alert").textContent).toBe("Say it another way.");
    expect(within(panel()).getByRole<HTMLTextAreaElement>("textbox").value).toBe("Neither: both at once");
  });

  it("left for the answers wait there, and the keyboard goes on from the question", async () => {
    await open();
    await press("In my own words", panel());
    typed(within(panel()).getByRole("textbox"), "Half a thought");
    await act(async () => void fireEvent.keyDown(within(panel()).getByRole("textbox"), { key: "Escape" }));
    expect(within(panel()).queryByRole("textbox")).toBeNull();
    expect(document.activeElement).toBe(within(panel()).getByRole("heading", { name: "(Simulated) one?" }));
    await press("In my own words", panel());
    expect(within(panel()).getByRole<HTMLTextAreaElement>("textbox").value).toBe("Half a thought");
  });

  it("go from the question box to her reading with what was pointed at, never to her chat", async () => {
    await open();
    await act(async () => void fireEvent.click(document.querySelector('[data-rove="p_crew"]')!, { altKey: true }));
    typed(box(), "Make it five");
    await act(async () => void fireEvent.submit(box().closest("form")!));
    expect(api.sayInLab).toHaveBeenCalledWith(space.id, { text: "Make it five", about: ["p_crew"] });
    expect(daemon.streamRun).not.toHaveBeenCalled();
    expect(box().value).toBe("");
    await act(async () => d.reading!.read([{ do: "point_change", id: "p_crew", name: "A crew is five creatures" }], "Five it is."));
    expect(said(screen.getByRole("region", { name: "What you last did" }))).toBe("You said “Make it five”Take it backFive it is.Changed: A crew is five creatures.");
  });

  it("come back into the box with what they pointed at when they were not taken", async () => {
    await open();
    await act(async () => void fireEvent.click(document.querySelector('[data-rove="p_crew"]')!, { altKey: true }));
    typed(box(), "Make it five");
    await act(async () => void fireEvent.submit(box().closest("form")!));
    await act(async () => d.reading!.fail(409, "You took a step back while Athena read this, so nothing changed. Say it again."));
    expect(box().value).toBe("Make it five");
    expect([...document.querySelectorAll(".lm-ref")].map((r) => r.textContent)).toEqual(["A crew is four creatures"]);
    expect(within(panel()).getByRole("alert").textContent).toContain("You took a step back while Athena read this");
  });
});

describe("what is not sent yet", () => {
  const other: SpaceSummary = { ...space, id: "s_other", name: "Harbour (simulated)" };
  it("stays with its project while the person is in another, with what they pointed at", async () => {
    d = new FakeLab(first);
    await openShell(`#p/${space.id}/use`, { spaces: [space, other] });
    await act(async () => undefined);
    await act(async () => void fireEvent.click(document.querySelector('[data-rove="p_crew"]')!, { altKey: true }));
    typed(box(), "Make it five");
    await act(async () => window.location.assign("#p/s_other/use"));
    await waitFor(() => expect(document.querySelector(".lm-lab")).toBeNull());
    expect(box().value).toBe("");
    expect(document.querySelectorAll(".lm-ref")).toHaveLength(0);
    typed(box(), "Something for the harbour");
    await act(async () => window.location.assign(`#p/${space.id}/use`));
    await waitFor(() => expect(document.querySelector(".lm-lab")).not.toBeNull());
    expect(box().value).toBe("Make it five");
    expect([...document.querySelectorAll(".lm-ref")].map((r) => r.textContent)).toEqual(["A crew is four creatures"]);
  });
});

describe("the key that takes back", () => {
  const key = (on: Element = document.body) => act(async () => void fireEvent.keyDown(on, { key: "z", ctrlKey: true }));
  it("works wherever the keyboard is, and in a field it is the field's own", async () => {
    await open();
    await press(/Yes to one/, panel());
    typed(box(), "Half a thou");
    await key(box());
    expect(api.undoInLab).not.toHaveBeenCalled();
    await key();
    expect(api.undoInLab).toHaveBeenCalledTimes(1);
    expect(useLab.getState().ask).toBe("one");
  });

  it("asks first about a step from before this sitting", async () => {
    await open({ ...first, rounds: 4, last: { id: "r_4", n: 4, at: "2026-12-25T10:00:00Z", source: "answer", changed: [], ask: "(Simulated) How big?", answer: "Small" } });
    await key();
    expect(api.undoInLab).not.toHaveBeenCalled();
    expect(within(panel()).getByRole("alertdialog")).not.toBeNull();
  });
});

describe("a question the person caused", () => {
  const clash = { id: "c_new", a: "p_roles", b: "p_crew", why: "x" };
  /** Their answer brings two points against each other, and the question that settles it. */
  const clashes = () => {
    const real = vi.mocked(api.answerLab).getMockImplementation()!;
    vi.mocked(api.answerLab).mockImplementation(async (...a) => {
      const moved = await real(...a);
      d.lab.clashes = [...d.lab.clashes, clash];
      d.lab.asks = [{ ...askFor("settle", "a_creatures", "p_roles"), clash: clash.id }, ...d.lab.asks];
      moved.round.changed.push({ id: clash.a, what: "clash" }, { id: clash.b, what: "clash" });
      return { ...moved, lab: structuredClone(d.lab) };
    });
  };

  it("stands there at once, and the one it took the place of comes after it", async () => {
    await open({ ...first, clashes: [] });
    clashes();
    await press(/Yes to one/, panel());
    expect(heading()).toBe("(Simulated) settle?");
    expect(useLab.getState().lab!.asks.map((a) => a.id)).toContain("two");
  });

  it("takes the place of the one on show when it comes, unless they are writing to that one", async () => {
    await open();
    await act(async () => d.move((l) => void (l.asks = [{ ...askFor("wanted", "a_fights"), asked_for: true }, ...l.asks])));
    await waitFor(() => expect(heading()).toBe("(Simulated) wanted?"));
    // a click on its way to the question that stood there is not taken for an answer to this one
    await act(async () => void fireEvent.click(option(/Yes to wanted/), { detail: 1 }));
    expect(d.asked).not.toContain("answer");
    act(() => useLab.setState({ came: 0 }));
    await press(/Yes to wanted/, panel());
    expect(heading()).toBe("(Simulated) one?");
  });

  it("waits behind their own words, and is the next one", async () => {
    await open();
    await press("In my own words", panel());
    typed(within(panel()).getByRole("textbox"), "Half a thought");
    await act(async () => d.move((l) => void (l.asks = [...l.asks, { ...askFor("wanted", "a_fights"), asked_for: true }])));
    await waitFor(() => expect(useLab.getState().behind).toEqual(["wanted"]));
    expect(heading()).toBe("(Simulated) one?");
    expect(within(panel()).getByRole<HTMLTextAreaElement>("textbox").value).toBe("Half a thought");
    await act(async () => void fireEvent.keyDown(within(panel()).getByRole("textbox"), { key: "Escape" }));
    await press("Not now", panel());
    expect(heading()).toBe("(Simulated) wanted?");
  });
});

describe("a question about looks", () => {
  const one = askFor("one", "a_creatures");
  const src = (id: string) => `/spaces/x/pictures/pic_${id}`;
  const withPictures = (n = 2): Lab => ({
    ...first,
    tools: { ...first.tools, pictures: { on: true } },
    asks: [{ ...one, kind: "look", options: one.options.map((o, i) => ({ ...o, draw: "a sea", ...(i < n ? { picture: { src: src(o.id), alt: `The sea of ${o.label}`, origin: "generated" as const } } : {}) })) }, askFor("two", "a_fights")],
  });
  const sheet = () => document.querySelector<HTMLElement>('.lm-lab-page[data-kind="looks"]');
  const look = (name: RegExp) => within(sheet()!).getByRole("button", { name });
  beforeEach(() => {
    Object.assign(URL, { createObjectURL: vi.fn(() => "blob:one"), revokeObjectURL: vi.fn() });
    vi.mocked(api.spacePicture).mockResolvedValue(new Blob(["x"]));
  });

  it("shows its pictures large by itself, once, each with its name, its sentence and what drew it", async () => {
    await open(withPictures());
    // named apart from the panel, or the question would be read twice
    expect(sheet()!.getAttribute("aria-label")).toBe("The pictures, large");
    expect(within(sheet()!).getByRole("group", { name: "(Simulated) one?" })).toBeTruthy();
    expect(look(/Yes to one/).textContent).toContain("It gives more and costs time.");
    expect(within(sheet()!).getAllByText("Generated")).toHaveLength(2);
    // in the panel the small ones carry no mark on them
    expect(within(panel()).queryByText("Generated")).toBeNull();
    await press("Back to the whole");
    expect(sheet()).toBeNull();
    await act(async () => d.move((l) => void (l.areas[0]!.about = "Changed"), true));
    expect(sheet()).toBeNull();
    await press("See the pictures large: Yes to one", panel());
    expect(sheet()).toBeTruthy();
  });

  it("opened by itself, is a layer of its own: Escape closes it and leaves the panel", async () => {
    await open(withPictures());
    expect(document.activeElement).toBe(sheet());
    await act(async () => void fireEvent.keyDown(document.activeElement!, { key: "Escape" }));
    expect(sheet()).toBeNull();
    expect(document.activeElement).toBe(within(panel()).getByRole("heading", { name: "(Simulated) one?" }));
  });

  it("marks an option in both places, and a click on a picture is the answer", async () => {
    await open(withPictures());
    fireEvent.pointerEnter(look(/No to one/));
    expect(option(/^The sea of No to one/).dataset.over).toBe("");
    fireEvent.pointerLeave(look(/No to one/));
    fireEvent.pointerEnter(option(/^The sea of Yes to one/));
    expect(look(/Yes to one/).dataset.over).toBe("");
    await act(async () => void fireEvent.click(look(/No to one/), { detail: 1 }));
    expect(api.answerLab).toHaveBeenCalledWith(space.id, { ask_id: "one", option_id: "one_no" });
    expect(sheet()).toBeNull();
    expect(within(panel()).getByRole("heading", { name: "(Simulated) two?" })).toBeTruthy();
  });

  it("keeps the place of one that is still being drawn and says so", async () => {
    await open(withPictures(1));
    expect(look(/No to one/).textContent).toContain("Being drawn");
    expect(look(/Yes to one/).textContent).not.toContain("Being drawn");
  });

  it("does not open over a page the person has open", async () => {
    await open(withPictures(0));
    expect(sheet()).toBeNull();
    await act(async () => void fireEvent.click(document.querySelector('[data-rove="a_words"]')!));
    const pictured = withPictures();
    await act(async () => d.move((l) => void (l.asks = pictured.asks)));
    await waitFor(() => expect(useLab.getState().lab!.asks[0]!.options[0]!.picture).toBeTruthy());
    expect(sheet()).toBeNull();
    expect(screen.getByRole("region", { name: "Words into orders" })).toBeTruthy();
  });
});

describe("what comes by itself", () => {
  it("the first question is heard, and the keyboard goes on from it", async () => {
    await open({ ...LABS.empty, space_id: space.id, asks: [], doing: [{ id: "d", what: "asks", since: new Date().toISOString() }] });
    await act(async () => d.move((l) => void ((l.asks = [askFor("one", "a_creatures")]), (l.doing = []))));
    await waitFor(() => expect(document.activeElement).toBe(within(panel()).getByRole("heading", { name: "(Simulated) one?" })));
    expect(screen.getAllByRole("status").map((s) => s.textContent)).toContain("A question is ready: (Simulated) one?");
  });

  it("a later one leaves the keyboard where the person has it", async () => {
    await open({ ...first, asks: [] });
    box().focus();
    await act(async () => d.move((l) => void (l.asks = [askFor("one", "a_creatures")])));
    await waitFor(() => expect(within(panel()).getByRole("heading", { name: "(Simulated) one?" })).toBeTruthy());
    expect(document.activeElement).toBe(box());
  });

  it("what she looked up for the person stands where her other replies do, and takes no click meant for the question under it", async () => {
    await open({ ...first, tools: { ...first.tools, search: { on: true } } });
    typed(box(), "Look up how loud a storm is");
    await act(async () => void fireEvent.submit(box().closest("form")!));
    await act(async () => d.reading!.read([], "I look it up."));
    await act(async () => d.lookedUp("storm loudness", "Loud enough that nobody hears a bell."));
    const told = screen.getByRole("region", { name: "What you last did" });
    await waitFor(() => expect(said(told)).toBe("You said “Look up how loud a storm is”Take it backI looked up “storm loudness”.Loud enough that nobody hears a bell."));
    await act(async () => void fireEvent.click(option(/Yes to one/), { detail: 1 }));
    expect(d.asked).not.toContain("answer");
    act(() => useLab.setState((s) => ({ found: s.found && { ...s.found, came: 0 } })));
    await act(async () => void fireEvent.click(option(/Yes to one/), { detail: 1 }));
    expect(d.asked).toContain("answer");
  });

  it("she looks again when Settings close over the design, where a tool was set up", async () => {
    const one = askFor("one", "a_creatures");
    await open({ ...first, asks: [{ ...one, kind: "tool", options: [{ ...one.options[0]!, changes: [], opens: "pictures" }, { ...one.options[1]!, changes: [] }] }] });
    await press(/Yes to one.*Opens Settings/, panel());
    expect(window.location.hash).toBe("#settings/lab");
    d.asked = [];
    await act(async () => useMain.getState().navigate(lumenRoute(space.id, "use")));
    await waitFor(() => expect(d.asked).toEqual(["read", "think", "rounds"]));
  });
});

describe("why nothing comes", () => {
  const still: Lab = { ...first, asks: [] };
  it("is what did not work, with a way to try again", async () => {
    await open({ ...still, trouble: { what: "asks", reason: "Athena could not prepare the next question." } });
    expect(within(panel()).getByRole("alert").textContent).toContain("Athena could not prepare the next question.");
    await press("Try again", panel());
    expect(d.asked.filter((r) => r === "think")).toHaveLength(2);
  });

  it("is what runs low, said quietly, with where to change it and no way to try again", async () => {
    await open({ ...still, held: { reason: "Your plan is nearly used up, so Athena prepares nothing until there is room." } });
    expect(within(panel()).queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    await press("Open Settings", panel());
    await waitFor(() => expect(window.location.hash).toBe("#monitoring"), { timeout: 15_000 }); // where the cap is set
  });

  it("stands under the canvas while questions are ready", async () => {
    await open({ ...first, held: { reason: "This month's budget is used up." }, trouble: { what: "drafts", reason: "Athena could not draft ahead." } });
    expect(document.querySelector(".lm-lab-foot")!.textContent).toContain("This month's budget is used up.");
    expect(panel().textContent).not.toContain("budget");
  });

  it("is said in one line when the question being read left by itself", async () => {
    await open();
    await act(async () => d.move((l) => void (l.asks = l.asks.slice(1)), true));
    await waitFor(() => expect(panel().textContent).toContain("The question you were reading no longer fits the design. This one comes next."));
    expect(within(panel()).getByRole("heading", { name: "(Simulated) two?" })).toBeTruthy();
  });
});

describe("the panel made small", () => {
  it("leaves the last round and its way back under the canvas, and what the question is about marked", async () => {
    await open();
    await press("Make the panel small");
    expect(underlined()).toEqual(["p_roles"]);
    await press("A question for you");
    await press(/Yes to one/, panel());
    await press("Make the panel small");
    const foot = document.querySelector<HTMLElement>(".lm-lab-foot")!;
    expect(foot.textContent).toContain("You chose “Yes to one”.");
    await press("Take it back", foot);
    expect(useLab.getState().ask).toBe("one");
  });
});

describe("drafts, ideas and what was taken out", () => {
  it("are kept one at a time or all of an area at once", async () => {
    await open();
    await act(async () => void fireEvent.click(document.querySelector('[data-rove="p_example"]')!));
    screen.getByRole("button", { name: "Keep it" }).focus();
    await press("Keep it");
    // the focus stays on the page it was pressed on, so Escape steps out of it
    expect(document.activeElement).toBe(screen.getByRole("region", { name: "Each order shows an example" }));
    expect(api.keepInLab).toHaveBeenCalledWith(space.id, { ids: ["p_example"], keep: true });
    expect(said(panel())).toContain("You kept “Each order shows an example”.Take it backKept: Each order shows an example.");
  });

  it("an idea pointed at underlines what it would change", async () => {
    const idea = { ...LABS.whole.ideas[0]!, touches: ["p_crew", "p_beats"] };
    await open({ ...first, asks: [], ideas: [idea] });
    fireEvent.pointerOver(document.querySelector(`[data-rove="${idea.id}"]`)!);
    await waitFor(() => expect(underlined().sort()).toEqual(["p_beats", "p_crew"]));
  });

  it("are read on a page of their own and asked back in words", async () => {
    await open({ ...first, out: [{ id: "p_oil", name: "Oil is the one resource", why: "Nothing should run out." }] });
    await press("1 taken out");
    expect(screen.getByRole("region", { name: "Taken out" }).textContent).toContain("Nothing should run out.");
    await press("Ask for Oil is the one resource back");
    expect(box().value).toBe("Bring back “Oil is the one resource”.");
    expect(document.activeElement).toBe(box());
    expect(d.asked).not.toContain("say");
  });
});
