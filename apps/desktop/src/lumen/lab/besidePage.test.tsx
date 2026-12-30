// The page of the tool its thing is built with (ADR 0198), over a simulated daemon: which game it is, what the two do not
// both say, and what the person can do about each.
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { AppEvent, Lab, LabBesideBody, LabFact, LabFactIs, SpaceSummary } from "../../lib/contract";
import * as daemon from "../../lib/daemon";
import { openShell } from "../../testing/shell";
import { setLocale } from "../locale/t";
import { useLocalPrefs } from "../prefs";
import { resetShell } from "../shell/state";
import { resetTurn } from "../shell/turn";
import { resetVoice } from "../shell/words";
import { panels, resetLab } from "./store";
import { FakeLab } from "./testing/fake";
import { LABS } from "./testing/variants";
import { show } from "./views/Switch";

vi.mock("../../lib/api");
vi.mock("./views/CanvasView", () => import("./testing/plain"));
vi.mock("../../lib/windows");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const first: Lab = { ...LABS.first, asks: [], doing: [], rounds: 1 };
const space: SpaceSummary = { id: first.space_id, name: "Lighthouse keepers (simulated)", brief: first.sentence, apps: [], hue: 205, created: "2026-12-26T09:00:00Z", updated: "2026-12-26T09:00:00Z", counts: { episodes: 0, facts: 0 }, lab: true };
const at = first.points[0]!;
const fact = (key: string, stands: LabFactIs, over: Partial<LabFact> = {}): LabFact => ({ key, name: `Name of ${key}`, area: "Play", asks: "", words: `${key} there.`, state: "proposed", stands, points: [], ...over });
const beside: NonNullable<Lab["beside"]> = {
  tool: "PoF",
  address: "http://127.0.0.1:3001",
  game: "keepers",
  title: "Keepers",
  at: "2026-12-30T10:00:00Z",
  facts: [fact("camera", "differs", { points: [at.id], says: "The map looks down, PoF from the side.", words_here: "Camera from above." }), fact("saves", "missing"), fact("price", "new"), fact("sound", "same")],
};

let d: FakeLab;
let sent: LabBesideBody[];
async function open(lab: Lab) {
  d = new FakeLab(lab);
  sent = [];
  vi.mocked(api.besideLab).mockImplementation(async (_id, body) => {
    sent.push(body);
    if (body.do === "connect") d.lab.beside = beside;
    return structuredClone(d.lab);
  });
  vi.mocked(api.gamesOfLab).mockResolvedValue({ address: "http://127.0.0.1:3001", games: [{ id: "keepers", title: "Keepers" }] });
  vi.mocked(daemon.subscribe).mockImplementation((fn: (e: AppEvent) => void) => d.subscribe(fn));
  await openShell(`#p/${space.id}/use`, { spaces: [space] });
  await act(async () => undefined);
}
const press = (name: string | RegExp, within_: HTMLElement = document.body) => act(async () => void fireEvent.click(within(within_).getByRole("button", { name })));
const row = (name: string) => screen.getByText(name).closest("li")!;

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

describe("the tool a design is built with", () => {
  it("is looked at when the design is opened, and says how many decisions are to go over", async () => {
    await open({ ...first, beside });
    expect(sent).toEqual([{ do: "look" }]);
    await press("PoF: 2 decisions to go over");
    expect(screen.getByRole("heading", { name: "The map and PoF" })).not.toBeNull();
    expect([row("Name of camera").textContent!.includes("The map looks down, PoF from the side."), screen.queryByText("Name of sound")]).toEqual([true, null]);
    // what only reading can tell is read when the person wants it
    await press("Have Athena compare 1");
    expect(sent.at(-1)).toEqual({ do: "compare" });
  });

  it("proposes there what the person has read here, and nothing before that", async () => {
    await open({ ...first, beside });
    await press(/^PoF: 2/);
    await press("The map is right", row("Name of camera"));
    const words = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Name of camera, as PoF would say it" });
    expect([words.value, sent.length]).toEqual(["Camera from above.", 1]);
    fireEvent.change(words, { target: { value: "Camera straight from above." } });
    await press("Propose it in PoF");
    expect(sent.at(-1)).toEqual({ do: "propose", keys: ["camera"], words: "Camera straight from above." });
  });

  it("has Athena bring in what is right there, and leaves alone what is fine", async () => {
    await open({ ...first, beside });
    await press(/^PoF: 2/);
    await press("It needs no place here", row("Name of saves"));
    expect(sent.at(-1)).toEqual({ do: "fits", keys: ["saves"] });
    vi.mocked(api.bringToLab).mockReturnValue(new Promise(() => undefined));
    await press("PoF is right", row("Name of camera"));
    expect(vi.mocked(api.bringToLab).mock.calls).toEqual([[first.space_id, "camera"]]);
    expect(screen.queryByRole("heading", { name: "The map and PoF" })).toBeNull();
  });

  it("is offered only where one answers, and stands beside the game that is chosen", async () => {
    await open(first);
    await press("Where it is built");
    await press("Keepers");
    expect(sent).toEqual([{ do: "connect", address: "http://127.0.0.1:3001", game: "keepers" }]);
    expect(screen.getByRole("heading", { name: "The map and PoF" })).not.toBeNull();
  });
});
