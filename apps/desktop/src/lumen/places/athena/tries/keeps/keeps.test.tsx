// The ways to show what she keeps and knows (index.ts), over the made-up daemon of her page: each has everything, finds it,
// and in each a thing is put right, held, forgotten and taken into the talk with her.

import { act, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../../../lib/api";
import { CORE } from "../../../../../lib/contract";
import { useMain } from "../../../../../main/store";
import { tidy } from "../../../../../testing/tidy";
import { usePoint } from "../../../../shell/state";
import { at, begin, button, click, fact, FLAT, life, type } from "../../testing/life";
import { SaidLine } from "../../kit";
import { PROJECTS_TRIES, YOU_TRIES } from "./index";
import { resetEverything } from "./read";
import type { Try } from "./types";

vi.mock("../../../../../lib/api");
vi.mock("../../../../../lib/windows");
vi.mock("../../../../../lib/daemon", async (real) => (await import("../../../../../testing/quiet")).quietDaemon(await real()));

beforeEach(() => {
  begin();
  resetEverything();
  act(() => useMain.setState({ spaces: life.spaces, spacesLoad: "ready", route: { view: "athena", in: "projects" } }));
});
tidy();

const NAMES = "The deposit worries you.";
const LIFT = "It has no lift.";
const of = (tries: readonly Try[], id: string) => tries.find((x) => x.id === id)!.Component;
async function show(tries: readonly Try[], id: string, first: string) {
  const Component = of(tries, id);
  render(
    <>
      <Component />
      <SaidLine />
    </>,
  );
  await waitFor(() => expect(document.querySelector(".lm-keeps")!.innerHTML).toContain(first));
}
const pressFact = async (id: string) => click(document.querySelector(`button[data-fact="${id}"]`)!);
const words = () => screen.findByLabelText<HTMLTextAreaElement>("Put it right");
const search = () => screen.getAllByRole("searchbox")[0]!;

describe("every way to show them", () => {
  it.each(YOU_TRIES.map((x) => x.id))("%s: what she knows of the person is put right, held, forgotten and talked about", async (id) => {
    await show(YOU_TRIES, id, NAMES);
    await pressFact("mem_worry");
    const text = await words();
    await waitFor(() => expect(text.readOnly).toBe(false));
    await type(text, "The deposit worried you.");
    await click(button("Keep it like this"));
    expect(api.editMemory).toHaveBeenCalledWith(CORE, "mem_worry", "The deposit worried you.");
    await pressFact("mem_worry");
    await words();
    await click(button("Hold to it always"));
    expect(api.holdMemory).toHaveBeenCalledWith(CORE, "mem_worry", true);
    await pressFact("mem_worry");
    await words();
    await click(button("Talk with me about it"));
    expect(usePoint.getState().refs.map((r) => r.label)).toEqual([NAMES]);
    await click(button("Forget it"));
    expect(api.deleteMemory).toHaveBeenCalledWith(CORE, "mem_worry", false);
    await waitFor(() => expect(document.querySelector(".lm-keeps button[data-fact='mem_worry']")).toBeNull());
    await click(within(document.querySelector<HTMLElement>(".lm-ath-said")!).getByRole("button", { name: "Bring it back" }));
    await waitFor(() => expect(document.querySelector(".lm-keeps button[data-fact='mem_worry']")).toBeTruthy());
  });

  it.each(YOU_TRIES.map((x) => x.id))("%s: finds by words, and keeps what is typed in the person's own", async (id) => {
    await show(YOU_TRIES, id, NAMES);
    await type(search(), "fish");
    await waitFor(() => expect([...document.querySelectorAll(".lm-keeps li button[data-fact], .lm-keeps tbody button[data-fact]")].map((b) => b.getAttribute("data-fact"))).toEqual(["mem_petr"]));
    await click(button("Keep it in these words"));
    expect(api.addMemory).toHaveBeenCalledWith(CORE, "fish");
  });

  it.each(PROJECTS_TRIES.map((x) => x.id))("%s: a project is opened, with its switch and what holds everywhere", async (id) => {
    await show(PROJECTS_TRIES, id, LIFT);
    const open = document.querySelector<HTMLElement>(`button[data-project="${FLAT}"]`) ?? screen.getByRole("button", { name: "Flat in Vinohrady" });
    await click(open);
    expect(window.location.hash).toBe(`#athena/projects/${FLAT}`);
    const more = screen.queryByRole("button", { name: "More of Flat in Vinohrady" });
    if (more) await click(more);
    expect(await screen.findByRole("button", { name: "Open the project" })).toBeTruthy();
    expect(await screen.findByText("Write to me in short sentences.")).toBeTruthy();
    await click(screen.getByRole("switch"));
    expect(api.setCoreRecall).toHaveBeenCalledWith(FLAT, false);
    await pressFact("mem_lift");
    await words();
    await click(button("Let it count everywhere"));
    expect(api.makeCore).toHaveBeenCalledWith(FLAT, "mem_lift");
  });

  it.each(PROJECTS_TRIES.map((x) => x.id))("%s: a project and a thing are found by words", async (id) => {
    life.kept.push(fact("mem_font", "The titles are set large.", { space_id: life.spaces[1]!.id }));
    await show(PROJECTS_TRIES, id, LIFT);
    await type(search(), "lift");
    await waitFor(() => expect(document.querySelector(".lm-keeps")!.textContent).not.toContain("titles"));
    expect(document.querySelector(".lm-keeps")!.innerHTML).toContain(LIFT);
  });
});

describe("with hundreds of them", () => {
  beforeEach(() => {
    for (let i = 0; i < 450; i++) life.kept.push(fact(`n${i}`, `Note ${i} on ${i % 3 ? "bread" : "Lisbon"}.`, { created: at(1 + (i % 27), 9, i % 60), by: i % 2 ? "person" : "athena", ...(i % 10 ? {} : { personal: true }) }));
  });

  it("the table has all of them page by page, sieved and sorted in its head", async () => {
    await show(YOU_TRIES, "table", NAMES);
    await waitFor(() => expect(screen.getByText(/ of 453$/)).toBeTruthy());
    const rows = () => [...document.querySelectorAll("tbody tr")];
    const n = rows().length;
    expect(n).toBeLessThan(30);
    await click(button("The next page"));
    expect(screen.getByText(`${n + 1} to ${2 * n} of 453`)).toBeTruthy();
    await type(screen.getByRole("combobox", { name: "Who finds it" }), "us");
    expect(screen.getByText(`1 to ${n} of 45`)).toBeTruthy();
    await click(button("Sort by: Since"));
    expect(screen.getByRole("columnheader", { name: /Since/ }).getAttribute("aria-sort")).toBe("ascending");
    const days = rows().map((r) => r.querySelector("time")!.dateTime);
    expect([...days].sort()).toEqual(days);
  });

  it("two words that are pressed leave what has both", async () => {
    life.kept.push(fact("both", "The bread of Lisbon is dark."), fact("b2", "Dark bread keeps longer."));
    await show(YOU_TRIES, "words", NAMES);
    const word = (name: RegExp) => within(screen.getByRole("group", { name: "What it is about" })).getByRole("button", { name });
    await waitFor(() => expect(word(/^dark/)).toBeTruthy());
    await click(word(/^dark/));
    const left = () => [...document.querySelectorAll(".lm-keeps li button[data-fact]")].map((b) => b.getAttribute("data-fact"));
    expect(left().sort()).toEqual(["b2", "both"]);
    await click(button("All of it"));
    expect(left().length).toBe(60);
  });

  it("the circles have a mark for each, and a ring leaves its own in the list", async () => {
    await show(YOU_TRIES, "circles", NAMES);
    await waitFor(() => expect(document.querySelectorAll(".lm-keeps-field > button")).toHaveLength(453));
    await click(within(screen.getByRole("group", { name: "Who finds it" })).getByRole("button", { name: /between us two/ }));
    expect(document.querySelectorAll(".lm-keeps li button[data-fact]")).toHaveLength(45);
  });
});

it("a mark on a thread says its words, and the arrows go from one to the next", async () => {
  life.kept.push(fact("mem_older", "The cellar is damp.", { space_id: FLAT, created: at(20) }));
  await show(PROJECTS_TRIES, "threads", LIFT);
  const mark = (id: string) => document.querySelector<HTMLElement>(`.lm-keeps-thread button[data-fact="${id}"]`)!;
  act(() => mark("mem_lift").focus());
  expect(document.querySelector(".lm-keeps-tip")!.textContent).toContain(LIFT);
  act(() => void mark("mem_lift").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })));
  expect(document.activeElement).toBe(mark("mem_older"));
});

it("what cannot be read is said, and is tried again", async () => {
  vi.mocked(api.memory).mockRejectedValue(new Error("no"));
  const Component = of(YOU_TRIES, "table");
  render(<Component />);
  await screen.findByRole("alert");
  begin();
  await click(button("Try again"));
  await waitFor(() => expect(screen.getByText(NAMES)).toBeTruthy());
});
