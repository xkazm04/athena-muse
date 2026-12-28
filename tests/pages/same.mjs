// What the page's rules say of a file of cases, a line of JSON for each: `tests/test_own_rules.py` holds the
// daemon's (`src/athena/own/rules.py`) to it, letter by letter.
process.env.TZ = "America/New_York"; // the rules know no clock, so its changes may not show
import { readFileSync } from "node:fs";
await import("../../src/athena/pages/frame/rules.js");
const { days, figures, losses, passed, shown, stands, worded } = globalThis.athenaRules;
const on = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const out = JSON.parse(readFileSync(process.argv[2], "utf8")).map(({ stand, records, today }) => {
  const said = { figures: [...figures(stand, records, today).values()], lists: {}, passed: passed(stand, records, today), losses: losses(stand, records), stands: {} };
  said.worded = said.figures.map((f) => worded({ known: "{n}", zero: "none", under: "{n} too many", unknown: "nobody knows" }, f.value));
  for (const l of stand.lists ?? []) for (const day of [undefined, on(today, 1)]) {
    let held;
    try { held = shown(stand, records, today, l.key, day).map((x) => (typeof x === "string" ? x : `${x.kind}:${x.key}`)); } catch (e) { held = e.message; }
    said.lists[`${l.key} ${day ?? ""}`] = held;
  }
  for (const k of stand.kinds) for (const f of k.fields.filter((x) => x.type === "rhythm")) for (const r of records.filter((x) => x.kind === k.key)) said.stands[`${r.key}.${f.key}`] = [stands(f, r, today), days(f, r, today, on(today, 40), today)];
  return JSON.stringify(said);
});
process.stdout.write(`${out.join("\n")}\n`);
