// The merge card's words on the sheet: what a piece brings, what the checks said, and what the person
// weighs before signing (a run without a sandbox, a project without checks).

import { cleanup, render } from "@testing-library/react";
import { Fragment, type ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { Card } from "../../lib/contract";
import { setLocale } from "../locale/t";
import { useRegistry } from "../shell/registry";
import { doesOf, leftover } from "../shell/describe";
import type { CardView } from "../shell/types";
import { describeRunCard } from "./card";
import { registerRuns } from "./register";

const card = (args: Record<string, unknown>): Card => ({
  id: "card_1",
  space_id: "s1",
  action: "run_merge",
  label: 'Merge "Describe the project" into main',
  args: {
    run: "agrun_1",
    where: "main",
    goal: "Describe the project",
    branch: "athena/describe-the-project-1a2b3c",
    agent: "claude_code",
    sandboxed: false,
    files: 1,
    added: 2,
    removed: 0,
    checks: [{ command: "python check.py", ok: true }],
    summary: "I added a line.",
    ...args,
  },
  state: "waiting",
  created: "2030-01-03T23:30:00Z",
});

afterEach(() => {
  cleanup();
  setLocale("en");
});

/** What a field says, a row of a list to a line. */
function words(v: ReactNode): string {
  if (typeof v === "string") return v;
  const { container, unmount } = render(<Fragment>{v}</Fragment>);
  const rows = container.querySelector(".lm-sg-plain") ? [...container.querySelectorAll("li, button")] : [...container.querySelectorAll(".lm-wr__by, .lm-wr__in")];
  const said = rows.length ? rows.map((r) => r.textContent).join("\n") : (container.textContent ?? "");
  unmount();
  return said;
}
const field = (view: CardView, name: string) => words(view.fields.find(([k]) => k === name)?.[1]);
const BY = "Claude Code wrote this. Nobody has checked that it is so.\n";

describe("the merge card", () => {
  it("says what is new, what was tried and who built it, and folds how it was made", () => {
    const view = describeRunCard(card({ paths: [".env", "README.md"], committed: "5f3405a" }))!;
    expect(view.fields.map(([k]) => k)).toEqual(["Tried", "What is new", "It becomes", "Built by"]);
    expect([field(view, "Tried"), field(view, "What is new"), field(view, "Built by")]).toEqual(["Passed: python check.py", `${BY}I added a line.`, "Claude Code"]);
    expect(view.details).toEqual([
      ["Changed", "1 file · lines added 2, removed 0"],
      ["Files", ".env\nREADME.md"],
      ["Branch", "athena/describe-the-project-1a2b3c"],
      ["Into", "main"],
      ["Commit", "5f3405a"],
    ]);
    expect([view.action, view.decline]).toEqual(["Hold to put it in", "Leave it out"]);
    expect(view.checks?.at(-1)?.text).toContain("If your version holds anything this was not built on");
    expect(view.checks?.filter((c) => c.warn).map((c) => c.text)).toEqual([
      "The agent ran without a sandbox, as you: it could do anything you can on this computer, approving this piece included.",
    ]);
  });

  it("says what the reviewer still holds against a swarm's chapter, before the signature", () => {
    const view = describeRunCard(card({ objections: ["Write the ZIP: a read-only folder fails."] }))!;
    const held = view.checks!.find((c) => c.text === "The tests pass, but the reviewer still has something against it.")!;
    expect([held.warn, words(held.more)]).toEqual([true, "Another reader wrote this.\nWrite the ZIP: a read-only folder fails."]);
  });

  it("lays out what an agent and a reader wrote, and keeps both as they are signed among the exact details", () => {
    const summary = "**Done.**\n\n| a | b |\n|---|---|\n| 1 | 2 | and a cell nobody would see |";
    const objections = ["1. `a.py` loses *all*", "## Again"];
    const view = describeRunCard(card({ summary, objections }))!;
    const { container } = render(<Fragment>{view.fields.find(([k]) => k === "What is new")![1]}</Fragment>);
    expect([...container.querySelectorAll("td")].map((td) => td.textContent)).toEqual(["1", "2", "and a cell nobody would see"]);
    expect(container.querySelector("strong")!.textContent).toBe("Done.");
    expect(leftover(card({ summary, objections }).args, view.shown!)).toMatchObject({ summary, objections });
  });

  it("has what did not simply pass before what passed, and counts many", () => {
    const passed = Array.from({ length: 7 }, (_, n) => ({ command: `check ${n}`, ok: true, tests: true }));
    const view = describeRunCard(card({ checks: [{ command: "lint", ok: true, tests: false }, ...passed, { command: "slow", ok: true, second: true }] }))!;
    expect(field(view, "Tried").split("\n")).toEqual(["Passed only the second time: slow", "Passed: check 0", "Passed: check 1", "Show 6 more"]);
  });

  it("says before the hold where a signature sends it, and nothing of the kind when it is sent nowhere", () => {
    const view = describeRunCard(card({ sends: "github.com/x/y.git" }))!;
    expect(view.fields[1]![0]).toBe("Sent to"); // before the agent's report
    expect(String(view.fields[1]![1]).replace(/[\u2066-\u2069]/g, "")).toMatch(/^github\.com\/x\/y\.git, as well as into your folder\. Whoever can see it there can read it/);
    expect(view.action).toBe("Hold to put it in and send it");
    expect(doesOf(card({ sends: "github.com/x/y.git" }))!.replace(/[\u2066-\u2069]/g, "")).toBe("Sends a finished piece to github.com/x/y.git and puts it into your project, as a new version.");
    expect(view.shown).toContain("sends");
    setLocale("ar");
    expect(describeRunCard(card({ sends: "github.com/x/y.git" }))!.action).toBe("اضغط مطولًا لإدخاله وإرساله");
    setLocale("en");
    for (const none of [{}, { sends: null }]) {
      const plain = describeRunCard(card(none))!;
      expect([plain.fields.map(([k]) => k).includes("Sent to"), plain.action]).toEqual([false, "Hold to put it in"]);
    }
  });

  it("says which check passed only when it was run again", () => {
    const view = describeRunCard(card({ checks: [{ command: "npm test", ok: true, second: true }] }))!;
    expect(field(view, "Tried")).toBe("Passed only the second time: npm test");
  });

  it("says that another reader went through it, and nothing of the kind when nobody did", () => {
    const said = (args: Record<string, unknown>) => describeRunCard(card(args))!.checks!.map((c) => `${c.text} ${words(c.more)}`).join(" ");
    expect(said({ reading: "clean" })).toContain("found nothing that has to be mended");
    expect(said({ reading: "mended" })).toContain("What it found was mended");
    expect(said({ reading: "open", objections: ["It never ends."] })).toContain("It never ends.");
    expect(said({})).not.toContain("Another reader");
  });

  it("says that nobody has looked at a page a contained agent made", () => {
    const unseen = (args: Record<string, unknown>) => describeRunCard(card(args))!.checks!.some((c) => c.warn && c.text.includes("nobody has looked at it"));
    expect(unseen({ sandboxed: true, paths: ["src/a.ts", "src/Page.tsx"] })).toBe(true);
    expect(unseen({ sandboxed: true, paths: ["src/a.ts", "src/__tests__/Page.tsx", "src/Page.test.tsx"] })).toBe(false);
    expect(unseen({ sandboxed: false, paths: ["src/Page.tsx"] })).toBe(false);
  });

  it("says what stays of the person's in a piece built again, and warns of what does not", () => {
    const view = describeRunCard(card({ yours: ["index.html"], yours_gone: ["<p>Mine</p>"] }))!;
    expect(view.checks!.map((c) => c.text)).toContain("It was built again on your version. What you had changed stays: index.html");
    expect(view.checks).toContainEqual({ text: "Something you had written is not in it any more: <p>Mine</p>", warn: true });
  });

  it("names what was put back in the repository while it ran", () => {
    const view = describeRunCard(card({ restored: ["core.hookspath", "hooks/pre-commit"] }))!;
    const warned = view.checks!.filter((c) => c.warn).map((c) => c.text);
    expect(warned[1]).toContain("Athena put them back");
    expect(warned[1]).toContain("core.hookspath, hooks/pre-commit");
  });

  it("warns that no test ran, and that tests are gone", () => {
    const none = { command: "npm test", ok: true, tests: false };
    const view = describeRunCard(card({ sandboxed: true, checks: [none], tests_gone: ["app.test.js", "b.test.js"] }))!;
    expect(field(view, "Tried")).toBe("No test ran: npm test");
    expect(view.checks!.filter((c) => c.warn).map((c) => c.text)).toEqual([
      "The checks ran no test, so nothing tested the change.",
      "It deleted test files: app.test.js, b.test.js",
    ]);
    expect(view.shown).toContain("tests_gone");
    // one of the checks did test it
    const both = describeRunCard(card({ sandboxed: true, checks: [none, { command: "python check.py", ok: true, tests: true }] }))!;
    expect(both.checks!.filter((c) => c.warn)).toEqual([]);
    expect(field(both, "Tried")).toBe("Passed: python check.py\nNo test ran: npm test");
  });

  it("says what it was built on, the first to sign first", () => {
    const builds_on = [{ run: "agrun_b", goal: "Second" }, { run: "agrun_a", goal: "First" }];
    const view = describeRunCard(card({ builds_on }))!;
    expect(field(view, "Built on")).toBe("First\nSecond");
    expect(view.shown).not.toContain("builds_on"); // its ids stay in the exact details
  });

  it("counts seventeen pieces and shows the first of them, in every list of them", () => {
    const many = Array.from({ length: 17 }, (_, n) => ({ run: `agrun_${n}`, goal: `Piece ${n}` }));
    const view = describeRunCard(card({ builds_on: many, taken_off: many }), many.map(({ run }) => card({ run, builds_on: [{ run: "agrun_1", goal: "x" }] })))!;
    expect(field(view, "Built on")).toBe("Piece 16\nPiece 15\nPiece 14\nShow 14 more");
    const [off, upon] = ["It was built on 17 pieces of work that were left out", "17 pieces are built on this one and wait too"].map((w) => view.checks!.find((c) => c.text.startsWith(w))!);
    expect([off!.warn, words(off!.more), words(upon!.more).split("\n").length]).toEqual([true, "Piece 0\nPiece 1\nPiece 2\nShow 14 more", 4]);
  });

  it("warns that work under it was declined, and that its checks ran before that", () => {
    const taken_off = [{ run: "agrun_a", goal: "First" }];
    const said = describeRunCard(card({ taken_off }))!.checks!;
    expect(said.filter((c) => c.warn).at(-1)!.text).toBe("It was built on work that was left out or taken back since, and now stands without it: First");
    expect(said.at(-1)!.text).toContain("The checks ran before that");
    // without checks there is nothing that ran before
    expect(describeRunCard(card({ taken_off, checks: [] }))!.checks!.at(-1)!.text).toContain("Nothing of yours is written over");
  });

  it("says what a decline does to the work that was built on it", () => {
    const upon = (run: string, goal: string) => card({ run, goal, builds_on: [{ run: "agrun_1", goal: "Describe the project" }] });
    const said = describeRunCard(card({}), [card({}), upon("agrun_2", "Second"), upon("agrun_3", "Third")])!.checks!.map((c) => c.text);
    expect(said).toContain("Built on this one and waiting too: Second, Third. If you leave this one out, they are taken off its work, and one that does not stand without it ends.");
    expect(describeRunCard(card({}), [card({})])!.checks!.map((c) => c.text).join()).not.toContain("Built on this one");
  });

  it("warns when nothing tested the change, and not of a sandbox it ran in", () => {
    const view = describeRunCard(card({ sandboxed: true, checks: [], summary: "", files: 3 }))!;
    expect(view.fields.map(([k]) => k)).toEqual(["What is new", "It becomes", "Built by"]);
    expect(view.checks?.filter((c) => c.warn).map((c) => c.text)).toEqual(["This project has no checks, so nothing tested the change."]);
  });

  it("is worded in Arabic too, and registered for its action", () => {
    setLocale("ar");
    const undo = registerRuns();
    const view = useRegistry.getState().cards.run_merge!(card({}))!;
    expect(view.fields.map(([k]) => k)).toEqual(["جُرّب", "الجديد", "يصير", "بناه"]);
    expect(view.action).toBe("اضغط مطولًا لإدخاله");
    undo();
  });
});
