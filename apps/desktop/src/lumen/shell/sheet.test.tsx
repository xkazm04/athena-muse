// The card you are reading stays: a card filed meanwhile never takes its place, what the person typed is
// kept until the card is decided, and a signature that runs or is refused stays visible on the dock.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { Card, EngineStatus, SpaceSummary } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { Shell } from "../../main/App";
import { resetMain, useMain } from "../../main/store";
import { setLocale } from "../locale/t";
import { useLocalPrefs } from "../prefs";
import { resetShell } from "./state";
import { resetTurn } from "./turn";
import { resetVoice } from "./words";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../theme/Backdrop", () => ({ Backdrop: () => null }));
vi.mock("../../lib/daemon", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/daemon")>()),
  getConnection: vi.fn(),
  subscribe: vi.fn(() => () => undefined),
  streamRun: vi.fn(),
}));

const engine: EngineStatus = { engine: "scripted", model: "scripted", key: "absent", simulated: true };
const space = (id: string, name: string): SpaceSummary => ({ id, name, brief: "", apps: [], hue: 210, created: "2026-12-01T10:00:00Z", updated: "2026-12-01T10:00:00Z", counts: { episodes: 0, facts: 0 }, kinds: [] });

const card = (id: string, over: Partial<Card> = {}): Card => ({
  id,
  space_id: "spc_a",
  action: "twin_send",
  label: `Reply ${id}`,
  args: { to: id, text: `Draft of ${id}` },
  state: "waiting",
  created: "2026-12-21T10:00:00Z",
  ...over,
});

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** The cards the daemon holds as waiting, as every read of them answers. */
let waiting: Card[] = [];

async function open(cards: Card[], hash = "#p/spc_a/use") {
  waiting = cards;
  window.location.hash = hash;
  resetMain();
  useMain.setState({ spaces: [space("spc_a", "Music"), space("spc_b", "Shop")], spacesLoad: "ready", engine, active: "spc_a", waiting: cards });
  await act(async () => {
    render(<Shell />);
  });
}

const file = (cards: Card[]) =>
  act(async () => {
    waiting = cards;
    useMain.setState({ waiting: cards });
  });

const sheet = () => screen.getByRole("dialog", { name: "Review and sign" });
const dockCard = () => document.querySelector<HTMLButtonElement>(".lm-sigcard")!;
const openSheetByDock = () => act(async () => void fireEvent.click(dockCard()));
const closeByButton = () => act(async () => void fireEvent.click(within(sheet()).getByRole("button", { name: "Close" })));
const text = () => within(sheet()).getByRole<HTMLTextAreaElement>("textbox", { name: "Message text" });
const type = (value: string) => act(async () => void fireEvent.change(text(), { target: { value } }));
const go = (hash: string) =>
  act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });

const wait = (ms: number) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));

/** Holds the button to its end (calm motion fills it on the first frame). */
async function hold() {
  await act(async () => void fireEvent.pointerDown(within(sheet()).getByRole("button", { name: /Hold/ })));
  await wait(40);
}

/** Long enough for a signature to be said to take its time. */
const slow = () => wait(900);

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  document.documentElement.setAttribute("data-motion", "calm");
  vi.mocked(api.cards).mockImplementation(async (s) => (s === "waiting" ? waiting : []));
  vi.mocked(api.spaceRecords).mockResolvedValue([]);
  vi.mocked(api.spaceApps).mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute("data-motion");
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  setLocale("en");
});

describe("the card you are reading stays", () => {
  it("keeps the open card when another is filed, and adds that one to the others", async () => {
    await open([card("c1")]);
    await openSheetByDock();
    await file([card("c2"), card("c1")]);
    expect(text().value).toBe("Draft of c1");
    expect(within(sheet()).getByRole("tab", { name: "Reply c2" })).toBeTruthy();
  });

  it("says in its place that the card was decided elsewhere, before moving on", async () => {
    await open([card("c1"), card("c2")]);
    await openSheetByDock();
    await file([card("c2")]);
    expect(sheet().textContent).toContain("This was decided elsewhere");
    expect(text().value).toBe("Draft of c1");
    expect(within(sheet()).queryByRole("button", { name: /Hold/ })).toBeNull();
    await act(async () => void fireEvent.click(within(sheet()).getByRole("button", { name: "Next card" })));
    expect(text().value).toBe("Draft of c2");
  });

  it("keeps each card's edit through a new card, another tab, closing and another project", async () => {
    await open([card("c1")]);
    await openSheetByDock();
    await type("My own words");
    expect(sheet().textContent).toContain("You changed this text");
    await file([card("c2"), card("c1")]);
    await act(async () => void fireEvent.click(within(sheet()).getByRole("tab", { name: "Reply c2" })));
    expect(text().value).toBe("Draft of c2");
    expect(sheet().textContent).not.toContain("You changed this text");
    await act(async () => void fireEvent.click(within(sheet()).getByRole("tab", { name: "Reply c1" })));
    expect(text().value).toBe("My own words");
    await closeByButton();
    await go("#p/spc_b/use");
    await go("#p/spc_a/use");
    await openSheetByDock();
    await act(async () => void fireEvent.click(within(sheet()).queryByRole("tab", { name: "Reply c1" }) ?? sheet()));
    expect(text().value).toBe("My own words");
    await act(async () => void fireEvent.click(within(sheet()).getByRole("button", { name: "Put the original back" })));
    expect(text().value).toBe("Draft of c1");
    expect(sheet().textContent).not.toContain("You changed this text");
  });

  it("says on the dock that a long signature runs, then that it was refused and why, until it is opened", async () => {
    await open([card("c1")]);
    await openSheetByDock();
    const answer = deferred<Card>();
    vi.mocked(api.decide).mockReturnValue(answer.promise);
    await hold();
    await slow();
    await closeByButton();
    await file([]);
    expect(dockCard().textContent).toContain("Running now");
    await go("#p/spc_b/use");
    expect(dockCard().textContent).not.toContain("Running now");
    await go("#p/spc_a/use");
    expect(dockCard().textContent).toContain("Running now");
    waiting = [card("c1")];
    await act(async () => answer.reject(new DaemonError(400, "bad_request", "the mail server said no")));
    expect(dockCard().textContent).toContain("the mail server said no");
    expect(document.querySelector(".lm-siglabel")!.textContent).toBe("Signature refused");
    await openSheetByDock();
    expect(within(sheet()).getByRole("alert").textContent).toContain("the mail server said no");
    await closeByButton();
    expect(dockCard().textContent).not.toContain("the mail server said no");
  });

  it("keeps two signatures running at once, each with its own end", async () => {
    await open([card("c1"), card("c2")]);
    await openSheetByDock();
    const first = deferred<Card>();
    const second = deferred<Card>();
    vi.mocked(api.decide).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    await hold();
    await act(async () => void fireEvent.click(within(sheet()).getByRole("tab", { name: "Reply c2" })));
    await hold();
    await slow();
    await closeByButton();
    await file([]);
    expect(dockCard().textContent).toContain("2 running now");
    waiting = [card("c1")];
    await act(async () => first.reject(new DaemonError(400, "bad_request", "no to the first")));
    expect(dockCard().textContent).toContain("no to the first");
    await act(async () => second.resolve({ ...card("c2"), state: "approved", outcome: "Sent." }));
    expect(dockCard().textContent).toContain("no to the first");
  });
});
