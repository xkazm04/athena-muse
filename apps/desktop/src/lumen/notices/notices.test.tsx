// The one stack over the page and the place in the bar (ADR 0227): what comes, in which order, how many, for how long, and
// how each goes; the keyboard, what is read out, and the dropdown beside it.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { Card } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { resetMain, useMain } from "../../main/store";
import { setLocale } from "../locale/t";
import { NEXT_MS } from "../shell/Signs";
import { closePop, closeSheet, openSheet, togglePop, useSheet } from "../shell/state";
import { Notices, SOON_MS, TOLD_MS } from "./Notices";
import { resetNotices, tell, useNotice, withdraw, type Notice } from "./store";
import { Telling } from "./Telling";
import { Waits } from "./Waits";

vi.mock("../../lib/api");

const say = (id: string, more: Partial<Notice> = {}): Notice => ({ id, kind: "news", urgency: "soon", words: () => id, ...more });
const told = (...all: Notice[]) => act(() => all.forEach(tell));
const over = () => [...document.querySelectorAll(".lm-notices .lm-nt__words")].map((p) => p.textContent);
const chip = () => document.querySelector<HTMLButtonElement>(".lm-nt-chip")!;
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const press = (name: string, i = 0) => act(async () => void fireEvent.click(screen.getAllByRole("button", { name })[i]!));
const list = () => within(screen.getByRole("dialog", { name: "Notifications" }));

beforeEach(() => {
  vi.useFakeTimers();
  setLocale("en");
  resetMain();
  resetNotices();
  render(
    <div data-lumen="">
      <Waits />
      <button type="button">The page</button>
      <Notices />
    </div>,
  );
});
afterEach(() => {
  cleanup();
  closePop();
  closeSheet();
  setLocale("en");
  vi.useRealTimers();
});

describe("the stack", () => {
  it("shows three and counts the rest: what stays first, then the newest", () => {
    told(say("one"), say("two"), say("a device", { kind: "asks", urgency: "stays" }), say("three"), say("no service", { kind: "trouble", urgency: "stays" }));
    expect(over()).toEqual(["no service", "a device", "three"]);
    expect(screen.getByRole("button", { name: "2 more" })).toBeTruthy();
    expect(chip().textContent).toBe("5");
  });

  it("lets one that passes go to the bar after a while, and one that stays not", async () => {
    told(say("news"), say("asks", { kind: "asks", urgency: "stays" }));
    await wait(SOON_MS + 500);
    expect(over()).toEqual(["asks"]);
    expect(chip().textContent).toBe("2");
  });

  it("holds the time while the pointer is on it, and while the window is not seen", async () => {
    told(say("news"));
    fireEvent.pointerEnter(document.querySelector(".lm-notices")!);
    await wait(SOON_MS * 2);
    expect(over()).toEqual(["news"]);
    fireEvent.pointerLeave(document.querySelector(".lm-notices")!);
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    await wait(SOON_MS * 2);
    expect(over()).toEqual(["news"]);
    hidden.mockRestore();
    await wait(SOON_MS + 500);
    expect(over()).toEqual([]);
  });

  it("puts a repeat in the place of the one before: the same changes its words, another comes again", async () => {
    told(say("a", { about: "1", words: () => "10 left" }));
    await wait(SOON_MS + 500);
    told(say("a", { about: "1", words: () => "9 left" }));
    expect([over(), chip().textContent]).toEqual([[], "1"]);
    told(say("a", { about: "2", words: () => "none left" }));
    expect([over(), chip().textContent]).toEqual([["none left"], "1"]);
  });

  it("ends one that lasts so long, and says once that it was read", async () => {
    const whenGone = vi.fn(), whenTold = vi.fn();
    told(say("done", { lasts: 5000, whenGone, whenTold }));
    await wait(TOLD_MS + 250);
    expect(whenTold).toHaveBeenCalledTimes(1);
    await wait(3000);
    expect(over()).toEqual([]);
    expect(chip().textContent).toBe("");
    expect(whenGone).toHaveBeenCalledExactlyOnceWith("expired");
    expect(whenTold).toHaveBeenCalledTimes(1);
  });

  it("is out of the way of a signature, and of the list of all", async () => {
    told(say("news"));
    act(() => openSheet());
    expect(document.querySelector(".lm-notices")!.hasAttribute("data-aside")).toBe(true);
    await wait(SOON_MS * 2);
    act(() => closeSheet());
    expect(over()).toEqual(["news"]);
    await press("1 notification waits");
    expect(over()).toEqual([]);
    expect(list().getByText("news")).toBeTruthy();
  });

  it("tells nothing where the person sees it, and ends when they go there", () => {
    const there = (r: { view: string }) => r.view === "devices";
    act(() => useMain.setState({ route: { view: "devices" } }));
    told(say("a", { there }));
    expect(over()).toEqual([]);
    act(() => useMain.setState({ route: { view: "home" } }));
    told(say("a", { there }));
    expect(over()).toEqual(["a"]);
    act(() => useMain.setState({ route: { view: "devices" } }));
    expect(chip().textContent).toBe("");
  });
});

describe("its ways", () => {
  it("goes once one was taken, and stays with why when that was refused", async () => {
    const run = vi.fn().mockRejectedValueOnce(new DaemonError(400, "bad_request", "It broke.")).mockResolvedValue(undefined);
    told(say("a", { acts: [{ label: () => "Do it", run }] }));
    await press("Do it");
    expect(within(document.querySelector<HTMLElement>(".lm-notices")!).getByRole("alert").textContent).toBe("It broke.");
    await press("Do it");
    expect(over()).toEqual([]);
  });

  it("does not take away what came in its place meanwhile", async () => {
    told(say("a", { about: "1", acts: [{ label: () => "Do it", run: () => tell(say("a", { about: "2", words: () => "Stopped" })) }] }));
    await press("Do it");
    expect(over()).toEqual(["Stopped"]);
  });
});

describe("the keyboard and the ear", () => {
  it("takes no focus, puts one aside with Escape, and gives the focus back", () => {
    const page = screen.getByRole("button", { name: "The page" });
    page.focus();
    told(say("a", { acts: [{ label: () => "Do it", run: () => undefined }] }));
    expect(document.activeElement).toBe(page);
    const way = screen.getByRole("button", { name: "Do it" });
    way.focus();
    const heard = vi.fn();
    window.addEventListener("keydown", heard);
    fireEvent.keyDown(way, { key: "Escape" });
    window.removeEventListener("keydown", heard);
    expect(heard).not.toHaveBeenCalled();
    expect(over()).toEqual([]);
    expect(chip().textContent).toBe("1");
    expect(document.activeElement).toBe(page);
  });

  it("reads each out once, politely", async () => {
    told(say("a", { detail: () => "more of it" }));
    const aloud = document.querySelector(".lm-nt-aloud[aria-live=polite]")!;
    expect(aloud.textContent).toBe("a more of it");
    told(say("b"));
    expect(aloud.textContent).toBe("b");
  });
});

describe("the place in the bar", () => {
  it("has everything that waits, puts one away, and all but what needs an answer", async () => {
    const whenGone = vi.fn();
    told(say("a", { whenGone }), say("b"), say("a device", { kind: "asks", urgency: "stays", keeps: true }), say("quiet", { urgency: "quiet" }));
    act(() => togglePop("notices"));
    expect(list().getAllByRole("listitem")).toHaveLength(4);
    expect(list().getAllByRole("button", { name: "Dismiss" })).toHaveLength(3);
    fireEvent.click(list().getByRole("button", { name: "Dismiss all" }));
    expect(list().getAllByRole("listitem").map((l) => l.textContent)).toEqual(["a device"]);
    expect(list().queryByRole("button", { name: "Dismiss all" })).toBeNull();
    expect(whenGone).toHaveBeenCalledExactlyOnceWith("dismissed");
    act(() => withdraw("a device"));
    expect(list().getByText("Nothing waits for you.")).toBeTruthy();
  });

  it("puts one aside that waits for an answer, and keeps it", async () => {
    told(say("a device", { kind: "asks", urgency: "stays", keeps: true }));
    await press("Put it aside for now");
    expect(over()).toEqual([]);
    expect(chip().textContent).toBe("1");
  });

  it("has what waits for a signature there only, one after the other: held and declined there, and the next comes by itself", async () => {
    const card = (id: string, label: string) => ({ id, space_id: "", action: "remember", label, args: {}, state: "waiting", created: "2026-12-31T10:00:00Z" }) as Card;
    let waiting = [card("crd_1", "Keep a fact"), card("crd_2", "Water on Friday")];
    vi.mocked(api.cards).mockImplementation(async () => waiting);
    vi.mocked(api.decide).mockImplementation(async (id) => {
      waiting = waiting.filter((c) => c.id !== id);
      return { ...card(id, ""), state: "approved", outcome: "Kept." } as Card;
    });
    document.documentElement.setAttribute("data-motion", "calm");
    render(<Telling />);
    act(() => useMain.setState({ waiting }));
    expect(over()).toEqual([]);
    act(() => togglePop("notices"));
    const signs = () => within(list().getByRole("region", { name: "Review and sign" }));
    expect(signs().getByRole("heading").textContent).toBe("Keep a fact");
    expect(signs().getByText("1 of 2")).toBeTruthy();
    expect(api.decide).not.toHaveBeenCalled();
    const yes = signs().getByRole("button", { name: /Hold/ });
    await act(async () => void fireEvent.click(yes)); // a press alone signs nothing
    expect(api.decide).not.toHaveBeenCalled();
    await act(async () => void fireEvent.pointerDown(yes));
    await wait(100);
    expect(api.decide).toHaveBeenCalledExactlyOnceWith("crd_1", "approve", undefined);
    expect(signs().getByRole("status").textContent).toContain("Kept.");
    await wait(NEXT_MS + 50);
    expect(signs().getByRole("heading").textContent).toBe("Water on Friday");
    expect(signs().queryByText(/ of 2/)).toBeNull(); // what was signed is not counted any more
    await press("Decline");
    await wait(0);
    expect(api.decide).toHaveBeenLastCalledWith("crd_2", "decline");
    expect(signs().getByRole("status")).toBeTruthy(); // the last one's word is read before it goes
    await wait(NEXT_MS + 50);
    expect(list().getByText("Nothing waits for you.")).toBeTruthy();
  });

  it("opens the one that is read there on the page", async () => {
    render(<Telling />);
    act(() => useMain.setState({ waiting: [{ id: "crd_1", space_id: "", action: "remember", label: "Keep a fact", args: {}, state: "waiting", created: "2026-12-31T10:00:00Z" }] as never }));
    act(() => togglePop("notices"));
    await press("Open it on the page");
    expect(useSheet.getState()).toMatchObject({ open: true, at: "crd_1", runs: {} });
  });
});

describe("what a feature tells for as long as it is so", () => {
  const Says = ({ n }: { n: Notice | null }) => (useNotice(n), null);
  it("goes with it, and put away it comes again only about something else", async () => {
    const { rerender } = render(<Says n={say("a", { about: "1" })} />);
    expect(over()).toEqual(["a"]);
    await press("Dismiss");
    rerender(<Says n={say("a", { about: "1", words: () => "the same" })} />);
    expect(chip().textContent).toBe("");
    rerender(<Says n={say("a", { about: "2", words: () => "another" })} />);
    expect(over()).toEqual(["another"]);
    rerender(<Says n={null} />);
    expect(chip().textContent).toBe("");
  });
});

describe("what the daemon tells once", () => {
  const event = (e: object) => act(() => useMain.getState().handleEvent(e as never));
  it("says a plan's word, what a schedule found and a paper that waits, each with its way", async () => {
    event({ type: "usage", notice: { kind: "budget", source: "claude", words: "The budget is spent." } });
    event({ type: "routine", finds: { space_id: "spc_1", name: "Weather", n: 2, words: "Weather found 2 things." } });
    event({ type: "buildup_changed", buildup_id: "bld_1", waits: true });
    expect(over()).toEqual(["The paper for your project is ready. It waits for your signature.", "Weather found 2 things.", "The budget is spent."]);
    await press("Open the project");
    expect(useMain.getState().route).toEqual({ view: "project", id: "spc_1" });
    await press("Read it");
    expect(useMain.getState().route).toEqual({ view: "buildup", id: "bld_1" });
    expect(over()).toEqual(["The budget is spent."]);
  });
});
