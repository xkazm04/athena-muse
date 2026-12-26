// How the trusted frame shows an agent run's merge (`run_merge`, LIFECYCLE.md "A run"): the goal, the
// branch and where it goes, which agent, what changed, what the checks said and the agent's own words.
// What the person should weigh stands above the hold button: whether it ran without a sandbox, that no
// test ran or tests are gone, that Athena has not read the change, that what it was built on is gone since,
// and what was built on it.

import { above, namedRuns } from "../../lib/cards";
import type { Card, RunCheck } from "../../lib/contract";
import { comma } from "../locale/format";
import { isolated, t } from "../locale/t";
import { engineName } from "../settings/engine";
import type { CardView } from "../shell/types";

const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" ? v : 0);
const isCheck = (v: unknown): v is RunCheck => typeof v === "object" && v !== null && typeof (v as RunCheck).command === "string";

export function describeRunCard(card: Card, waiting: readonly Card[] = []): CardView | null {
  const a = card.args;
  const run = Array.isArray(a.checks) ? a.checks.filter(isCheck) : [];
  const agent = a.agent === "codex" ? "codex" : "claude_code";
  const fields: [string, string][] = [
    [t("runs.card.goal"), str(a.goal)],
    [t("runs.card.into"), str(a.where)],
    [t("runs.card.branch"), str(a.branch)],
    [t("runs.card.agent"), engineName(agent)],
  ];
  // the oldest first, as they are signed
  const under = namedRuns(card, "builds_on").reverse();
  if (under.length) fields.push([t("runs.card.under"), under.map((r) => r.goal).join("\n")]);
  fields.push([t("runs.card.changed"), t("runs.card.files", { n: num(a.files), added: num(a.added), removed: num(a.removed) })]);
  // the files whole, one to a line: the merge writes them into the person's own folder
  const paths = Array.isArray(a.paths) ? a.paths.filter((p): p is string => typeof p === "string") : [];
  if (paths.length) fields.push([t("runs.card.paths"), paths.join("\n")]);
  const untested = run.filter((c) => c.tests === false);
  for (const c of run) {
    const came = untested.includes(c) ? "runs.card.noTest" : c.ok ? "runs.card.passed" : "runs.card.failed";
    fields.push([t("runs.card.check"), t(came, { command: c.command })]);
  }
  if (str(a.summary)) fields.push([t("runs.card.said"), str(a.summary)]);
  const checks: NonNullable<CardView["checks"]> = [];
  if (a.sandboxed !== true) checks.push({ text: t("runs.card.unsandboxed"), warn: true });
  if (!run.length) checks.push({ text: t("runs.card.unchecked"), warn: true });
  else if (untested.length === run.length) checks.push({ text: t("runs.card.untested"), warn: true });
  for (const [names, say] of [
    [a.tests_gone, "runs.card.testsGone"],
    [a.restored, "runs.card.restored"],
  ] as const) {
    const found = Array.isArray(names) ? names.filter((n): n is string => typeof n === "string") : [];
    if (found.length) checks.push({ text: t(say, { names: found.map(isolated).join(comma()) }), warn: true });
  }
  const off = namedRuns(card, "taken_off");
  if (off.length) checks.push({ text: t("runs.card.takenOff", { names: off.map((r) => isolated(r.goal)).join(comma()) }), warn: true });
  const upon = above(card, waiting).map((c) => isolated(str(c.args.goal)));
  if (upon.length) checks.push({ text: t("runs.card.above", { names: upon.join(comma()) }) });
  checks.push({ text: t("runs.card.unread") }, { text: t("runs.card.clean") });
  if (run.length) checks.push({ text: off.length ? t("runs.card.checked.before") : t("runs.card.moved", { branch: isolated(str(a.where)) }) });
  // the checks' own entries and anything else the card carries stay in the exact details
  const shown = ["goal", "where", "branch", "agent", "files", "added", "removed", "paths", "summary", "sandboxed", "restored", "tests_gone"];
  return { fields, shown, checks, action: t("runs.card.action"), working: t("runs.card.working") };
}
