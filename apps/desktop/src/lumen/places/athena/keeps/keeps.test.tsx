// What she keeps and knows, in its one table (Table.tsx), over the made-up daemon of her page: found, sieved, sorted and read
// page by page in its own head, a project opened from its line, and a thing taken into the talk with her. What is done with
// one of them is in ../memory.test.tsx.

import { act, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../../lib/api";
import { tidy } from "../../../../testing/tidy";
import { usePoint } from "../../../shell/state";
import { at, begin, button, click, fact, FLAT, life, open, type } from "../testing/life";

vi.mock("../../../../lib/api");
vi.mock("../../../../lib/windows");
vi.mock("../../../../lib/daemon", async (real) => (await import("../../../../testing/quiet")).quietDaemon(await real()));

beforeEach(begin);
tidy();

const rows = () => [...document.querySelectorAll<HTMLElement>("tbody tr")];
const ids = () => rows().map((r) => r.querySelector<HTMLElement>("[data-fact]")!.dataset.fact);
const pressFact = async (id: string) => {
  await click(document.querySelector(`button[data-fact="${id}"]`)!);
  const text = await screen.findByLabelText<HTMLTextAreaElement>("Put it right");
  await waitFor(() => expect(text.readOnly).toBe(false));
};

it("a thing is taken into the talk with her from where it stands, and what it was before is said", async () => {
  await open("#athena/you");
  await pressFact("mem_petr");
  expect(screen.getByText("Petr eats everything.").tagName).toBe("DEL");
  await click(button("Talk with me about it"));
  expect(usePoint.getState().refs.map((r) => r.label)).toEqual(["Petr eats no fish."]);
});

it("a project is opened from its line, with its switch and what holds everywhere one press away", async () => {
  await open("#athena/projects");
  await click(button("Flat in Vinohrady"));
  expect(window.location.hash).toBe(`#athena/projects/${FLAT}`);
  await click(button("More of Flat in Vinohrady"));
  expect(await screen.findByRole("button", { name: "Open the project" })).toBeTruthy();
  expect(await screen.findByText("Write to me in short sentences.")).toBeTruthy();
});

describe("with hundreds of them", () => {
  beforeEach(() => {
    for (let i = 0; i < 450; i++) life.kept.push(fact(`n${i}`, `Note ${i} on ${i % 3 ? "bread" : "Lisbon"}.`, { created: at(1 + (i % 27), 9, i % 60), by: i % 2 ? "person" : "athena", ...(i % 10 ? {} : { personal: true }) }));
  });

  it("has all of them page by page, sieved and sorted in its head", async () => {
    await open("#athena/you");
    await waitFor(() => expect(screen.getByText(/ of 453$/)).toBeTruthy());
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

  it("finds the oldest of them by its words", async () => {
    await open("#athena/you");
    await waitFor(() => expect(screen.getByText(/ of 453$/)).toBeTruthy());
    await type(screen.getByRole("searchbox"), "note 449");
    await waitFor(() => expect(ids()).toEqual(["n449"]));
  });
});

it("what cannot be read is said, and is tried again", async () => {
  vi.mocked(api.memory).mockRejectedValue(new Error("no"));
  await open("#athena/you");
  await screen.findByRole("alert");
  act(begin);
  await click(button("Try again"));
  await waitFor(() => expect(ids()).toContain("mem_worry"));
});
