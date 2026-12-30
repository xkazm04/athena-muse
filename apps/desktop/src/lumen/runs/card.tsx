// How the trusted frame shows a finished piece (`run_merge`, LIFECYCLE.md "A run"; ADR 0173): the version
// it becomes, what is new in the agent's own words, what was tried and who built it. Branch, commit, files
// and commands stand folded under Details.
// What the person should weigh stands above the hold button: whether it ran without a sandbox, that no
// test ran or tests are gone, that Athena has not read the change, that what it was built on is gone since,
// and what was built on it.

import { above, namedRuns } from "../../lib/cards";
import type { Card, RunCheck } from "../../lib/contract";
import { comma } from "../locale/format";
import { isolated, t } from "../locale/t";
import { engineName } from "../settings/engine";
import type { CardView } from "../shell/types";
import { Becomes, LookAtPiece, Offers } from "./offers";

const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" ? v : 0);
const isCheck = (v: unknown): v is RunCheck => typeof v === "object" && v !== null && typeof (v as RunCheck).command === "string";

/** Files that make what a person sees, and those among them that only test it. */
const SEEN = /\.(tsx|jsx|vue|svelte|astro|html?|css|scss|sass|less)$/i;
const TESTS = /(^|\/)(__tests__|tests?)\/|\.(test|spec|stories)\./i;

export function describeRunCard(card: Card, waiting: readonly Card[] = []): CardView | null {
  const a = card.args;
  const sends = str(a.sends); // where a signature sends it too, while the person's word for that stands
  const run = Array.isArray(a.checks) ? a.checks.filter(isCheck) : [];
  const agent = a.agent === "codex" ? "codex" : "claude_code";
  const words = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  const untested = run.filter((c) => c.tests === false);
  const tried = run.map((c) => t(untested.includes(c) ? "runs.card.noTest" : c.whole ? "runs.card.whole" : c.second ? "runs.card.second" : c.ok ? "runs.card.passed" : "runs.card.failed", { command: c.command }));
  const fields: CardView["fields"] = [
    [t("runs.card.becomes"), <Becomes key="becomes" space={card.space_id} />],
    ...(sends ? [[t("runs.card.sends"), t("runs.card.sends.to", { remote: isolated(sends) })] as [string, string]] : []),
    [t("runs.card.new"), str(a.summary) || t("runs.card.new.none")],
  ];
  if (tried.length) fields.push([t("runs.card.tried"), tried.join("\n")]);
  fields.push([t("runs.card.agent"), engineName(agent)]);
  // the oldest first, as they are signed
  const under = namedRuns(card, "builds_on").reverse();
  if (under.length) fields.push([t("runs.card.under"), under.map((r) => r.goal).join("\n")]);
  const details: CardView["fields"] = [[t("runs.card.changed"), t("runs.card.files", { n: num(a.files), added: num(a.added), removed: num(a.removed) })]];
  // the files whole, one to a line: they are written into the person's own folder
  const paths = words(a.paths);
  if (paths.length) details.push([t("runs.card.paths"), paths.join("\n")]);
  details.push([t("runs.card.details.branch"), str(a.branch)], [t("runs.card.details.into"), str(a.where)]);
  if (str(a.committed)) details.push([t("runs.card.details.commit"), str(a.committed)]);
  const checks: NonNullable<CardView["checks"]> = [];
  if (a.sandboxed !== true) checks.push({ text: t("runs.card.unsandboxed"), warn: true });
  if (!run.length) checks.push({ text: t("runs.card.unchecked"), warn: true });
  else if (untested.length === run.length) checks.push({ text: t("runs.card.untested"), warn: true });
  for (const [names, say] of [
    [a.tests_gone, "runs.card.testsGone"],
    [a.restored, "runs.card.restored"],
    [a.yours_gone, "runs.card.yoursGone"],
  ] as const) {
    const found = words(names).map(isolated).join(comma());
    if (found) checks.push({ text: say === "runs.card.yoursGone" ? t(say, { lines: found }) : t(say, { names: found }), warn: true });
  }
  for (const still of words(a.objections)) checks.push({ text: t("runs.card.objection", { words: isolated(still) }), warn: true });
  if (a.sandboxed === true && paths.some((path) => SEEN.test(path) && !TESTS.test(path))) checks.push({ text: t("runs.card.unseen"), warn: true });
  const yours = words(a.yours);
  if (yours.length) checks.push({ text: t("runs.card.yours", { files: yours.map(isolated).join(comma()) }) });
  const off = namedRuns(card, "taken_off");
  if (off.length) checks.push({ text: t("runs.card.takenOff", { names: off.map((r) => isolated(r.goal)).join(comma()) }), warn: true });
  const upon = above(card, waiting).map((c) => isolated(str(c.args.goal)));
  if (upon.length) checks.push({ text: t("runs.card.above", { names: upon.join(comma()) }) });
  checks.push({ text: a.reading === "clean" ? t("runs.card.read") : a.reading === "mended" ? t("runs.card.mended") : t("runs.card.unread") }, { text: t("runs.card.clean") });
  if (run.length) checks.push({ text: off.length ? t("runs.card.checked.before") : t("runs.card.moved") });
  // the checks' own entries and anything else the card carries stay in the exact details
  const shown = ["goal", "where", "branch", "agent", "files", "added", "removed", "paths", "summary", "sandboxed", "restored", "tests_gone", "yours", "yours_gone", "committed", "objections", "reading", "by_word", "sends"];
  const id = str(a.run);
  return {
    fields,
    details,
    shown,
    checks,
    look: id ? <LookAtPiece space={card.space_id} run={id} /> : undefined,
    offers: id ? (ctx) => <Offers {...ctx} space={card.space_id} run={id} /> : undefined,
    action: t(sends ? "runs.card.action.sends" : "runs.card.action"),
    decline: t("runs.card.decline"),
    working: t("runs.card.working"),
  };
}
