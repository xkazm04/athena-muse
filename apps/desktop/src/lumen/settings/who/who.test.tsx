// Who does what: the rows of the daemon by activity, the models under them, and what is sorted and sifted in the head.
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import type { ActivityRow } from "../../../lib/contract";
import { resetMain, useMain } from "../../../main/store";
import { aProject } from "../../../testing/made";
import { tidy } from "../../../testing/tidy";
import { doneOf, MOST_FIRST } from "./model";
import { Who } from "./Who";

vi.mock("../../../lib/api");

const NOTHING = { cost_usd: 0, cost_estimated: false, unpriced: 0, plan_calls: 0, plan_usd: 0, free_calls: 0 };
const row = (activity: ActivityRow["activity"], model: string, calls: number, tokens: number, ms: number | undefined, more: Partial<ActivityRow["took"]> = { plan_calls: calls }, of: Partial<ActivityRow> = {}): ActivityRow => ({
  activity, engine: "claude_code", model, took: { ...NOTHING, calls, ...more }, input_tokens: tokens, output_tokens: 0, untold: 0, failed: 0, ...(ms === undefined ? {} : { ms }), ...of,
});
const ROWS = [
  row("talk", "opus", 40, 400_000, 9000),
  row("pages", "opus", 3, 100_000, 150_000),
  row("pages", "sonnet", 5, 900_000, 4000, { plan_calls: 0, cost_usd: 3.1 }, { engine: "claude_api", failed: 1 }),
  row("code", "gpt", 2, 0, undefined, { plan_calls: 2 }, { engine: "codex", untold: 2 }),
];

beforeEach(() => {
  resetMain();
  useMain.setState({ spaces: [aProject({ id: "spc_a", name: "Bakery" })] });
  vi.mocked(api.ledgerActivities).mockResolvedValue({ rows: ROWS, months: ["2026-12", "2026-11"] });
});
tidy();

const show = () => act(async () => void render(<Who />));
const press = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const pick = (name: string, value: string) => act(async () => void fireEvent.change(screen.getByRole("combobox", { name }), { target: { value } }));
const names = () => [...document.querySelectorAll("tbody th")].map((x) => x.textContent);
const line = (name: string) => [...screen.getByRole("rowheader", { name }).closest("tr")!.children].slice(1).map((x) => x.textContent);

describe("who does what", () => {
  it("has one line for an activity, what took most first, and its models on a press", async () => {
    await show();
    expect(names()).toEqual(["Pages", "Talking with you", "Work on code"]);
    expect(line("Pages")).toEqual(["2 models ", "81 failed", "1M", "$3.10, on your plan", "4 sec to 2.5 min"]);
    expect(line("Talking with you")).toEqual(["opusClaude Code", "40", "400K", "on your plan", "9 sec"]);
    await press("Pages: 2 models");
    const parts = [...document.querySelectorAll("[data-part]")].map((x) => x.textContent);
    expect(parts).toHaveLength(2);
    expect(parts[0]).toContain("sonnet");
  });

  it("says that tokens are not known, and never none, where the calls did not tell them", async () => {
    await show();
    expect(line("Work on code")).toEqual(["gptCodex", "2", "not known", "on your plan", ""]);
  });

  it("sorts by the column that is pressed, and the other way on a second press", async () => {
    await show();
    await press(/^Calls/);
    expect(names()).toEqual(["Talking with you", "Pages", "Work on code"]);
    await press(/^Calls/);
    expect(names()).toEqual(["Work on code", "Pages", "Talking with you"]);
    expect(screen.getByRole("columnheader", { name: /Calls/ }).getAttribute("aria-sort")).toBe("ascending");
  });

  it("keeps to one model, with the sum of it alone", async () => {
    await show();
    await pick("Model", "claude_code opus");
    expect(names()).toEqual(["Talking with you", "Pages"]);
    const foot = document.querySelector("tfoot")!;
    expect(within(foot as HTMLElement).getByText("43")).toBeTruthy();
  });

  it("asks for a month and for a project", async () => {
    await show();
    await pick("Time", "2026-11");
    await pick("Project", "spc_a");
    expect(vi.mocked(api.ledgerActivities).mock.calls).toEqual([[undefined, undefined], ["2026-11", undefined], ["2026-11", "spc_a"]]);
  });

  it("says why it could not be read, and reads it again", async () => {
    vi.mocked(api.ledgerActivities).mockRejectedValueOnce(new Error("no"));
    await show();
    expect(screen.getByRole("alert")).toBeTruthy();
    await press("Try again");
    expect(names()).toHaveLength(3);
  });

  it("says that nothing was done", async () => {
    vi.mocked(api.ledgerActivities).mockResolvedValue({ rows: [], months: [] });
    await show();
    expect(screen.getByText("Nothing was done in this time.")).toBeTruthy();
  });

  it("adds up to every call, however it is sifted", () => {
    expect(doneOf(ROWS, "", MOST_FIRST).reduce((n, d) => n + d.sum.calls, 0)).toBe(50);
  });
});
