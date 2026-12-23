// Build-ups that stopped before their signature, over the scripted build-up engine (journey/testing):
// listed on Home and on every project's page with how far each got, resumed where it stood, discarded
// there, on its own page or from a project's Build-up phase; and a signed project's Build-up phase shows
// the build-up it was signed from.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { BuildUp, EngineStatus, SpaceSummary } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { Shell } from "../../main/App";
import { resetMain, useMain } from "../../main/store";
import { resetSession } from "../journey/session";
import { FakeEngine } from "../journey/testing/engine";
import { SENTENCES } from "../journey/testing/golden";
import { wireEngine } from "../journey/testing/wire";
import { setLocale } from "../locale/t";
import { useLocalPrefs } from "../prefs";
import { resetShell, useSheet } from "../shell/state";
import { resetTurn } from "../shell/turn";
import { resetVoice } from "../shell/words";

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
const RELAY = SENTENCES[0]!;

const space: SpaceSummary = {
  id: "spc_a",
  name: "Music channel",
  brief: "A channel that releases a track a week",
  apps: [],
  hue: 210,
  created: "2026-12-01T10:00:00Z",
  updated: "2026-12-01T10:00:00Z",
  counts: { episodes: 0, facts: 0 },
};

let fake: FakeEngine;

/** A build-up the scripted engine has read: it asks its first question. */
function read(sentence = RELAY, grows?: string): BuildUp {
  const made = fake.start({ sentence, ...(grows ? { grows } : {}) });
  fake.say(made.id, {});
  return fake.get(made.id);
}

/** Signed: the project it made (or grew), as the daemon lists it. */
function signed(b: BuildUp): SpaceSummary {
  const ready = fake.rest(b.id);
  return fake.sign(b.id, ready.rev).space;
}

async function open(hash: string, spaces: SpaceSummary[] = [space]) {
  window.location.hash = hash;
  resetMain();
  useMain.setState({ spaces, spacesLoad: "ready", engine, active: "", waiting: [] });
  await act(async () => {
    render(<Shell />);
  });
}

const go = async (view: Parameters<ReturnType<typeof useMain.getState>["navigate"]>[0]) =>
  act(async () => useMain.getState().navigate(view));
const click = async (el: HTMLElement) => act(async () => void fireEvent.click(el));
const row = (sentence: string) => screen.getByRole("group", { name: sentence });
/** Asks to discard, within `scope`, which opens the hold. */
const offer = async (scope: Pick<typeof screen, "getByRole"> = screen) => click(scope.getByRole("button", { name: "Discard" }));
/** A hold under calm motion is done on its first frame. */
async function hold(el: HTMLElement) {
  await act(async () => {
    fireEvent.keyDown(el, { key: "Enter" });
    await new Promise((r) => setTimeout(r, 40));
  });
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.setAttribute("data-motion", "calm");
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  resetSession();
  useSheet.setState({ open: false });
  fake = new FakeEngine();
  wireEngine(fake);
  vi.mocked(api.setActiveSpace).mockImplementation(async (id) => ({ space_id: id }));
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.chores).mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  document.documentElement.removeAttribute("data-motion");
  setLocale("en");
});

describe("build-ups not finished", () => {
  it("lists them on every project's page with how far each got, resumes one, and is silent when there are none", async () => {
    await open("#projects");
    expect(screen.queryByText("Not finished")).toBeNull();
    cleanup();

    const b = read();
    fake.decide(b.id, b.current!);
    const waiting = fake.start({ sentence: "Plan the garden" });
    const ready = read(SENTENCES[1]!);
    fake.rest(ready.id);
    read("Grow the channel", "spc_a"); // a growth belongs to its project, not to this list
    await open("#projects");

    expect(row(RELAY).textContent).toMatch(/1 of \d+ answered · /);
    expect(row(waiting.sentence).textContent).toContain("Still being read");
    expect(row(ready.sentence).textContent).toContain("Ready to sign");
    expect(screen.queryByRole("group", { name: "Grow the channel" })).toBeNull();

    await click(within(row(RELAY)).getByRole("button", { name: /answered/ }));
    expect(window.location.hash).toBe(`#build/${b.id}`);
    await click(await screen.findByRole("button", { name: "Decide for me" }));
    await go({ view: "projects" });
    expect(row(RELAY).textContent).toMatch(/2 of \d+ answered/);
  });

  it("shows Home the newest one alone, above the projects, to go on with and not to discard", async () => {
    read("Plan the garden");
    read();
    await open("#home");
    expect(screen.getAllByRole("group", { name: new RegExp(`^(${RELAY.slice(0, 20)}|Plan the garden)`) })).toHaveLength(1);
    expect(screen.getByRole("button", { name: /All projects/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Discard" })).toBeNull();
  });

  it("drops one from the list once it is signed", async () => {
    const b = read();
    await open("#home");
    expect(row(RELAY)).toBeTruthy();
    signed(b);
    await go({ view: "projects" });
    await go({ view: "home" });
    expect(screen.queryByRole("group", { name: RELAY })).toBeNull();
  });

  it("discards one from the list on a hold, asked for first, saying what goes, and the list follows", async () => {
    const b = read();
    await open("#projects");
    expect(within(row(RELAY)).queryByRole("button", { name: "Hold to discard" })).toBeNull();
    await offer(within(row(RELAY)));
    expect(within(row(RELAY)).getByText(/Removes the sentence, your answers and the plan/)).toBeTruthy();
    await click(within(row(RELAY)).getByRole("button", { name: "Keep it" }));
    expect(within(row(RELAY)).queryByRole("button", { name: "Hold to discard" })).toBeNull();
    await offer(within(row(RELAY)));
    await hold(within(row(RELAY)).getByRole("button", { name: "Hold to discard" }));
    expect(api.abandonBuildUp).toHaveBeenCalledWith(b.id);
    await waitFor(() => expect(screen.queryByRole("group", { name: RELAY })).toBeNull());
    expect(fake.list()).toEqual([]);
  });

  it("says why one could not be discarded, and keeps it", async () => {
    read();
    await open("#projects");
    vi.mocked(api.abandonBuildUp).mockRejectedValueOnce(new DaemonError(409, "space_busy", "Athena is still reading this; try again when she is done"));
    await offer(within(row(RELAY)));
    await hold(within(row(RELAY)).getByRole("button", { name: "Hold to discard" }));
    expect((await screen.findByRole("alert")).textContent).toContain("still reading this");
    expect(row(RELAY)).toBeTruthy();
  });

  it("discards one from its own page and goes home", async () => {
    const b = read();
    await open(`#build/${b.id}`);
    await click(await screen.findByRole("button", { name: "Discard" }));
    expect(await screen.findByText("Removes the sentence, your answers and the plan. Nothing was built.")).toBeTruthy();
    await hold(screen.getByRole("button", { name: "Hold to discard" }));
    await waitFor(() => expect(window.location.hash).toBe("#home"));
    expect(fake.list()).toEqual([]);
    // the browser's Back finds it gone, not what the window still held
    await go({ view: "buildup", id: b.id });
    expect((await screen.findByRole("alert")).textContent).toContain("No such build-up.");
  });
});

describe("a project's Build-up phase", () => {
  it("shows the build-up the project was signed from and offers to grow it", async () => {
    const made = signed(read());
    await open(`#p/${made.id}/build`, [made]);
    expect(await screen.findByText("Connected")).toBeTruthy();
    expect(screen.queryByText(/no build-up on record/)).toBeNull();
    // its answers stand: nothing offers to change one, and nothing to discard
    expect(screen.queryByRole("button", { name: /Change the answer/ })).toBeNull();
    expect(screen.queryByText(/Change any answer/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Discard" })).toBeNull();
    await click(screen.getByRole("button", { name: "Grow it with a new build-up" }));
    expect(screen.getByRole("textbox", { name: "What should this project do next? One sentence." })).toBeTruthy();
  });

  it("never says a project just signed has none", async () => {
    const b = read();
    fake.rest(b.id);
    await open(`#build/${b.id}`, []);
    const said: string[] = [];
    const watch = new MutationObserver(() => said.push(document.body.textContent ?? ""));
    watch.observe(document.body, { subtree: true, childList: true, characterData: true });
    const item = useSheet.getState().local[0]!;
    await act(async () => {
      await item.onSign(item);
    });
    const id = fake.get(b.id).space_id!;
    await go({ view: "lumen", id, phase: "build" });
    expect(await screen.findByText("Connected")).toBeTruthy();
    watch.disconnect();
    expect(said.some((s) => s.includes("no build-up on record"))).toBe(false);
  });

  it("takes the person to the project they signed, unless they have gone elsewhere since", async () => {
    const sign = async () => {
      const b = read();
      fake.rest(b.id);
      cleanup();
      await open(`#build/${b.id}`, []);
      const item = useSheet.getState().local[0]!;
      await act(async () => {
        await item.onSign(item);
      });
      return fake.get(b.id).space_id!;
    };
    const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 900))));

    const stayed = await sign();
    await settle();
    expect(window.location.hash).toBe(`#p/${stayed}/use`);

    await sign();
    await go({ view: "projects" });
    await settle();
    expect(window.location.hash).toBe("#projects");
  });

  it("discards a growth, then offers to grow again", async () => {
    const made = signed(read());
    const growth = read("Also plan the release party", made.id);
    await open(`#p/${made.id}/build`, [made]);
    await click(await screen.findByRole("button", { name: "Discard" }));
    expect(await screen.findByText("Removes this growth and its answers. The project stays as it is.")).toBeTruthy();
    await hold(screen.getByRole("button", { name: "Hold to discard" }));
    expect(api.abandonBuildUp).toHaveBeenCalledWith(growth.id);
    // back to what the project was built from, which can be grown again
    expect(await screen.findByRole("button", { name: "Grow it with a new build-up" })).toBeTruthy();
    expect(screen.getByText("Connected")).toBeTruthy();
    expect(fake.list()).toEqual([]);
  });

  it("discards a growth of a project that was never built up, and offers one", async () => {
    read("Also plan the release party", space.id);
    await open("#p/spc_a/build");
    await click(await screen.findByRole("button", { name: "Discard" }));
    await hold(await screen.findByRole("button", { name: "Hold to discard" }));
    expect(await screen.findByText(/This project has no build-up on record/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Grow it with a new build-up" })).toBeTruthy();
  });
});
