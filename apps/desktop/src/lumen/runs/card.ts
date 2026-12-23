// How the trusted frame shows an agent run's merge (`run_merge`, LIFECYCLE.md "A run"): the goal, the
// branch and where it goes, which agent, what changed, what the checks said and the agent's own words.
// What the person should weigh stands above the hold button: whether it ran without a sandbox, and that
// Athena has not read the change.

import type { Card, RunCheck } from "../../lib/contract";
import { comma } from "../locale/format";
import { isolated, t } from "../locale/t";
import { engineName } from "../settings/engine";
import type { CardView } from "../shell/types";

const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" ? v : 0);
const isCheck = (v: unknown): v is RunCheck => typeof v === "object" && v !== null && typeof (v as RunCheck).command === "string";

export function describeRunCard(card: Card): CardView | null {
  const a = card.args;
  const run = Array.isArray(a.checks) ? a.checks.filter(isCheck) : [];
  const agent = a.agent === "codex" ? "codex" : "claude_code";
  const fields: [string, string][] = [
    [t("runs.card.goal"), str(a.goal)],
    [t("runs.card.into"), str(a.where)],
    [t("runs.card.branch"), str(a.branch)],
    [t("runs.card.agent"), engineName(agent)],
    [t("runs.card.changed"), t("runs.card.files", { n: num(a.files), added: num(a.added), removed: num(a.removed) })],
  ];
  // the files whole, one to a line: the merge writes them into the person's own folder
  const paths = Array.isArray(a.paths) ? a.paths.filter((p): p is string => typeof p === "string") : [];
  if (paths.length) fields.push([t("runs.card.paths"), paths.join("\n")]);
  for (const c of run) fields.push([t("runs.card.check"), t(c.ok ? "runs.card.passed" : "runs.card.failed", { command: c.command })]);
  if (str(a.summary)) fields.push([t("runs.card.said"), str(a.summary)]);
  const checks: NonNullable<CardView["checks"]> = [];
  if (a.sandboxed !== true) checks.push({ text: t("runs.card.unsandboxed"), warn: true });
  if (!run.length) checks.push({ text: t("runs.card.unchecked"), warn: true });
  const restored = Array.isArray(a.restored) ? a.restored.filter((n): n is string => typeof n === "string") : [];
  if (restored.length) checks.push({ text: t("runs.card.restored", { names: restored.map(isolated).join(comma()) }), warn: true });
  checks.push({ text: t("runs.card.unread") }, { text: t("runs.card.clean") });
  if (run.length) checks.push({ text: t("runs.card.moved", { branch: isolated(str(a.where)) }) });
  // the checks' own entries and anything else the card carries stay in the exact details
  const shown = ["goal", "where", "branch", "agent", "files", "added", "removed", "paths", "summary", "sandboxed", "restored"];
  return { fields, shown, checks, action: t("runs.card.action"), working: t("runs.card.working") };
}
