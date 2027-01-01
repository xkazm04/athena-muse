// The two of us (Thread.tsx), over a made-up daemon (testing/life.ts): what was agreed on hangs on the threads and is changed
// there, and under them how she is with the person. More of it is in athena.test.tsx.

import { act, fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../../lib/api";
import { useMain } from "../../../../main/store";
import { tidy } from "../../../../testing/tidy";
import { CALM } from "../../../setup/tone";
import { begin, button, click, open } from "../testing/life";
import { areaOf } from "./how";

vi.mock("../../../../lib/api");
vi.mock("../../../../lib/windows");
vi.mock("../../../../lib/daemon", async (real) => (await import("../../../../testing/quiet")).quietDaemon(await real()));

beforeEach(begin);
tidy();

const settings = (over: object) => ({ ...useMain.getState().settings, person: { name: "" }, tone: { writing: CALM }, manner: { checkins: "off" }, ...over }) as never;

describe("the two of us", () => {
  it("has what they agreed on, which opens where it can be changed, and what is never done without a signature", async () => {
    await open("#athena/us");
    expect(await screen.findByText("Changing the project's brief")).toBeTruthy();
    await click(button(/Write to me in short sentences\./));
    expect(button("Forget it")).toBeTruthy();
  });

  it("stores a dial that was moved once it rests", async () => {
    vi.mocked(api.setTone).mockResolvedValue(settings({ tone: { writing: { ...CALM, warmth: CALM.warmth + 1 } } }));
    await open("#athena/us");
    const warmth = screen.getByRole<HTMLInputElement>("slider", { name: /^Warmth/ });
    expect(warmth.value).toBe(String(CALM.warmth));
    await act(async () => void fireEvent.change(warmth, { target: { value: String(CALM.warmth + 1) } }));
    await vi.waitFor(() => expect(api.setTone).toHaveBeenCalledWith({ writing: { ...CALM, warmth: CALM.warmth + 1 } }));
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

it("a rule holds where its thing happens", () => {
  expect(["page_click", "twin_say", "app_share", "record_put", undefined].map((ref) => areaOf({ ref } as never))).toEqual(["web", "name", "others", "work", "work"]);
});
