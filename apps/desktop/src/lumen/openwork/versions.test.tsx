// The versions of a project, as a person uses them: the list, keeping and going back, looking, picking a
// piece up again; what the sheet offers for each refusal; and that no word of git stands in any of it.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { Card, SpaceSummary, Versions } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { useMain } from "../../main/store";
import { openwork } from "../locale/en.openwork";
import { runs } from "../locale/en.runs";
import { codes } from "../locale/en.codes";
import { setLocale } from "../locale/t";
import { registerRuns } from "../runs/register";
import { cardItem } from "../shell/Sheet";
import { resetShell } from "../shell/state";
import { hold } from "../../testing/hands";
import { tidy } from "../../testing/tidy";
import { openShell } from "../../testing/shell";
import { WhatChanged } from "./look";
import { VersionList } from "./versions";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../theme/Backdrop", () => ({ Backdrop: () => null }));
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const at = "2026-12-27T09:00:00Z";
const data = (over: Partial<Versions> = {}): Versions => ({
  versions: [
    { id: "c4", n: 4, at, kind: "back", by: "you", back_to: 2 },
    { id: "c3", n: 3, at, kind: "kept", by: "you", files: ["index.html"], more_files: 2 },
    { id: "c2", n: 2, at, kind: "piece", by: "athena", title: "It shows the six ideas" },
    { id: "c1", n: 1, at, kind: "first", by: "athena" },
  ],
  left_out: [],
  ...over,
});
const project: SpaceSummary = { id: "s1", name: "ideas", brief: "", apps: [], hue: 210, created: at, updated: at, counts: { episodes: 0, facts: 0 }, life: "open" };
const card: Card = {
  id: "card_1",
  space_id: "s1",
  action: "run_merge",
  label: 'A finished piece: "Say hello"',
  args: { run: "agrun_1", where: "main", goal: "Say hello", branch: "athena/say-hello-1", agent: "claude_code", sandboxed: true, files: 1, added: 1, removed: 0, checks: [], summary: "It says hello." },
  state: "waiting",
  created: at,
};
const words = () => document.body.textContent!.replace(/[\u2066-\u2069]/g, "");
const press = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));

beforeEach(() => {
  localStorage.clear();
  resetShell();
  setLocale("en");
  document.documentElement.setAttribute("data-motion", "calm");
  vi.mocked(api.versions).mockResolvedValue(data());
  vi.mocked(api.conversation).mockResolvedValue([]);
  vi.mocked(api.roadmap).mockResolvedValue({ priorities: [], goals: [], autonomy: "written", containment: "none", agents: [], checks: [], setup: [], unsandboxed_agreed: false, folder: "C:/code/ideas" });
  vi.mocked(api.agentRuns).mockResolvedValue({ runs: [] });
  vi.mocked(api.usage).mockResolvedValue({ plans: [], keys: [], holding: [] });
  vi.mocked(api.usageSettings).mockResolvedValue([]);
  vi.mocked(api.cards).mockImplementation(async (s) => (s === "waiting" ? [card] : []));
});
tidy();

describe("the list of versions", () => {
  const list = (over: Partial<Versions> = {}, closed = false) => render(<VersionList space="s1" data={data(over)} closed={closed} onDone={() => undefined} />);

  it("says number, what each brought and by whom, and goes back to any but the one shown", async () => {
    vi.mocked(api.changeVersions).mockResolvedValue({ ...data(), told: { said: "Back to version 2, as version 5.", said_code: { code: "openwork.versions.back", values: { to: 2, version: 5 } } } });
    list();
    const rows = [...document.querySelectorAll(".ow-versions > li")].map((r) => r.textContent!.replace(/[\u2066-\u2069]/g, ""));
    expect(rows[0]).toMatch(/^4Back to version 2.*you · shown now/);
    expect(rows[1]).toContain("You changed index.html and 2 files more");
    expect(rows[2]).toMatch(/It shows the six ideas.*Athena/);
    expect(rows[3]).toContain("The idea, as it was told");
    expect(screen.queryByRole("button", { name: "Go back to Version 4" })).toBeNull();
    await press("Go back to Version 2");
    expect(api.changeVersions).toHaveBeenCalledWith("s1", { act: "back", to: "c2" });
    expect(screen.getByRole("status").textContent).toContain("Back to version 2, as version 5");
    expect(words()).toContain("Never touched by it: keys, what programs leave behind, and data files.");
  });

  it("keeps a change by hand, and names what is never kept", async () => {
    vi.mocked(api.changeVersions).mockResolvedValue(data());
    list({ own: { files: ["index.html"], n: 1 }, never_kept: ["visits.db"] });
    expect(words()).toContain("You changed index.html since version 4.");
    expect(words()).toContain("never kept in a version: visits.db");
    await press("Keep my change");
    expect(api.changeVersions).toHaveBeenCalledWith("s1", { act: "keep" });
  });

  it("shows the main state again before anything else, and shows days where there is no number", async () => {
    vi.mocked(api.changeVersions).mockResolvedValue(data());
    list({ apart: "state", versions: [{ id: "a", at, kind: "other", by: "other", title: "Tidy up" }, { id: "b", at, kind: "other", by: "other", title: "Begin" }] });
    expect(document.querySelector(".ow-versions__n")!.textContent).toBe("");
    expect(words()).toContain("another program");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: /^Go back to/ }).disabled).toBe(true);
    await press("Show the main one again");
    expect(api.changeVersions).toHaveBeenCalledWith("s1", { act: "show" });
  });

  it("picks a piece up again that was left out; a closed project only shows", async () => {
    vi.mocked(api.runWay).mockResolvedValue({ said: "It waits.", said_code: { code: "runs.picked_up", values: { goal: "Say hello" } } });
    const left_out = [{ run: "agrun_1", title: "Say hello", at }];
    list({ left_out });
    await press("Pick up Say hello again");
    expect(api.runWay).toHaveBeenCalledWith("agrun_1", "pick_up");
    cleanup();
    list({ left_out, own: { files: ["a"], n: 1 } }, true);
    expect(screen.queryByRole("button", { name: /Go back|Pick up|Keep my/ })).toBeNull();
    expect(screen.getAllByRole("button", { name: /^Look at/ })).toHaveLength(4);
  });

  it("shows what changed line by line, and says what it does not show", async () => {
    vi.mocked(api.versionChanges).mockResolvedValue({
      files: [
        { path: "index.html", how: "changed", parts: [{ at: 3, was: ["Two"], now: ["Two, by hand"] }] },
        { path: "my.pem", how: "new", parts: [], unshown: "key" },
      ],
      more: 1,
    });
    render(<WhatChanged space="s1" version="own" />);
    await waitFor(() => expect(words()).toContain("Two, by hand"));
    expect(words()).toMatch(/Line 3BeforeTwoNowTwo, by hand/);
    expect(words()).toContain("so what it holds is not shown");
    expect(words()).toContain("1 more file changed.");
  });
});

describe("the sheet, when something stands in a piece's way", () => {
  const open = async () => {
    registerRuns();
    await openShell("#p/s1/use", { spaces: [project], active: "s1", waiting: [card] });
    await act(async () => void fireEvent.click(document.querySelector(".lm-sigcard")!));
    return document.querySelector<HTMLElement>("[data-lm-sheet]")!;
  };
  const refuse = (code: string, values = {}) => vi.mocked(api.decide).mockRejectedValueOnce(new DaemonError(400, "bad_request", "no", { code, values }));
  const sign = async (sheet: HTMLElement) => hold(within(sheet).getByRole("button", { name: "Hold to put it in" }));

  it("says which version it becomes, and offers to keep a change by hand before it is signed", async () => {
    vi.mocked(api.versions).mockResolvedValue(data({ own: { files: ["index.html"], n: 1 } }));
    vi.mocked(api.changeVersions).mockResolvedValue({ ...data(), told: { said: "Kept", said_code: { code: "openwork.versions.kept_as", values: { version: 5 } } } });
    const sheet = await open();
    await waitFor(() => expect(sheet.textContent).toContain("Version 5 (now: version 4)"));
    await waitFor(() => expect(words()).toContain("You changed index.html since version 4."));
    await act(async () => void fireEvent.click(within(sheet).getByRole("button", { name: "Keep my change" })));
    expect(words()).toContain("What you changed is kept, as version 5. Now hold to put the piece in.");
    vi.mocked(api.decide).mockResolvedValue({ ...card, state: "approved", outcome: "It is in." });
    await sign(sheet);
    expect(api.decide).toHaveBeenCalledWith("card_1", "approve", undefined);
    // signed, the piece is the newest version itself, and the card does not count on from it
    vi.mocked(api.versions).mockResolvedValue(data({ versions: [{ id: "c9", at, kind: "piece", by: "athena", n: 5 }] }));
    await act(async () => useMain.setState((s) => ({ spaceRevs: { ...s.spaceRevs, s1: 99 } })));
    expect(sheet.textContent).toContain("Version 5 (now: version 4)");
  });

  it.each([
    ["runs.merge_in_way", { files: ["notes.md"] }, ["Keep both", "Use the piece's"]],
    ["runs.merge_in_way_keep", { files: [".env"] }, ["Keep both"]],
    ["runs.merge_conflict", { files: ["index.html"] }, ["Build it again on your version", "Leave it out"]],
    ["runs.merge_branch", {}, ["Show the main one again"]],
    ["runs.waits_key", { file: "a.py" }, ["Leave it out", "Take my word back, send nothing"]],
    ["runs.waits_ahead", { remote: "github.com/x/y" }, ["Leave it out", "Take my word back, send nothing"]],
    ["runs.waits_apart", { files: ["art/sky.bin"] }, ["Leave it out", "Take my word back, send nothing"]],
  ])("%s comes with what can be pressed", async (code, values, offers) => {
    const sheet = await open();
    refuse(code, values);
    await sign(sheet);
    const said = sheet.querySelector<HTMLElement>(".ow-onsheet--offer")!;
    expect(within(said).getAllByRole("button").map((b) => b.textContent)).toEqual(offers);
    expect(said.querySelector("[role=alert]")).toBeTruthy();
  });

  it("builds it again and says so on the sheet, in the card's place", async () => {
    vi.mocked(api.runWay).mockResolvedValue({ said: "x", said_code: { code: "runs.again_now", values: {} } });
    const sheet = await open();
    refuse("runs.merge_conflict", { files: ["index.html"] });
    await sign(sheet);
    vi.mocked(api.cards).mockResolvedValue([]);
    await act(async () => void fireEvent.click(within(sheet).getByRole("button", { name: "Build it again on your version" })));
    expect(api.runWay).toHaveBeenCalledWith("agrun_1", "again");
    expect(sheet.textContent).toContain("She builds it again now, on your version.");
  });

  it("takes the word back when a piece may not be sent, and it can be held again", async () => {
    vi.mocked(api.stopPutsIn).mockResolvedValue({ branch: "main" });
    const sheet = await open();
    refuse("runs.waits_key", { file: "a.py" });
    await sign(sheet);
    await act(async () => void fireEvent.click(within(sheet).getByRole("button", { name: "Take my word back, send nothing" })));
    expect(api.stopPutsIn).toHaveBeenCalledWith("s1");
    expect(words()).toContain("Nothing is sent any more, and nothing goes in by itself. Now hold to put the piece in.");
    expect(within(sheet).getByRole("button", { name: "Hold to put it in" })).toHaveProperty("disabled", false);
  });

  it("keeps a refusal it has no offer for as it was said", async () => {
    const sheet = await open();
    refuse("runs.merge_gone");
    await sign(sheet);
    expect(sheet.querySelector("[role=alert]")!.textContent).toContain("The work of this piece is not in the folder any more.");
  });

  it("shows ids and structure nowhere but under Details", () => {
    const item = cardItem(card, [project], null);
    expect(JSON.stringify(item.fields.map(([k]) => k))).not.toMatch(/Branch|Into/);
    expect(item.details!.map(([k]) => k)).toContain("Branch");
  });
});

describe("the words of open work", () => {
  // git's own words, as somebody who never heard of it would meet them
  const GIT =
    /\b(git|commit(s|ted|ting)?|branch(es)?|merg(e|es|ed|ing)|repositor(y|ies)|repo|check(ed)? ?out|rebas\w*|stash\w*|push(es|ed|ing)?|pull(ed)? requests?|(merge )?conflicts?|HEAD|diffs?|remotes?|clon(e|es|ed|ing)|working cop(y|ies)|(un)?tracked|staged?|set (it |them )?aside|uncommitted)\b/i;
  const own = Object.entries({ ...openwork, ...runs, ...codes }).filter(
    ([key]) => /^(openwork|runs)\./.test(key) || /^codes\.(openwork|runs)\.|^codes\.action\.run_merge$/.test(key),
  );
  const said = (entry: unknown): string[] => (typeof entry === "string" ? [entry] : Object.values(entry as Record<string, string>));

  it("names none of git's words outside Details", () => {
    expect(own.length).toBeGreaterThan(400); // a reader that finds nothing proves nothing
    const found = own
      .filter(([key]) => !key.includes(".details"))
      .flatMap(([key, entry]) => said(entry).filter((w) => GIT.test(w.replace(/git-scm\.com|\{\w+\}/g, ""))).map((w) => `${key}: ${w}`));
    expect(found).toEqual([]);
  });

  it("would see one", () => {
    for (const w of ["Merge it", "No commit yet", "the branch", "a git repository", "Nothing is pushed"]) expect(w).toMatch(GIT);
  });
});
