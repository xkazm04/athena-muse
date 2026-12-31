// What Athena keeps (ADR 0039, ADR 0137), as her page has it, over a made-up daemon (testing/life.ts): what she knows of the
// person and what she keeps for each project, found by words, told, put right, held always, moved, forgotten and brought
// back; who told it, what it was before and who else finds it; what a paired computer holds otherwise; and 400 facts.

import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import { CORE } from "../../../lib/contract";
import { DaemonError } from "../../../lib/daemon";
import { useMain } from "../../../main/store";
import { tidy } from "../../../testing/tidy";
import { at, begin, button, click, fact, FLAT, flat, h2, life, open, press, read, site, type } from "./testing/life";
import { choose } from "./tries/pick";

vi.mock("../../../lib/api");
vi.mock("../../../lib/windows");
vi.mock("../../../lib/daemon", async (real) => (await import("../../../testing/quiet")).quietDaemon(await real()));

beforeEach(async () => {
  begin();
  // the lists of before, which every fact can be found in; the ways that are compared have keeps.test.tsx
  await act(async () => (choose("you", "now"), choose("projects", "now")));
});
tidy();

const known = (name = "What I know of you") => [...within(screen.getByRole("list", { name })).getAllByRole("listitem")].map((li) => li.querySelector("button")!.textContent);
const under = (words: string) => screen.getByText(words).closest("li")!;
const find = (name = "Find, or tell me something to keep") => screen.getByRole("searchbox", { name });
const field = () => screen.findByLabelText<HTMLTextAreaElement>("Put it right");
/** Opens a fact and waits until every word of it is there. */
async function putRight(words: string): Promise<HTMLTextAreaElement> {
  await click(button(words));
  const text = await field();
  await waitFor(() => expect(text.readOnly).toBe(false));
  return text;
}
const said = () => document.querySelector(".lm-ath-said")!.textContent;

describe("what she knows of the person", () => {
  it("stands newest first, each with who told it, when, and what it was before; what holds always stands with the two of us", async () => {
    life.kept.push(fact("mem_pc", "You pay by card.", { by: "device", device: "Studio PC", edited: at(27), created: at(25) }));
    await open("#athena/you");
    expect(known()).toEqual(["The deposit worries you.", "Petr eats no fish.", "You pay by card."]);
    expect(under("The deposit worries you.").textContent).toContain("I noticed · ");
    expect(under("You pay by card.").textContent).toMatch(/From Studio PC · .* · in your words/);
    expect(within(under("Petr eats no fish.")).getByText("Petr eats everything.").tagName).toBe("DEL");
  });

  it("says who else finds what was kept from the talk outside any project: nobody, or the one project it was about", async () => {
    life.kept.push(fact("own", "You sleep badly.", { personal: true }), fact("about", "The bank is slow.", { about: FLAT }));
    await open("#athena/you");
    expect(under("You sleep badly.").textContent).toContain("between us two");
    expect(under("The bank is slow.").textContent).toContain("about Flat in Vinohrady");
    await putRight("You sleep badly.");
    expect(screen.getByText(/Nobody else finds it/)).toBeTruthy();
  });

  it("is found by words, among what was said too, which leads to its day", async () => {
    life.kept.push(fact("ep_fish", "Does Petr eat fish?", { kind: "episode", turn_id: "ask", created: at(28, 11) }));
    await open("#athena/you");
    await type(find(), "fish");
    await waitFor(() => expect(known()).toEqual(["Petr eats no fish."]));
    await click(await screen.findByRole("button", { name: /^Does Petr eat fish/ }));
    expect(window.location.hash).toBe("#athena/days/2026-12-28/ask");
  });

  it("is told in the person's own words, and a refusal is said and the words stay", async () => {
    vi.mocked(api.addMemory).mockRejectedValueOnce(new DaemonError(400, "bad_request", "That is a key, and no key is kept."));
    await open("#athena/you");
    expect(screen.queryByRole("button", { name: "Keep it in these words" })).toBeNull();
    await type(find(), " Mornings are best. ");
    await waitFor(() => expect(screen.getByText("I know nothing like that.")).toBeTruthy());
    await click(button("Keep it in these words"));
    expect(said()).toBe("That is a key, and no key is kept.");
    expect((find() as HTMLInputElement).value).toBe(" Mornings are best. ");
    await click(button("Keep it in these words"));
    expect(api.addMemory).toHaveBeenLastCalledWith(CORE, "Mornings are best.");
    expect(said()).toBe("I keep it.");
    expect((find() as HTMLInputElement).value).toBe("");
  });

  it("is read again when a memory changes", async () => {
    await open("#athena/you");
    life.kept.push(fact("new", "You sing.", { created: at(28, 17) }));
    await act(async () => useMain.setState((s) => ({ memoryRev: s.memoryRev + 1 })));
    await waitFor(() => expect(known()[0]).toBe("You sing."));
  });

  it("says why it could not be read, and reads it again", async () => {
    await open("#athena/us");
    vi.mocked(api.memory).mockRejectedValueOnce(new DaemonError(0, "bad_request", "Athena's background service is not reachable"));
    await click(button("What I know of you"));
    expect(await screen.findByText("Athena's background service is not reachable")).toBeTruthy();
    await click(button("Try again"));
    await waitFor(() => expect(known()).toHaveLength(2));
  });

  it("lists what paired computers hold otherwise; a daemon without its pairing layer has nothing to compare", async () => {
    vi.mocked(api.memoryConflicts).mockResolvedValue({
      conflicts: [
        { id: "a", peer_id: "p", ours: "Prefers mornings", theirs: "Prefers evenings" },
        { id: "b", peer_id: "p", ours: "Has a cat", withdrawn: "deleted" },
        { id: "c", peer_id: "p", ours: "Has a dog", withdrawn: "corrected" },
      ] as never,
      total: 3,
    });
    await open("#athena/you");
    const held = (await screen.findByText("3 that another computer holds otherwise")).closest("section")!;
    expect([...held.querySelectorAll("small")].map((s) => s.textContent)).toEqual(["there it says: Prefers evenings", "it was forgotten there", "its words were changed there"]);
    vi.mocked(api.memoryConflicts).mockRejectedValue(new DaemonError(404, "unknown_ref", "no such route"));
    await act(async () => useMain.setState((s) => ({ memoryRev: s.memoryRev + 1 })));
    await waitFor(() => expect(screen.queryByText(/another computer holds otherwise/)).toBeNull());
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("one fact, put right where it stands", () => {
  it("is changed from every word of it, line breaks too, and back", async () => {
    life.whole.mem_worry = "The deposit worries you.\r\nAll of it.";
    await open("#athena/you");
    const text = await putRight("The deposit worries you.");
    expect(text.value).toBe("The deposit worries you.\nAll of it.");
    expect((button("Keep it like this") as HTMLButtonElement).disabled).toBe(true);
    await type(text, "The rent worries me.");
    await click(button("Keep it like this"));
    expect(api.editMemory).toHaveBeenCalledWith(CORE, "mem_worry", "The rent worries me.");
    await click(button("As it was before"));
    expect(api.editMemory).toHaveBeenLastCalledWith(CORE, "mem_worry", "The deposit worries you.\nAll of it.");
  });

  it("is not written before every word was read, and is read again where that failed", async () => {
    vi.mocked(api.memoryDetail).mockRejectedValueOnce(new DaemonError(500, "bad_request", "The store is locked."));
    await open("#athena/you");
    await click(button("The deposit worries you."));
    expect(await screen.findByText("The store is locked.")).toBeTruthy();
    const text = await field();
    expect(text.readOnly).toBe(true);
    await type(text, "Something else");
    expect((button("Keep it like this") as HTMLButtonElement).disabled).toBe(true);
    await click(button("Try again"));
    await waitFor(() => expect(text.readOnly).toBe(false));
  });

  it("closes with Escape before the place does", async () => {
    await open("#athena/you");
    fireEvent.keyDown(await putRight("The deposit worries you."), { key: "Escape" });
    expect(screen.queryByLabelText("Put it right")).toBeNull();
    expect(h2()).toBe("What I know of you");
  });

  it("says when it was kept and what the turn it came from had read, and leads to what was said then", async () => {
    life.kept.push(fact("web", "The bank closes at four.", { read: "the page on bank.example", turn_id: "ask", created: at(28, 11) }));
    await open("#athena/you");
    await putRight("The bank closes at four.");
    expect(screen.getByText(/read from the page on bank\.example/)).toBeTruthy();
    await click(button("What we said then"));
    expect(window.location.hash).toBe("#athena/days/2026-12-28/ask");
  });

  it("gives way to what was before it", async () => {
    await open("#athena/you");
    await putRight("Petr eats no fish.");
    expect(screen.getByText(/what stood before held until Dec 26/)).toBeTruthy();
    await click(button("What was before is true"));
    expect(api.undoMemory).toHaveBeenCalledWith(CORE, "mem_petr");
  });

  it("is held always, and a refusal for want of room is said", async () => {
    await open("#athena/you");
    await putRight("The deposit worries you.");
    await click(button("Hold to it always"));
    expect(api.holdMemory).toHaveBeenCalledWith(CORE, "mem_worry", true);
    vi.mocked(api.holdMemory).mockRejectedValue(new DaemonError(400, "bad_request", "There is no room for it."));
    await putRight("Petr eats no fish.");
    await click(button("Hold to it always"));
    expect(said()).toBe("There is no room for it.");
  });

  it("says so when longer words left one that held always no room, and it is let go of on a press", async () => {
    vi.mocked(api.editMemory).mockResolvedValue({ id: "mem_short", kind: "fact" } as never);
    await open("#athena/us");
    await type(await putRight("Write to me in short sentences."), "Write to me in very short sentences.");
    await click(button("Keep it like this"));
    expect(said()).toMatch(/^There was no room for it among what always holds/);
    await putRight("Write to me in short sentences.");
    await click(button("Not always any more"));
    expect(api.holdMemory).toHaveBeenCalledWith(CORE, "mem_short", false);
  });

  it("is given to an open project; none is offered where every one is closed", async () => {
    life.spaces = [{ ...flat, phase: "closed" }, site];
    await open("#athena/you");
    await putRight("The deposit worries you.");
    await click(button("Give it to a project"));
    expect(screen.queryByText("Flat in Vinohrady")).toBeNull();
    await click(button("Give it"));
    expect(api.moveMemory).toHaveBeenCalledWith("mem_worry", site.id);
    await act(async () => useMain.setState({ spaces: [{ ...flat, phase: "closed" }] }));
    await putRight("Petr eats no fish.");
    expect(screen.queryByRole("button", { name: "Give it to a project" })).toBeNull();
  });
});

describe("forgetting", () => {
  it("lets one go, which can come back at once or within the day", async () => {
    await open("#athena/you");
    await putRight("The deposit worries you.");
    expect(button("Forget it").title).toMatch(/^The conversation itself stays/);
    await click(button("Forget it"));
    expect(api.deleteMemory).toHaveBeenCalledWith(CORE, "mem_worry", false);
    expect(said()).toContain("For a day it can come back");
    await waitFor(() => expect(known()).toEqual(["Petr eats no fish."]));
    await click(within(document.querySelector<HTMLElement>(".lm-ath-said")!).getByRole("button", { name: "Bring it back" }));
    await waitFor(() => expect(known()).toContain("The deposit worries you."));
    vi.mocked(api.restoreMemory).mockRejectedValueOnce(new DaemonError(409, "bad_request", "The day is over."));
    await click(within(under("You want two balconies.")).getByRole("button", { name: "Bring it back" }));
    expect(said()).toBe("The day is over.");
    expect(under("You want two balconies.")).toBeTruthy();
  });

  it("offers what was said then only where it is kept, and brings both back", async () => {
    life.exchange.mem_worry = fact("ep_w", "The deposit is high.", { kind: "episode" });
    life.gone = [fact("ep_w", "The deposit is high.", { kind: "episode" })];
    await open("#athena/you");
    await putRight("Petr eats no fish.");
    expect(screen.queryByRole("button", { name: "Forget it, and what we said then" })).toBeNull();
    await putRight("The deposit worries you.");
    await click(button("Forget it, and what we said then"));
    expect(api.deleteMemory).toHaveBeenCalledWith(CORE, "mem_worry", true);
    await click(within(document.querySelector<HTMLElement>(".lm-ath-said")!).getByRole("button", { name: "Bring it back" }));
    expect(vi.mocked(api.restoreMemory).mock.calls.map(([, id]) => id)).toEqual(["ep_w", "mem_worry"]);
  });

  it("reads her pages again: one written from it is gone with it", async () => {
    await open("#athena/you");
    const before = vi.mocked(api.journal).mock.calls.length;
    await putRight("The deposit worries you.");
    await click(button("Forget it"));
    await waitFor(() => expect(vi.mocked(api.journal).mock.calls.length).toBeGreaterThan(before));
  });
});

describe("what she keeps for the projects", () => {
  it("names those she keeps something for, the others on a press, and says the newest of one that is pointed at", async () => {
    await open("#athena/projects");
    const names = () => [...document.querySelectorAll(".lm-ath-projects button")].map((b) => b.getAttribute("aria-label"));
    expect(names()).toEqual(["Flat in Vinohrady, one thing"]);
    await act(async () => void fireEvent.focus(button("Flat in Vinohrady, one thing")));
    expect(document.querySelector(".lm-ath-newest")!.textContent).toContain("It has no lift.");
    await click(button("One project I keep nothing for"));
    expect(names()).toHaveLength(2);
  });

  it("finds a project by its name and a fact in any of them, but none that is core's", async () => {
    life.kept.push(fact("site", "The studio works for theatres.", { space_id: site.id }));
    await open("#athena/projects");
    await type(find("Find a project, or anything I keep for one"), "studio");
    await waitFor(() => expect(known("What I keep for your projects")).toEqual(["The studio works for theatres."]));
    expect(under("The studio works for theatres.").textContent).toContain("The studio's site · I noticed");
    expect(button("The studio's site, 0 things")).toBeTruthy();
    await type(find("Find a project, or anything I keep for one"), "deposit");
    expect(await screen.findByText("I know nothing like that.")).toBeTruthy();
  });

  it("has all that is kept for one, its own first, then what counts in every project", async () => {
    await open(`#athena/projects/${FLAT}`);
    expect(h2()).toBe("Flat in Vinohrady");
    expect(known("What I keep for your projects")).toEqual(["It has no lift."]);
    const core = screen.getByRole("heading", { name: "What counts in every project" }).closest("section")!;
    expect(core.textContent).toContain("Write to me in short sentences.");
    await putRight("It has no lift.");
    await click(button("Let it count everywhere"));
    expect(api.makeCore).toHaveBeenCalledTimes(1);
    expect(api.makeCore).toHaveBeenCalledWith(FLAT, "mem_lift");
    await type(find(), "The cellar is dry.");
    await click(button("Keep it in these words"));
    expect(api.addMemory).toHaveBeenCalledWith(FLAT, "The cellar is dry.");
    await press("Escape");
  });

  it("turns off what reaches a project out of core, and reads the projects again", async () => {
    await open(`#athena/projects/${FLAT}`);
    const before = vi.mocked(api.spaces).mock.calls.length;
    life.spaces = [{ ...flat, core_recall: false }, site];
    await click(screen.getByRole("switch", { name: /^What I know of you counts here too/ }));
    expect(api.setCoreRecall).toHaveBeenCalledWith(FLAT, false);
    expect(vi.mocked(api.spaces).mock.calls.length).toBeGreaterThan(before);
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("false");
  });

  it("says when there is no such project, and why where they could not be read", async () => {
    await open("#athena/projects/spc_none");
    expect(screen.getByText("There is no such project any more.")).toBeTruthy();
    await act(async () => useMain.setState({ spacesLoad: "problem", spacesProblem: "The list is broken." }));
    expect(screen.getByText("The list is broken.")).toBeTruthy();
  });
});

describe("400 facts", () => {
  it("in core stand forty at a time, are found by words, and the picture counts them all", async () => {
    life.kept = Array.from({ length: 400 }, (_, i) => fact(`m${i}`, `Thing ${i} of yours.`, { created: new Date(Date.parse(at(28, 9)) - i * 3_600_000).toISOString() }));
    await open("#athena");
    expect(button(/^What I know of you/).textContent).toContain("400 things");
    await click(button(/^What I know of you/));
    await waitFor(() => expect(known()).toHaveLength(40));
    await click(button("360 more"));
    await waitFor(() => expect(known()).toHaveLength(80));
    await type(find(), "thing 399");
    await waitFor(() => expect(known()).toEqual(["Thing 399 of yours."]));
  });

  it("over sixty projects are found by name and by words", async () => {
    life.spaces = Array.from({ length: 60 }, (_, i) => ({ ...flat, id: `s${i}`, name: `Project ${i}`, counts: { facts: 7, episodes: 0 } }));
    life.kept = Array.from({ length: 420 }, (_, i) => fact(`m${i}`, `Thing ${i} for it.`, { space_id: `s${i % 60}` }));
    await open("#athena/projects");
    expect(document.querySelectorAll(".lm-ath-projects button")).toHaveLength(60);
    await type(find("Find a project, or anything I keep for one"), "project 59");
    await waitFor(() => expect(document.querySelectorAll(".lm-ath-projects button")).toHaveLength(1));
    await type(find("Find a project, or anything I keep for one"), "thing 419");
    await waitFor(() => expect(known("What I keep for your projects")).toEqual(["Thing 419 for it."]));
    await read();
  });
});
