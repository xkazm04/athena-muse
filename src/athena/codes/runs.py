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
    "runs.not_agreed_since": (
        "{agent} built this without a sandbox, and you took back that it may. Its checks would run without "
        "one too. Agree to it again, or leave the piece out."
    ),
    "runs.goal_not_ready": "That goal is done, dropped, running or waiting for your signature.",
    "runs.nothing_queued": "No goal is queued.",
    "runs.goal_waiting": (
        "A finished piece for that goal waits for your signature. Put it in or leave it out first."
    ),
    "runs.busy": "An agent works in this project already. One run at a time in a project.",
    "runs.full": (
        "Athena works in {projects} now, and on {n} project at a time as you set it. Wait, or stop that run.",
        "Athena works in {projects} now, and on {n} projects at a time as you set it. Wait, or stop one.",
    ),
    "runs.apart": "Another agent has just begun. This one follows as soon as it is seen what that one takes.",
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
    "runs.day_used": (
        "The {n} run of these 24 hours went to other projects. More begin at {hour}.",
        "The {n} runs of these 24 hours went to other projects. More begin at {hour}.",
    ),
    # Why a run failed or was stopped.
    "runs.stopped": "You stopped it.",
    "runs.stopped_closing": "Athena stopped while it ran.",
    "runs.renewed": (
        "Athena renewed herself while it ran. The goal is queued again, to go on from where it was."
    ),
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
    # Finished work goes in by the person's standing word (ADR 0213): what it came to.
    "runs.put_in": "Athena put it in, on your word of {day}.",
    "runs.put_in_as": "Athena put it in as version {version}, on your word of {day}.",
    "runs.put_in_sent": "It is at {remote} too.",
    "runs.put_in_late": "It had been sent to {remote} before you left it out, so it is in.",
    # Why the word cannot be given, or holds everything back.
    "runs.word_no_sandbox": (
        "Agents work without a sandbox here, and your word does not cover what is made without one."
    ),
    "runs.word_no_tests": (
        "No check is agreed for this project, and only what passed its tests goes in by itself."
    ),
    "runs.word_no_reader": (
        "No second reader looks at finished work: that is off in Settings, and only what one has read goes "
        "in by itself."
    ),
    "runs.word_nowhere": "Finished work here is sent nowhere. Give your word without sending.",
    "runs.word_changed": "This changed since you read it. Read it again.",
    "runs.word_branch": (
        "Your word is for {branch}, and the folder shows {other} now. Nothing goes in meanwhile."
    ),
    "runs.word_remote": (
        "Your word is for {remote}, and this project is sent somewhere else now. Nothing goes in or is sent "
        "until you give it again."
    ),
    "runs.word_day": (
        "{n} finished piece went in today, the most for one day. The next goes in tomorrow.",
        "{n} finished pieces went in today, the most for one day. The next go in tomorrow.",
    ),
    # Why one piece waits although the word is given.
    "runs.waits_branch": "It was built for {other}, and your word is for {branch}.",
    "runs.waits_open": "It was built without a sandbox.",
    "runs.waits_untested": "No check of it says that a test ran.",
    "runs.waits_check": "This check did not simply pass: {command}",
    "runs.waits_unread": "No second reader has read it to the end.",
    "runs.waits_objections": "The second reader still holds something against it.",
    "runs.waits_whole": (
        "Read as one with the {n} piece it builds on, the second reader still holds something against them.",
        "Read as one with the {n} pieces it builds on, the second reader still holds something against them.",
    ),
    "runs.waits_whole_large": (
        "With the {n} piece it builds on it is too much to be read as one. Put the oldest in, or leave it "
        "out.",
        "With the {n} pieces it builds on it is too much to be read as one. Put the oldest in, or leave it "
        "out.",
    ),
    "runs.waits_rounds": (
        "She had this mended {n} time, and the second reader still holds something against it. It "
        "is yours now.",
        "She had this mended {n} times, and the second reader still holds something against it. It "
        "is yours now.",
    ),
    "runs.waits_tests_gone": "It takes tests away: {files}",
    "runs.waits_restored": "Something changed this folder's hidden settings while it was built.",
    "runs.waits_yours_gone": "Lines you had written are not in it any more.",
    "runs.waits_by_itself": "It changes what runs by itself, on a computer or where it is sent: {files}",
    "runs.waits_key": "It would be sent, and something in {file} looks like a key or a password.",
    "runs.words_beside": "the words that go with it",
    "runs.waits_home": "It would be sent, and {file} names your own folder on this computer.",
    "runs.waits_mail": "It would be sent, and {file} holds your e-mail address.",
    "runs.waits_large": "It would be sent, and it is too large to be looked through for keys first.",
    "runs.waits_apart": (
        "It would be sent, and {files} is a large file whose content is kept apart from the versions. Athena "
        "cannot send that along, so it would be missing there."
    ),
    "runs.waits_offline": "Local-only is on, so nothing is fetched or sent.",
    "runs.waits_away": "{remote} cannot be reached. Athena tries again.",
    "runs.waits_sign_in": (
        "{remote} did not let this computer in, and Athena signs in nowhere by herself. Sign in with your "
        "own program once; she tries again."
    ),
    "runs.waits_missing": "{remote} has no {branch} yet. Send it there once yourself.",
    "runs.waits_refused": "{remote} did not take it: {why}",
    "runs.waits_refused_unsaid": "{remote} did not take it, and did not say why.",
    "runs.waits_ahead": (
        "Your version holds something that is not at {remote} yet. It is yours to send; until then nothing "
        "goes in or is sent."
    ),
    "runs.waits_moving": "{remote} changed each time while this was tried with it. Athena tries again.",
    "runs.waits_unsure": (
        "It was sent to {remote} and no answer came, so it may be there. Athena looks again."
    ),
    "runs.waits_sent": "It is at {remote}, and does not stand in your folder yet. {why}",
    # Signed while pieces are sent as well.
    "runs.card_sends": "Signed, it is sent to {remote} as well.",
    "runs.sends_now": (
        "Pieces are sent to {remote} now, and this card did not say so when you read it. Read it again, then "
        "sign."
    ),
    "runs.sends_not": (
        "Pieces are not sent anywhere now, though this card said so when you read it. Read it again, "
        "then sign."
    ),
    "runs.sign_away": "{remote} cannot be reached, so nothing was sent or put in. Sign again later.",
    "runs.sign_sign_in": (
        "{remote} did not let this computer in, so nothing was sent or put in. Sign in with your own program "
        "once, then sign here again."
    ),
    "runs.sign_moving": (
        "{remote} changed each time while this was tried with it, so nothing was put in. Sign again."
    ),
    "runs.waits_unwritten": (
        "What is new at {remote} could not be written into your folder, which stands as it was."
    ),
    "runs.waits_taken_back": "You took your word back before it went in.",
    "runs.waits_stopped": "You stopped it while Athena tried it, so it waits for you.",
}
