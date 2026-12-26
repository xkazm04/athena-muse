// English words for agent runs: the merge card on the sheet, and the runs row on the costs page. Keys
// start with "runs." so no two files can claim the same one.

import type { Entry } from "./entry";

export const runs = {
  "runs.surface": "Agent run",
  "runs.card.goal": "Goal",
  "runs.card.into": "Into",
  "runs.card.branch": "Branch",
  "runs.card.agent": "Agent",
  "runs.card.under": "Built on",
  "runs.card.changed": "Changed",
  "runs.card.files": { one: "{n} file · lines added {added}, removed {removed}", other: "{n} files · lines added {added}, removed {removed}" },
  "runs.card.paths": "Files",
  "runs.card.check": "Check",
  "runs.card.passed": "Passed: {command}",
  "runs.card.failed": "Failed: {command}",
  "runs.card.noTest": "No test ran: {command}",
  "runs.card.said": "The agent says",
  "runs.card.unsandboxed": "The agent ran without a sandbox, as you: it could do anything you can on this computer, approving this merge included.",
  "runs.card.unchecked": "This project has no checks, so nothing tested the change.",
  "runs.card.untested": "The checks ran no test, so nothing tested the change.",
  "runs.card.testsGone": "It deleted test files: {names}",
  "runs.card.unread": "Athena has not read the change. Look at the branch before you sign.",
  "runs.card.clean": "It merges only when your folder has no uncommitted changes. Nothing is pushed.",
  "runs.card.action": "Hold to merge",
  "runs.card.working": "Signed. Athena is checking and merging it. You can close this: the run in the project says how it goes, and can stop it.",
  "runs.card.moved": "If {branch} holds anything this run did not start from, signing first runs the setup and checks on the merged result. That can take minutes; the run in the project says so and can stop it.",
  "runs.card.takenOff": "It was built on work that was declined or taken back since, and now stands without it: {names}",
  "runs.card.above": "Built on this one and waiting too: {names}. If you decline it, they are taken off its work, and one that does not stand without it ends.",
  "runs.card.checked.before": "The checks ran before that, so signing runs the setup and checks first. That can take minutes; the run in the project says so and can stop it.",
  "runs.card.restored": "While it ran, something changed your repository's own settings or files, and Athena put them back: {names}",
} as const satisfies Record<string, Entry>;
