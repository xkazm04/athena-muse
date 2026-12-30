// The two ways she changes a design in the window, over a simulated daemon (ADR 0186): the pair of buttons at
// the question box, and what she would change as parts one takes or leaves one by one.
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { AppEvent, Lab, LabOffer, LabOfferPart, SpaceSummary } from "../../lib/contract";
import * as daemon from "../../lib/daemon";
import { useMain } from "../../main/store";
import { openShell } from "../../testing/shell";
import { setLocale } from "../locale/t";
import { useLocalPrefs } from "../prefs";
import { resetShell } from "../shell/state";
import { resetTurn } from "../shell/turn";
import { resetVoice } from "../shell/words";
import { linesOf, needing, partDid } from "./offers";
import { panels, resetLab } from "./store";
import { askFor, FakeLab } from "./testing/fake";
import { show } from "./views/Switch";
import { LABS } from "./testing/variants";

vi.mock("../../lib/api");
vi.mock("./views/CanvasView", () => import("./testing/plain"));
vi.mock("../../lib/windows");
vi.mock("../../theme/Backdrop", () => ({ Backdrop: () => null }));
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const first: Lab = { ...LABS.first, tools: { ...LABS.first.tools, search: { on: false } }, asks: [askFor("one", "a_creatures", "p_roles")], doing: [], last: undefined };
const space: SpaceSummary = { id: first.space_id, name: "Lighthouse keepers (simulated)", brief: first.sentence, apps: [], hue: 205, created: "2026-12-26T09:00:00Z", updated: "2026-12-26T09:00:00Z", counts: { episodes: 0, facts: 0 }, lab: true };
// not the one the question can change: that would take the question along
const [reworded, gone] = first.points.filter((p) => p.id !== "p_roles") as [Lab["points"][number], Lab["points"][number]];

const part = (id: string, changes: LabOfferPart["changes"], changed: LabOfferPart["changed"], needs?: string[]): LabOfferPart => ({ id, changes, changed, ...(needs ? { needs } : {}) });
const PARTS: LabOfferPart[] = [
  part("t_tower", [{ do: "point_add", id: "p_tower", area: "a_creatures", name: "A second tower", text: "It stands across the bay." }], [{ id: "p_tower", what: "new" }]),
  part("t_words", [{ do: "point_change", id: reworded.id, text: "Quite another thing." }], [{ id: reworded.id, what: "changed" }]),
  part("t_out", [{ do: "point_out", id: gone.id, why: "It does not fit." }], [{ id: gone.id, what: "out" }]),
];
const offer = (parts = PARTS, more: Partial<LabOffer> = {}): LabOffer => ({ id: "f_1", at: "2026-12-26T10:00:00Z", why: "words", said: "Two towers.", reply: "I would build a second tower.", parts, basis_rev: 1, ...more });
const asking = (parts?: LabOfferPart[]): Lab => ({ ...first, way: "ask", offer: offer(parts) });

let d: FakeLab;
async function open(lab: Lab = first) {
  d = new FakeLab(lab);
  vi.mocked(daemon.subscribe).mockImplementation((fn: (e: AppEvent) => void) => d.subscribe(fn));
  await openShell(`#p/${space.id}/use`, { spaces: [space] });
  await act(async () => undefined);
}
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const press = (name: string | RegExp) => act(async () => void fireEvent.click(button(name)));
const list = () => screen.getByRole("region", { name: "What I would change" });
const lines = () => within(list()).getAllByRole("listitem");
const states = () => lines().map((l) => l.dataset.done ?? "waits");
const told = () => document.querySelector(".lm-lab-way__says")!.textContent;
const marked = () => [...document.querySelectorAll<HTMLElement>("[data-plain-view] [data-asked]")].map((e) => e.dataset.rove);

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

describe("the two ways", () => {
  it("stand at the box she is written to, one of them pressed, and say once what each means", async () => {
    await open();
    const pair = screen.getByRole("group", { name: "How Athena changes the design" });
    expect(pair.closest(".lm-field")).toBe(screen.getByRole("textbox", { name: "Ask Athena" }).closest(".lm-field"));
    expect(button("Change it directly").getAttribute("aria-pressed")).toBe("true");
    expect(button("Ask me first").title).toBe("Ask me first");
    expect(told()).toBe("");
    await press("Ask me first");
    expect(button("Ask me first").getAttribute("aria-pressed")).toBe("true");
    expect(button("Change it directly").getAttribute("aria-pressed")).toBe("false");
    expect(told()).toBe("From now on I show you first. Nothing changes until you take it.");
    await press("Change it directly");
    expect(told()).toBe("From now on I change the design at once. One step takes it back.");
    await press("Ask me first");
    expect(told()).toBe("");
    expect(d.asked.filter((r) => r === "way")).toHaveLength(3);
    expect(d.lab.rounds).toBe(first.rounds);
  });

  it("can be switched while she thinks and while she reads", async () => {
    await open({ ...first, asks: [], doing: [{ id: "d", what: "asks", since: new Date().toISOString() }] });
    const box = screen.getByRole("textbox", { name: "Ask Athena" });
    fireEvent.change(box, { target: { value: "Two towers." } });
    await act(async () => void fireEvent.submit(box.closest("form")!));
    expect(d.reading).not.toBeNull();
    await press("Ask me first");
    expect(button("Ask me first").getAttribute("aria-pressed")).toBe("true");
  });

  it("are not at the box of any other place", async () => {
    await open();
    act(() => useMain.getState().navigate({ view: "lab" }));
    await act(async () => undefined);
    expect(screen.queryByRole("group", { name: "How Athena changes the design" })).toBeNull();
  });

  it("says why a switch did not work and keeps the way", async () => {
    await open();
    d.refuse.way = { status: 409, error: "space_busy", reason: "This project is closed." };
    await press("Ask me first");
    expect(screen.getByRole("alert").textContent).toBe("This project is closed.");
    expect(button("Change it directly").getAttribute("aria-pressed")).toBe("true");
  });
});

describe("what she would change", () => {
  it("comes from the person's words, above the question, her sentence said once", async () => {
    await open({ ...first, way: "ask" });
    const box = screen.getByRole("textbox", { name: "Ask Athena" });
    fireEvent.change(box, { target: { value: "Two towers." } });
    await act(async () => void fireEvent.submit(box.closest("form")!));
    await act(async () => d.reading!.read([], "I would build a second tower.", offer()));
    expect(states()).toEqual(["waits", "waits", "waits"]);
    expect(screen.getAllByText("I would build a second tower.")).toHaveLength(1);
    const question = screen.getByRole("heading", { name: "(Simulated) one?" });
    expect(list().compareDocumentPosition(question) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("has a line for each part: a sign in words, the name, and old words beside new ones", async () => {
    await open(asking());
    const [tower, words, out] = lines();
    expect(tower!.textContent).toMatch(/^New, A second towerIt stands across the bay\./);
    expect(words!.textContent).toContain("Changed");
    expect(words!.querySelector("del")!.textContent).toBe(reworded.text);
    expect(words!.querySelector("[data-now]")!.textContent).toBe("Quite another thing.");
    expect(out!.textContent).toContain(`Taken out, ${gone.name}It does not fit.`);
  });

  it("shows on the canvas what the part pointed at means, and nothing once it is left", async () => {
    await open(asking());
    fireEvent.pointerEnter(lines()[1]!);
    expect(marked()).toEqual([reworded.id]);
    fireEvent.pointerLeave(lines()[1]!);
    expect(marked()).toEqual(["p_roles"]); // what the question can change, as before
  });

  it("keeps an answered line as done, counts right, and goes on with the next one", async () => {
    await open(asking());
    expect(button("Take all 3")).toBeTruthy();
    button("Take A second tower").focus();
    await press("Take A second tower");
    expect(vi.mocked(api.offerInLab).mock.lastCall![1]).toEqual({ take: ["t_tower"], leave: [] });
    expect(states()).toEqual(["took", "waits", "waits"]);
    expect(document.activeElement).toBe(lines()[1]);
    expect(button("Take all 2")).toBeTruthy();
    expect(screen.getByText("You took 1 change.")).toBeTruthy();
    await press(`Leave ${reworded.name}`);
    expect(states()).toEqual(["took", "left", "waits"]);
    expect(document.activeElement).toBe(lines()[2]);
    expect(screen.queryByRole("button", { name: /^Take all/ })).toBeNull();
    await press(`Take ${gone.name}`);
    // answered whole it still stands, with the name of what is out now, until the next step
    expect(states()).toEqual(["took", "left", "took"]);
    expect(lines()[2]!.textContent).toContain(gone.name);
    await press(/Yes to one/);
    expect(screen.queryByRole("region", { name: "What I would change" })).toBeNull();
  });

  it("is back whole when the answer is taken back", async () => {
    await open(asking());
    await press("Take all 3");
    expect(states()).toEqual(["took", "took", "took"]);
    await press("Take it back");
    expect(states()).toEqual(["waits", "waits", "waits"]);
    expect(d.lab.points).toEqual(first.points);
  });

  it("names what a part brings with it, and takes both", async () => {
    const lamp = part("t_lamp", [{ do: "point_add", id: "p_lamp", area: "a_creatures", name: "Its lamp", text: "Red." }, { do: "link", point: "p_lamp", on: "p_tower", why: "It hangs there." }], [{ id: "p_lamp", what: "new" }], ["t_tower"]);
    await open(asking([PARTS[0]!, lamp, PARTS[1]!]));
    expect(lines()[1]!.textContent).toMatch(/Rests on .*A second tower/);
    expect(lines()[1]!.textContent).toMatch(/Brings .*A second tower.* with it/);
    expect(button("Leave A second tower").title).toMatch(/Leaves .*Its lamp.* too/);
    await press("Take Its lamp");
    expect(states()).toEqual(["took", "took", "waits"]);
  });

  it("is not answered by the second half of a double click", async () => {
    await open(asking());
    await act(async () => void fireEvent.click(button("Take A second tower"), { detail: 2 }));
    expect(d.asked).not.toContain("offer");
  });

  it("says a part left because the design changed under it", async () => {
    await open(asking());
    await act(async () => d.move((lab) => (lab.last = { id: "r_9", n: 9, at: "2026-12-26T10:00:00Z", source: "hand", changed: [{ id: reworded.id, what: "changed" }], overtook: [reworded.name] }), true));
    expect(screen.getByText(new RegExp("This changed under it, so I no longer offer it"))).toBeTruthy();
  });

  it("is heard when it comes of her own accord", async () => {
    await open({ ...first, way: "ask" });
    await act(async () => d.move((lab) => (lab.offer = offer(PARTS, { why: "own", said: undefined, reply: undefined }))));
    expect(screen.getAllByRole("status").map((s) => s.textContent)).toContain("There are 3 things I would change.");
    expect(within(list()).getByText("I would change this.")).toBeTruthy();
  });

  it("stands in Arabic too", async () => {
    await open(asking());
    await act(async () => void setLocale("ar"));
    expect(screen.getByRole("button", { name: "خذ الـ3 كلها" })).toBeTruthy();
  });
});

describe("a part in words", () => {
  const says = (changes: LabOfferPart["changes"]) => {
    const p = part("t", changes, []);
    const { sign, name, says: s } = partDid(first, [p], p);
    return [sign, name.replace(/[⁦-⁩]/g, ""), ...s.map((x) => x.now.replace(/[⁦-⁩]/g, ""))];
  };
  const area = first.areas.find((a) => a.id !== reworded.area)!;
  it("tells each kind of change", () => {
    expect(says([{ do: "point_move", id: reworded.id, area: area.id }])).toEqual(["moved", reworded.name, `To ${area.name}`]);
    expect(says([{ do: "link", point: reworded.id, on: gone.id, why: "x" }])).toEqual(["tied", reworded.name, `Rests on ${gone.name}`]);
    expect(says([{ do: "unlink", point: reworded.id, on: gone.id }])).toEqual(["tied", reworded.name, `No longer rests on ${gone.name}`]);
    expect(says([{ do: "clash", a: reworded.id, b: gone.id, why: "Not both.", ways: [] }])).toEqual(["clash", `${reworded.name} and ${gone.name}`, "Not both."]);
    expect(says([{ do: "area_add", id: "a_x", name: "Weather", about: "Storms." }])).toEqual(["new", "Weather", "Storms."]);
    expect(says([{ do: "look", words: "Ink on paper" }])).toEqual(["look", "How it looks", "Ink on paper"]);
  });
  it("follows what a part needs all the way", () => {
    const chain = [part("a", [], []), part("b", [], [], ["a"]), part("c", [], [], ["b"])];
    expect(needing(chain, "c").with.map((p) => p.id)).toEqual(["a", "b"]);
    expect(needing(chain, "a").after.map((p) => p.id)).toEqual(["b", "c"]);
  });
  it("adds what she offers meanwhile to the lines that are answered", () => {
    const lab = asking([PARTS[1]!, part("t_more", [{ do: "look", words: "Ink" }], [])]);
    const lines_ = linesOf(lab, { offer: offer(PARTS.slice(0, 2)), done: { t_tower: { how: "took", lab: first } }, at: "t_tower" });
    expect(lines_.map((l) => [l.part.id, l.done])).toEqual([["t_tower", "took"], ["t_words", undefined], ["t_more", undefined]]);
  });
});
