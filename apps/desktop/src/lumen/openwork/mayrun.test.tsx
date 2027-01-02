// What an agent may run besides the checks: shown with how far each goes, added once the service said yes, and a no in the
// service's own words where it was typed.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Roadmap, RoadmapBody } from "../../lib/contract";
import { setLocale } from "../locale/t";
import type { RoadmapHandle } from "./data";
import { MayRun } from "./mayrun";
import { HowSummary } from "./panels";

const PLAN = { priorities: [], goals: [], autonomy: "written", containment: "none", agents: ["claude_code"], checks: ["npm test"], setup: [], unsandboxed_agreed: true, folder: "C:/code/shop" } as Roadmap;
const BRIEF = { command: "npm run brief", further_arguments: true, when: "before you change a file" };
const SIZE = { command: "node tools/size.mjs", further_arguments: false };

/** The part with a service that keeps what it is given, or says no. */
function open(plan: Roadmap, { no = "", closed = false } = {}) {
  const save = vi.fn<(body: RoadmapBody, now?: boolean) => Promise<boolean>>(async () => !no);
  const handle = { load: { state: "ready", data: plan }, refusal: no, saving: false, save, reload: vi.fn() } as unknown as RoadmapHandle;
  render(<MayRun plan={plan} handle={handle} closed={closed} off={closed} />);
  return save;
}
const type = (name: RegExp, value: string) => fireEvent.change(screen.getByRole("textbox", { name }), { target: { value } });
const add = () => act(async () => void fireEvent.click(screen.getByRole("button", { name: "Add" })));

afterEach(() => {
  cleanup();
  setLocale("en");
});

describe("what an agent may run besides the checks", () => {
  it("says what such a list means, and that it is empty", () => {
    open(PLAN);
    expect(screen.getByRole("group", { name: "What an agent may run besides the checks" }).textContent).toContain("Claude Code works without a sandbox");
    expect(screen.getByText("Nothing yet: only the checks.")).toBeTruthy();
  });

  it("shows each with how far it goes and when it is run, and takes one away", async () => {
    const save = open({ ...PLAN, may_run: [BRIEF, SIZE] });
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["npm run briefwith arguments of its own · before you change a file×", "node tools/size.mjsexactly as written×"]);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Remove npm run brief" })));
    expect(save).toHaveBeenCalledWith({ may_run: [SIZE] }, true);
  });

  it("adds one exactly as written unless more is said, and clears what was typed", async () => {
    const save = open({ ...PLAN, may_run: [SIZE] });
    type(/^A command/, " npm run lint ");
    await add();
    expect(save).toHaveBeenLastCalledWith({ may_run: [SIZE, { command: "npm run lint", further_arguments: false }] });
    type(/^A command/, "npm run brief");
    type(/^When/, "before you change a file");
    fireEvent.click(screen.getByRole("checkbox"));
    await add();
    expect(save).toHaveBeenLastCalledWith({ may_run: [SIZE, BRIEF] });
    expect(screen.getByRole<HTMLInputElement>("textbox", { name: /^A command/ }).value).toBe("");
    expect(screen.getByRole<HTMLInputElement>("checkbox").checked).toBe(false);
  });

  it("keeps what was typed when it may not stand there, and says why beside it", async () => {
    const no = "npx runs whatever it is handed, so to allow it is to allow everything.";
    open(PLAN, { no });
    expect(screen.queryByText(no)).toBeNull(); // the last no was about something else
    type(/^A command/, "npx vitest");
    await add();
    expect(screen.getByText(no)).toBeTruthy();
    expect(screen.getByRole<HTMLInputElement>("textbox", { name: /^A command/ }).value).toBe("npx vitest");
  });

  it("is only read in a closed project, and not there when it is empty", () => {
    open({ ...PLAN, may_run: [SIZE] }, { closed: true });
    expect([screen.queryByRole("button"), screen.queryByRole("textbox")]).toEqual([null, null]);
    cleanup();
    open(PLAN, { closed: true });
    expect(screen.queryByRole("group")).toBeNull();
  });

  it("stands in the short rows once there is one, in Arabic too", () => {
    const { rerender } = render(<HowSummary plan={PLAN} />);
    expect(screen.queryByText("An agent may run too")).toBeNull();
    rerender(<HowSummary plan={{ ...PLAN, may_run: [BRIEF] }} />);
    expect(screen.getByText("An agent may run too").nextElementSibling!.textContent).toBe("npm run brief");
    cleanup();
    setLocale("ar");
    open({ ...PLAN, may_run: [BRIEF] });
    expect(screen.getByRole("listitem").textContent).toContain("مع وسائط من عنده");
  });
});
