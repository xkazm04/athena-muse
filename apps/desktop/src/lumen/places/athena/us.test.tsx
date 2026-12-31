// The two of us in each of its ways (tries/us), over a made-up daemon (testing/life.ts): all three hold and change the same
// things. And what a build shows of the ways that are being compared.

import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import { useMain } from "../../../main/store";
import { tidy } from "../../../testing/tidy";
import { CALM } from "../../setup/tone";
import { begin, button, click, open } from "./testing/life";
import { choose, COMPARES, tryOf } from "./tries/pick";
import { TRIES } from "./tries/registry";
import { areaOf } from "./tries/us/how";

vi.mock("../../../lib/api");
vi.mock("../../../lib/windows");
vi.mock("../../../lib/daemon", async (real) => (await import("../../../testing/quiet")).quietDaemon(await real()));

beforeEach(begin);
afterEach(() => act(async () => choose("us", "desk")));
tidy();

const settings = (over: object) => ({ ...useMain.getState().settings, person: { name: "" }, tone: { writing: CALM }, manner: { checkins: "off" }, ...over }) as never;

describe("each way to show the two of us", () => {
  it.each(TRIES.us.map((x) => x.id))("%s: what they agreed on opens where it can be changed, and what is never done without a signature stands", async (id) => {
    await act(async () => choose("us", id));
    await open("#athena/us");
    expect(await screen.findByText("Changing the project's brief")).toBeTruthy();
    await click(button(/Write to me in short sentences\./));
    expect(button("Forget it")).toBeTruthy();
  });

  it.each(["desk", "thread"])("%s: a dial is moved with the keys, and is stored once it rests", async (id) => {
    vi.mocked(api.setTone).mockResolvedValue(settings({ tone: { writing: { ...CALM, warmth: CALM.warmth + 1 } } }));
    await act(async () => choose("us", id));
    await open("#athena/us");
    const warmth = screen.getByRole("slider", { name: /^Warmth/ });
    expect(warmth.getAttribute("aria-valuenow") ?? (warmth as HTMLInputElement).value).toBe(String(CALM.warmth));
    if (warmth instanceof HTMLInputElement) await act(async () => void fireEvent.change(warmth, { target: { value: String(CALM.warmth + 1) } }));
    else await act(async () => void fireEvent.keyDown(warmth, { key: "ArrowUp" }));
    await vi.waitFor(() => expect(api.setTone).toHaveBeenCalledWith({ writing: { ...CALM, warmth: CALM.warmth + 1 } }));
  });

  it("the paper: each line is chosen where it stands", async () => {
    vi.mocked(api.setManner).mockResolvedValue(settings({ manner: { checkins: "often" } }));
    await act(async () => choose("us", "agreement"));
    await open("#athena/us");
    await act(async () => void fireEvent.change(screen.getByRole("combobox", { name: "I speak first" }), { target: { value: "often" } }));
    expect(api.setManner).toHaveBeenCalledWith({ checkins: "often" });
  });

  it("the table of signatures is sieved by where they hold, in its own head", async () => {
    vi.mocked(api.spaceRules).mockResolvedValue({ rules: [{ id: "r", covers: "Changing the project's brief", source: "catalog" }, { id: "w", covers: "Submitting a form", ref: "page_submit", source: "catalog" }] } as never);
    await open("#athena/us");
    await screen.findByText("Changing the project's brief");
    const table = within(screen.getByRole("table"));
    await act(async () => void fireEvent.change(table.getByRole("combobox", { name: "Where" }), { target: { value: "web" } }));
    expect(table.getAllByRole("row")).toHaveLength(2);
    expect(table.getByText("Submitting a form")).toBeTruthy();
    expect(table.queryByText("Changing the project's brief")).toBeNull();
  });
});

describe("what is compared", () => {
  it("is chosen only where the app is developed: a build shows the first of each, whatever was chosen before", async () => {
    expect(COMPARES).toBe(false);
    expect(Object.fromEntries(Object.entries(TRIES).map(([place, [first]]) => [place, first!.id]))).toEqual({ days: "year", projects: "mosaic", you: "words", us: "desk" });
    expect(tryOf("days", { days: "gone" })).toBe(TRIES.days[0]);
    await open("#athena/us");
    expect(document.querySelector(".lm-try")).toBeNull();
  });
});

it("a rule holds where its thing happens", () => {
  expect(["page_click", "twin_say", "app_share", "record_put", undefined].map((ref) => areaOf({ ref } as never))).toEqual(["web", "name", "others", "work", "work"]);
});
