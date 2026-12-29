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
    "runs.goal_waiting": (
        "A finished piece for that goal waits for your signature. Put it in or leave it out first."
    ),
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
    "runs.no_repo": "The project's folder has no history with a version to start from.",
    "runs.detached": (
        "Another program shows a different state of the project's folder. Show the main one again first."
    ),
    "runs.no_copy": "The copy to build in could not be made: {why}",
    "runs.continue_gone": "The earlier work is not in the folder any more, so start the goal over.",
    "runs.continue_conflict": (
        "Your version and the earlier work changed the same place, so nothing was started. Start the "
        "goal over."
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
    "runs.declined": "You left it out.",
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
    "runs.left_branch": "The agent left the place it was to work in, so nothing was taken from its copy.",
    "runs.broke": "Something went wrong in Athena while this ran.",
    "runs.not_restored": (
        "Something changed this folder's hidden settings while the piece was built, and Athena could not "
        "put them back. Have somebody look at them before another program works on this folder."
    ),
    "runs.base_declined": (
        'It was built on "{goal}", which you left out or took back, and its changes do not stand without '
        "that work. Start the goal over."
    ),
    "runs.linked": (
        "A folder of the copy it worked in became a link to somewhere else ({path}), so nothing was put "
        "back or taken from it."
    ),
    "runs.moved_branch": (
        "Work of this run is in your project already, though you have not signed it. Look at the newest "
        "version before you go on."
    ),
    # The merge card, and why a signed merge does not go.
    "runs.merge_card": 'A finished piece: "{goal}"',
    "runs.merge_branch": "Another program shows a different state of this folder. Nothing is lost.",
    "runs.merge_dirty": "You changed {files} since the newest version.",
    "runs.merge_busy": "Another program is in the middle of changing this folder. Try again when it is done.",
    "runs.merge_conflict": (
        "This piece and your version both changed the same place, in {files}. Nothing was put in."
    ),
    "runs.merge_in_way": "You have a {files} of your own, and the piece brings one too.",
    "runs.merge_no_folder": "The project's folder is not where it was.",
    # the same, where their file could not be kept in a version first: a key, a program's data, a folder
    "runs.merge_in_way_keep": (
        "You have a {files} of your own, and the piece brings one too. "
        "Yours is never kept in a version, so it cannot give way."
    ),
    "runs.merge_gone": "The work of this piece is not in the folder any more.",
    "runs.merge_no_run": "That piece is not waiting for your signature.",
    "runs.merge_order": (
        'It builds on "{goal}", which waits for you too. Put that one in or leave it out first.'
    ),
    "runs.merge_order_checking": (
        'It builds on "{goal}", which is being tried with your version now. Sign this one when that is done.'
    ),
    "runs.merge_renewed": (
        "Work it was built on was left out or taken back, so it was taken off that work. A new card asks "
        "for it."
    ),
    "runs.base_stuck": (
        "Nothing was put in: it was built on work that your version does not hold, and it could not be "
        "taken off that work: {why}"
    ),
    "runs.merged": "It is in.",
    "runs.merged_as": "It is in, as version {version}.",
    # A branch that moved on since the run started: the merged result is checked before the merge.
    "runs.merge_moved": "Your version changed while the two were tried together. Sign again.",
    "runs.merged_check": (
        "Nothing was put in: with this piece {command} does not pass, and it passes on your version alone."
    ),
    "runs.merged_setup": "Nothing was put in: setup did not pass on the two together: {command}",
    "runs.merged_unknown": (
        "Nothing was put in: {command} did not pass on the two together, and it could not be tried on "
        "your version alone."
    ),
    "runs.merged_too_long": (
        "Nothing was put in: trying the two together ran past its {n} minute.",
        "Nothing was put in: trying the two together ran past its {n} minutes.",
    ),
    "runs.merged_stopped": "Nothing was put in: trying the two together was stopped. Sign again.",
    "runs.merged_broke": "Nothing was put in: the two could not be tried together.",
    "runs.merged_already": "It is in. {command} does not pass on your version without this piece either.",
    "runs.merged_before": "It is in already.",
    # How a piece goes on that something of the person's stood in the way of (ADR 0173).
    "runs.way_checking": "It is being tried with your version now. Stop that first, or wait for it.",
    "runs.way_chapter": "Several agents built this together, so none can build it again alone. Leave it out.",
    "runs.swarm_works": "A swarm works on this computer now. Wait for it, or stop it.",
    "runs.way_clear": "Nothing of yours is in its way any more. Sign again.",
    "runs.kept_both": "Both stay: yours is called {files} now.",
    "runs.took_piece": "Yours is kept in a version of its own, and the piece's {files} takes its place.",
    "runs.again": "Left out, to be built again on your version.",
    "runs.again_now": "She builds it again now, on your version. What you changed stays.",
    "runs.again_later": "It is next to be built, on your version. It did not start yet: {why}",
    "runs.picked_up": '"{goal}" waits for your signature again.',
    "runs.pick_up_moved": "Its goal has moved on since. Set the goal back to proposed first.",
}
