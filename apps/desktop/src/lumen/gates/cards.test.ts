// Every action the daemon can file a card for says, in the person's language, what a signature does and
// what is signed. An action the daemon adds with neither a describer nor a stated reason fails here, so a
// new card never looks complete on the sheet by showing its raw arguments.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { Card } from "../../lib/contract";
import "../stages";
import { describeChange } from "../shell/changes";
import { DOES } from "../shell/describe";
import { useRegistry } from "../shell/registry";

const athena = resolve("../../src/athena"); // vitest runs from apps/desktop

const python = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return python(p);
    return name.endsWith(".py") ? [p] : [];
  });

/** The actions rulebook.py lists as waiting for a signature (`SIGNED`). */
function signed(): string[] {
  const source = readFileSync(join(athena, "rulebook.py"), "utf8");
  const body = /\nSIGNED: [^\n]*= \{\n([\s\S]*?)\n\}/.exec(source)?.[1] ?? "";
  return [...body.matchAll(/^ {4}"(\w+)":/gm)].map((m) => m[1]!);
}

/** The actions a `gate.file` names outright, and the ones filed by name through a variable (their own class
 *  is `auto`, so the rulebook does not list them). */
function filed(): string[] {
  const named = python(athena).flatMap((p) => [...readFileSync(p, "utf8").matchAll(/gate\.file\(\s*[^,()]+,\s*"(\w+)"/g)].map((m) => m[1]!));
  return [...named, "remember", "usage_set", "schedule_fetch", "goal_done", "record_put"];
}

/** Actions with no registered describer, and why. Each is still checked below. */
const ELSEWHERE: Record<string, string> = {
  record_put: "changes.tsx says what the record would change",
  propose_brief: "changes.tsx shows the brief beside the one there is",
};

const card = (action: string, args: Record<string, unknown>): Card => ({ id: "c", space_id: "s", action: action as Card["action"], label: "", args, state: "waiting", created: "" });

const undescribed = (actions: string[]) => actions.filter((a) => !(a in ELSEWHERE) && !useRegistry.getState().cards[a]);

describe("every card the daemon files has words on the sheet", () => {
  const actions = [...new Set([...signed(), ...filed()])].sort();

  it("reads the daemon's actions", () => {
    expect(actions).toEqual(expect.arrayContaining(["page_upload", "link_grant", "agent_grant", "twin_note", "setup_act", "record_put", "site_trust"]));
    expect(signed().length).toBeGreaterThan(20);
  });

  it("has a describer, or a stated reason, for each", () => {
    expect(undescribed(actions)).toEqual([]);
    expect(undescribed([...actions, "a_new_action"])).toEqual(["a_new_action"]);
  });

  it("says for each what a signature does", () => {
    expect(actions.filter((a) => !(a in DOES))).toEqual([]);
  });

  it("describes the ones it says are described elsewhere", () => {
    expect(describeChange(card("record_put", { kind: "note", body: { text: "x" } }), [])).not.toBeNull();
    expect(describeChange(card("propose_brief", { brief: "x" }), [])).not.toBeNull();
  });
});
