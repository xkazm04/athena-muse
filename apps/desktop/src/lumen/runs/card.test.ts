// The merge card's words on the sheet: what a piece brings, what the checks said, and what the person
// weighs before signing (a run without a sandbox, a project without checks).

import { afterEach, describe, expect, it } from "vitest";
import type { Card } from "../../lib/contract";
import { setLocale } from "../locale/t";
import { useRegistry } from "../shell/registry";
import { doesOf } from "../shell/describe";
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

afterEach(() => setLocale("en"));

describe("the merge card", () => {
  it("says what is new, what was tried and who built it, and folds how it was made", () => {
    const view = describeRunCard(card({ paths: [".env", "README.md"], committed: "5f3405a" }))!;
    expect(view.fields.map(([k]) => k)).toEqual(["It becomes", "What is new", "Tried", "Built by"]);
    expect(view.fields.slice(1).map(([, v]) => v)).toEqual(["I added a line.", "Passed: python check.py", "Claude Code"]);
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
    expect(view.checks).toContainEqual({ text: expect.stringMatching(/^The tests pass, but the reviewer still has something against it\. .*a read-only folder fails\./), warn: true });
    expect(view.shown).toContain("objections");
  });

  it("says before the hold where a signature sends it, and nothing of the kind when it is sent nowhere", () => {
    const view = describeRunCard(card({ sends: "github.com/x/y.git" }))!;
    expect(view.fields[1]![0]).toBe("Sent to");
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
    expect(view.fields.map(([, v]) => v)).toContain("Passed only the second time: npm test");
  });

  it("says that another reader went through it, and nothing of the kind when nobody did", () => {
    const said = (args: Record<string, unknown>) => describeRunCard(card(args))!.checks!.map((c) => c.text).join(" ");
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
    expect(view.fields).toContainEqual(["Tried", "No test ran: npm test"]);
    expect(view.checks!.filter((c) => c.warn).map((c) => c.text)).toEqual([
      "The checks ran no test, so nothing tested the change.",
      "It deleted test files: app.test.js, b.test.js",
    ]);
    expect(view.shown).toContain("tests_gone");
    // one of the checks did test it
    const both = describeRunCard(card({ sandboxed: true, checks: [none, { command: "python check.py", ok: true, tests: true }] }))!;
    expect(both.checks!.filter((c) => c.warn)).toEqual([]);
    expect(both.fields.find(([name]) => name === "Tried")![1]).toBe("No test ran: npm test\nPassed: python check.py");
  });

  it("says what it was built on, the first to sign first", () => {
    const builds_on = [{ run: "agrun_b", goal: "Second" }, { run: "agrun_a", goal: "First" }];
    const view = describeRunCard(card({ builds_on }))!;
    expect(view.fields[4]).toEqual(["Built on", "First\nSecond"]);
    expect(view.shown).not.toContain("builds_on"); // its ids stay in the exact details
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
    expect(view.fields.map(([k]) => k)).toEqual(["It becomes", "What is new", "Built by"]);
    expect(view.checks?.filter((c) => c.warn).map((c) => c.text)).toEqual(["This project has no checks, so nothing tested the change."]);
  });

  it("is worded in Arabic too, and registered for its action", () => {
    setLocale("ar");
    const undo = registerRuns();
    const view = useRegistry.getState().cards.run_merge!(card({}))!;
    expect(view.fields[0]![0]).toBe("يصير");
    expect(view.action).toBe("اضغط مطولًا لإدخاله");
    undo();
  });
});
