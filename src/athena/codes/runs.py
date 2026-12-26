"""What an agent run says (LIFECYCLE.md, 6; `athena.runs`): why one does not start, why it failed or was
stopped, and its merge card."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    # Why a run does not start.
    "runs.no_folder": "Athena has no data folder to work in.",
    "runs.local_only": "Local-only is on, and a coding agent sends your code to its provider.",
    "runs.not_adopted": "This project was not made from a folder, so there is no code to work on.",
    "runs.not_agreed": "An agent would run without a sandbox, and you have not agreed to that.",
    "runs.goal_not_ready": "That goal is done, dropped, running or waiting for your signature.",
    "runs.nothing_queued": "No goal is queued.",
    "runs.goal_waiting": ("A run of that goal waits for your signature. Sign or decline its merge first."),
    "runs.busy": "An agent is already working. One run at a time.",
    "runs.closing": "Athena is closing.",
    "runs.no_agent": "No coding agent is chosen for this project.",
    "runs.missing": "{agent} is not on this computer.",
    "runs.none_here": "None of the chosen coding agents is on this computer.",
    "runs.no_claude_sandbox": (
        "Claude Code on Windows has no command sandbox. Use Codex, or agree to run without one."
    ),
    "runs.no_claude_sandbox_here": (
        "Athena does not run Claude Code sandboxed. Use Codex, or agree to run without a sandbox."
    ),
    "runs.bad_model": "The model's name for {agent} cannot be passed to it.",
    "runs.no_repo": "The project's folder is not a git repository with a commit.",
    "runs.detached": "The project's folder has no branch checked out. Check one out first.",
    "runs.no_copy": "Git could not make the working copy: {why}",
    "runs.continue_gone": "The earlier run's commit is not in the folder any more, so start the goal over.",
    "runs.continue_conflict": (
        "{branch} conflicts with the earlier work, so no agent was started. Start the goal over."
    ),
    "runs.limit": "{agent} has used {pct}% of its plan, past your line of {line}%.",
    "runs.limit_first": (
        "{agent} has used {pct}% of its plan, past your line of {line}%. "
        "Only goals of your first priority run now."
    ),
    # Why a night started nothing.
    "runs.night_used": (
        "The night's {n} run went to other projects.",
        "The night's {n} runs went to other projects.",
    ),
    "runs.night_broke": "Something went wrong in Athena when she tried to start a run.",
    # Why a run failed or was stopped.
    "runs.stopped": "You stopped it.",
    "runs.stopped_closing": "Athena stopped while it ran.",
    "runs.stopped_closed": "The project was closed while it ran.",
    "runs.slept": (
        "The computer went to sleep while the agent worked, and the agent could not go on after it. "
        "The goal is queued again, to go on from where it was."
    ),
    "runs.declined": "The merge was declined.",
    "runs.too_long": ("It ran past its {n} minute.", "It ran past its {n} minutes."),
    "runs.no_start": "{agent} could not be started.",
    "runs.agent_failed": "{agent} stopped with an error: {why}",
    "runs.setup_failed": "Setup did not pass, so no agent was started: {command}",
    "runs.check_failed": "A check did not pass: {command}",
    "runs.check_failed_before": (
        "A check did not pass, and it did not pass before the agent started either: {command}"
    ),
    # It deleted tests, and what checks the project then says that it ran none (ADR 0105).
    "runs.tests_gone": "It deleted tests, and no test ran in the end, so nothing tested what it built.",
    "runs.nothing_changed": "It changed nothing.",
    "runs.left_branch": "The agent left its branch, so nothing was taken from its working copy.",
    "runs.broke": "Something went wrong in Athena while this ran.",
    "runs.not_restored": (
        "Athena could not put your repository's settings back. "
        "Look at .git/config and .git/hooks before you commit."
    ),
    "runs.base_declined": (
        'It was built on "{goal}", which was declined or taken back, and its changes do not stand without '
        "that work. Start the goal over."
    ),
    "runs.linked": (
        "A folder of the run's working copy became a link to somewhere else ({path}), "
        "so nothing was restored or taken from it."
    ),
    "runs.moved_branch": (
        "{branch} already holds commits of this run, though you have not signed them. "
        "Look at {branch} before you go on."
    ),
    # The merge card, and why a signed merge does not go.
    "runs.merge_card": 'Merge "{goal}" into {branch}',
    "runs.merge_branch": "Check out {branch} first: the run started from it.",
    "runs.merge_dirty": (
        "Your folder has changes that are not committed. Commit them or set them aside, then sign again."
    ),
    "runs.merge_busy": "A merge or rebase is under way in your folder. Finish it, then sign again.",
    "runs.merge_conflict": (
        "It conflicts with what your branch holds by now, so nothing was merged. Merge {branch} by hand "
        "and sign to close the goal, or decline it and start the goal over."
    ),
    "runs.merge_in_way": (
        "Your folder has {path}, which git does not track and this merge would write over. "
        "Move or rename it, then sign again."
    ),
    "runs.merge_no_folder": "The project's folder is not where it was.",
    "runs.merge_gone": "The run's commit is not in the folder any more.",
    "runs.merge_no_run": "That run is not waiting to be merged.",
    "runs.merge_order": 'It builds on "{goal}", which waits for you too. Sign or decline that one first.',
    "runs.merge_order_checking": (
        'It builds on "{goal}", whose merge is being checked now. Sign this one when that is done.'
    ),
    "runs.merge_renewed": (
        "Work it was built on was declined or taken back, so it was taken off that work. A new card asks "
        "for its merge."
    ),
    "runs.base_stuck": (
        "Nothing was merged: it was built on work that your branch does not hold, and git could not take "
        "it off that work: {why}"
    ),
    "runs.merged": "Merged into {branch}.",
    # A branch that moved on since the run started: the merged result is checked before the merge.
    "runs.merge_moved": "{branch} moved while the checks ran. Sign again.",
    "runs.merged_check": (
        "Nothing was merged: with this run in it, {command} does not pass, and it passes on {branch} alone."
    ),
    "runs.merged_setup": "Nothing was merged: setup did not pass on the merged result: {command}",
    "runs.merged_unknown": (
        "Nothing was merged: {command} did not pass on the merged result, "
        "and it could not be checked on the branch alone."
    ),
    "runs.merged_too_long": (
        "Nothing was merged: checking the merged result ran past its {n} minute.",
        "Nothing was merged: checking the merged result ran past its {n} minutes.",
    ),
    "runs.merged_stopped": "Nothing was merged: the check of the merged result was stopped. Sign again.",
    "runs.merged_broke": "Nothing was merged: the merged result could not be checked.",
    "runs.merged_already": (
        "Merged into {branch}. {command} does not pass on {branch} without this run either."
    ),
    "runs.merged_before": "It was merged already.",
}
