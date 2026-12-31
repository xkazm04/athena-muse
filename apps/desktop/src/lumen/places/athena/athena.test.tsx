// Athena's own page, over a made-up daemon (testing/life.ts): the line that leads into the four parts, each part opened whole and left
// again, how the two of them work together, the addresses there are and the ones there were, and a first evening. She is
// there without being drawn (her/testing/quiet.ts).

import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import { DaemonError } from "../../../lib/daemon";
import { isRedirected, parseHash, type Route, routeSpace, toHash } from "../../../main/route";
import { useMain } from "../../../main/store";
import { tidy } from "../../../testing/tidy";
import { useHer } from "../../her/store";
import { aHome, homeIs } from "../../home/testing/homes";
import { setLocale } from "../../locale/t";
import { CALM } from "../../setup/tone";
import { useSheet } from "../../shell/state";
import { begin, button, click, FLAT, h2, life, open, press, turn } from "./testing/life";

vi.mock("../../../lib/api");
vi.mock("../../../lib/windows");
vi.mock("../../../lib/daemon", async (real) => (await import("../../../testing/quiet")).quietDaemon(await real()));

beforeEach(begin);
tidy();

const place = (name: string) => button(new RegExp(`^${name}`));
const box = () => document.querySelector<HTMLTextAreaElement>(".lm-dock textarea, .lm-dock input");

describe("the way into the four parts", () => {
  it("says in a few words how much each part holds, and what the person can do", async () => {
    await open();
    expect(document.querySelector("h1")!.textContent).toBe("Athena");
    expect(place("The days").textContent).toContain("Something waits for you.");
    expect(place("What I know of you").textContent).toContain("3 things");
    expect(place("What I keep for your projects").textContent).toContain("1 thing, for 1 project");
    expect(place("The two of us").textContent).toContain("1 thing we agreed on");
    expect(button("You have it wrong…")).toBeTruthy();
  });

  it("says over them what she says now of the one that is pointed at, by hand or by keyboard, once nothing waits", async () => {
    life.pages[0]!.page = `It snowed. ${"And then this and that happened. ".repeat(12)}`;
    life.did = life.did.filter((i) => i.outcome !== "waiting");
    await open();
    const says = () => document.querySelector(".lm-ath-says")!.textContent;
    expect(place("The days").textContent).toBe("The daysTodayIt snowed."); // the sentence is in it for who does not see it above
    expect(says()).toContain("Put me right where I am wrong.");
    fireEvent.pointerEnter(place("The days"));
    expect(says()).toBe("It snowed.");
    fireEvent.pointerLeave(place("The days"));
    act(() => place("The two of us").focus());
    expect(says()).toBe("Write to me in short sentences.");
  });

  it("opens each whole, goes from one to another, and back with Escape to where one was", async () => {
    await open();
    place("What I know of you").focus();
    await click(place("What I know of you"));
    expect(screen.getByRole("region", { name: "What I know of you" })).toBe(document.activeElement);
    expect(window.location.hash).toBe("#athena/you");
    await click(button("The two of us"));
    expect(h2()).toBe("The two of us");
    await press("Escape");
    expect(screen.queryByRole("region", { name: "The two of us" })).toBeNull();
    expect(place("The two of us")).toBe(document.activeElement);
  });

  it("leads to the days, which have the window for themselves, and is there again with the keyboard on them", async () => {
    await open();
    await click(place("The days"));
    expect(h2()).toBe("Monday, December 28");
    await press("Escape");
    await waitFor(() => expect(place("The days")).toBe(document.activeElement));
  });

  it("has her standing on its line, one of her, and in the corner by the question box in each part", async () => {
    homeIs("near");
    vi.mocked(api.home).mockResolvedValue(aHome({}));
    await open();
    const { her } = useHer.getState();
    await act(async () => useMain.getState().navigate({ view: "home" }));
    expect(her!.seat).toBe("home");
    await act(async () => useMain.getState().navigate({ view: "athena" }));
    expect(document.querySelectorAll(".lm-her")).toHaveLength(1);
    expect(her!.seat).toBe("home");
    await click(place("The days"));
    expect(document.querySelectorAll(".lm-her")).toHaveLength(1);
    expect(her!.seat).toBe("corner");
  });

  it("puts the beginning of a sentence into the question box, for the person to end", async () => {
    await open();
    await click(button("From now on…"));
    await waitFor(() => expect(box()?.value).toBe("From now on, always "));
  });

  it("invites on a first evening, in each place", async () => {
    Object.assign(life, { pages: [], did: [], kept: [], gone: [], turns: [], cards: [], spaces: [] });
    await open();
    const says = () => document.querySelector(".lm-ath-says")!.textContent;
    expect(says()).toContain("We have only just begun.");
    fireEvent.pointerEnter(place("The days"));
    expect(says()).toContain("I have done nothing yet.");
    expect(button("Remember that…")).toBeTruthy();
    await click(place("What I know of you"));
    expect(await screen.findByText(/^I know nothing of you yet\. Tell me one thing/)).toBeTruthy();
    await click(button("What I keep for your projects"));
    expect(screen.getByText(/^I keep nothing for a project yet\./)).toBeTruthy();
    await click(button("The two of us"));
    expect(screen.getByText(/^Nothing holds always yet\./)).toBeTruthy();
  });

  it("says what could not be read where it belongs, and the rest stands", async () => {
    vi.mocked(api.journal).mockRejectedValue(new DaemonError(500, "bad_request", "The journal is broken."));
    await open();
    expect(place("The days").textContent).toContain("The journal is broken.");
    expect(place("What I know of you").textContent).toContain("3 things");
  });

  it("wears the light the person chose, and speaks their language", async () => {
    await open();
    await act(async () => setLocale("ar"));
    expect(place("ما أعرفه عنك").textContent).toContain("3 أشياء");
  });
});

describe("the two of us", () => {
  it("says what holds always with the room that is left, and what is never done without a signature", async () => {
    life.kept.push({ ...life.kept[2]!, id: "mem_ten", line: "Never before ten.", created: "2026-12-20T10:00:00Z" });
    await open("#athena/us");
    const agreed = within(screen.getByRole("list", { name: "What we agreed on" })).getAllByRole("listitem");
    expect(agreed.map((li) => li.querySelector("button")!.textContent)).toEqual(["Never before ten.", "Write to me in short sentences."]);
    expect(screen.getByText("room for 1,952 more letters")).toBeTruthy();
    expect(await screen.findByText("Changing the project's brief")).toBeTruthy();
  });

  it("changes how she speaks, and what she calls the person, where it stands", async () => {
    vi.mocked(api.setManner).mockResolvedValue({ ...useMain.getState().settings, person: { name: "" }, tone: { writing: CALM }, manner: { checkins: "often" } } as never);
    await open("#athena/us");
    await click(button("often"));
    expect(api.setManner).toHaveBeenCalledWith({ checkins: "often" });
    expect(button("often").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText(/^I open the day, may speak first a few times/)).toBeTruthy();
    screen.getByRole("slider", { name: /^Warmth/ }).focus();
    await press("Escape"); // leaves the dial, as everywhere (shell/keys.ts)
    await press("Escape");
    expect(window.location.hash).toBe("#athena");
  });
});

describe("how she writes and what she calls the person", () => {
  const kept = (over: object) => ({ ...useMain.getState().settings, person: { name: "" }, tone: { writing: CALM }, manner: { checkins: "off" }, ...over }) as never;

  it("has the ready styles, stored as soon as one is chosen", async () => {
    const straight = { warmth: 1, brevity: 4, challenge: 4, initiative: 2 };
    vi.mocked(api.setTone).mockResolvedValue(kept({ tone: { writing: straight } }));
    await open("#athena/us");
    const styles = within(screen.getByRole("group", { name: "Ready styles" }));
    await click(styles.getByRole("button", { name: "Straight talker" }));
    expect(api.setTone).toHaveBeenCalledWith({ writing: straight });
    expect(styles.getByRole("button", { name: "Straight talker" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("keeps the name she calls them by, says where it goes, and takes it away again", async () => {
    vi.mocked(api.setPerson).mockImplementation(async (b) => kept({ person: { name: b.name } }));
    await open("#athena/us");
    const name = () => screen.getByRole("textbox", { name: "I call you" });
    fireEvent.change(name(), { target: { value: " Alex " } });
    expect(screen.getByText(/your twins, apps and routines never get it/)).toBeTruthy();
    await click(button("Keep it like this"));
    expect(api.setPerson).toHaveBeenLastCalledWith({ name: "Alex" });
    fireEvent.change(name(), { target: { value: "" } });
    await click(button("Keep it like this"));
    expect(api.setPerson).toHaveBeenLastCalledWith({ name: "" });
  });
});

describe("the addresses", () => {
  it.each<[string, Route]>([
    ["#athena", { view: "athena" }],
    ["#athena/days", { view: "athena", in: "days" }],
    ["#athena/days/2026-12-24", { view: "athena", in: "days", id: "2026-12-24" }],
    ["#athena/days/2026-12-24/turn_1", { view: "athena", in: "days", id: "2026-12-24", turn: "turn_1" }],
    ["#athena/you", { view: "athena", in: "you" }],
    ["#athena/projects", { view: "athena", in: "projects" }],
    ["#athena/projects/spc_a", { view: "athena", in: "projects", id: "spc_a" }],
    ["#athena/us", { view: "athena", in: "us" }],
  ])("%s is one of the page's own", (hash, route) => {
    expect(parseHash(hash)).toEqual(route);
    expect(toHash(route)).toBe(hash);
    expect(isRedirected(hash)).toBe(false);
  });

  it.each([
    ["#projects/core", "#athena/you"],
    ["#projects/core/memory", "#athena/you"],
    ["#projects/spc_a/memory", "#athena/projects/spc_a"],
    ["#athena/costs", "#settings/costs"],
    ["#athena/report", "#lumen"],
    ["#athena/waiting", "#athena/days/waiting"],
    ["#athena/p3", "#athena/days/p3"],
  ])("%s, kept from before, leads to %s", (hash, now) => {
    expect(isRedirected(hash)).toBe(true);
    expect(toHash(parseHash(hash))).toBe(now);
  });

  it("know a project of the page as a project's, and nothing else of it", () => {
    expect(routeSpace(parseHash("#athena/projects/spc_a"))).toBe("spc_a");
    expect(routeSpace(parseHash("#athena/days/2026-12-24"))).toBeUndefined();
    expect(parseHash("#athena/nowhere")).toEqual({ view: "athena" });
  });

  it("a page of her book is found among the days, by the number it had there", async () => {
    vi.mocked(api.conversationPage).mockImplementation(async (_space, before) =>
      before ? { turns: life.turns.slice(0, 2), earlier: 0 } : { turns: [turn("late", "person", "And in June?")], earlier: 1 },
    );
    await open("#athena/p1", { active: FLAT });
    await waitFor(() => expect(window.location.hash).toBe("#athena/days/2026-12-28/ask"));
    expect(await screen.findByText("Ten years of income.")).toBeTruthy();
  });

  it("one that never was leads to the days", async () => {
    await open("#athena/p99");
    await waitFor(() => expect(window.location.hash).toBe("#athena/days"));
    expect(h2()).toBe("Monday, December 28");
  });

  it("what waited in her book opens the sheet where everything is signed", async () => {
    await open("#athena/waiting");
    expect(useSheet.getState().open).toBe(true);
  });
});
