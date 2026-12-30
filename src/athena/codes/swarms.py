"""What a swarm says (`athena.swarm`)."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    # why none can start, or be drafted
    "swarms.busy": "Another swarm works on this computer. One at a time.",
    "swarms.run_works": "An agent works on this computer now. Wait for it, or stop it.",
    "swarms.simulated": (
        "Athena is simulated now, so nobody could read what agents make. Choose an engine in Settings first."
    ),
    "swarms.no_research": "With a folder, a swarm works on a goal of the roadmap, never a question.",
    "swarms.question_words": "Write your question in at most {high} characters.",
    "swarms.there": "This project has a swarm already. Finish it, stop it or drop its plan first.",
    "swarms.closed": "This project is closed.",
    "swarms.draft_failed": "She could not draft the plan: {why}",
    "swarms.draft_broke": "Something went wrong while she drafted the plan.",
    "swarms.not_open": "This plan is signed, over, or changed since you saw it. Look again.",
    "swarms.changed": "The plan changed since you read it. Look at it again before you sign.",
    "swarms.not_signed": "Nothing was made yet that could be handed over. Drop the plan instead.",
    "swarms.no_test_with": "Say how one test file is run. Write {slot} where the names of the files go.",
    "swarms.device_silent": "It does not answer now.",
    # what is wrong with a plan
    "swarms.plan.chapters": "A plan has {low} to {high} chapters.",
    "swarms.plan.pieces": "A plan has at least one piece and at most {high}.",
    "swarms.plan.chapter_title": "Each chapter needs a title.",
    "swarms.plan.chapter_empty": 'Nothing is built in the chapter "{chapter}".',
    "swarms.plan.chapter_unasked": 'Nothing is asked in the chapter "{chapter}".',
    "swarms.plan.question_long": (
        '"{piece}" is too long. A question has at most {high} characters, and when it is answered {done}.'
    ),
    "swarms.plan.question_only": '"{piece}" has to be a question that names no files and waits for nothing.',
    "swarms.plan.words": "Each piece needs a title, and words for when it is done.",
    "swarms.plan.area_none": '"{piece}" has to name what it may change: 1 to {high} files or folders.',
    "swarms.plan.area": '"{piece}" names a place that is not inside the project: {path}',
    "swarms.plan.attempts": 'For "{piece}", 1 to {high} agents can try at once.',
    "swarms.plan.chapter": '"{piece}" is in no chapter of the plan.',
    "swarms.plan.after": '"{piece}" waits for a piece that is not in the plan.',
    "swarms.plan.after_later": '"{piece}" waits for "{other}", which is in a later chapter.',
    "swarms.plan.no_tests": 'Nobody writes tests for "{piece}" before it is built.',
    "swarms.plan.whose_tests": 'The tests "{piece}" have to be for exactly one piece that is built.',
    "swarms.plan.round": "Some pieces wait for each other, so none of them could start.",
    "swarms.alone.one_part": "The plan has only one part to build.",
    "swarms.alone.in_a_row": "Of the {parts} parts, {row} have to wait for each other, so hardly any are "
    "worked on at the same time.",
    "swarms.plan.kind": "A piece either writes tests or builds.",
    "swarms.plan.files": "The way to run a test file needs {slot} where the names of the files go.",
    "swarms.limit.workers": "Between {low} and {high} agents can work at once.",
    "swarms.limit.tokens_max": "The tokens go from {low} to {high}.",
    "swarms.limit.minutes_max": "The minutes go from {low} to {high}.",
    "swarms.limit.tries_max": "The tries go from {low} to {high} for this plan.",
    # why it waits
    "swarms.plan_full": (
        "{pct}% of the plan the agents work on is used. No new one starts past {line}% (Settings)."
    ),
    "swarms.no_room": "No computer has room for an agent now.",
    "swarms.no_reader": "Nobody can read what the agents made: {why}",
    "swarms.bench_broke": "The checks could not be run on this computer. They are tried again.",
    "swarms.git": "The project's folder did not take the work: {why}",
    # what came of one agent's try
    "swarms.try.no_start": "The agent could not be started.",
    "swarms.try.restart": "Athena closed while it worked.",
    "swarms.try.silent": "Nothing was heard of it any more.",
    "swarms.try.late": "It came after the piece was settled.",
    "swarms.try.nothing": "It changed nothing.",
    "swarms.try.nothing_for": 'It changed nothing, and says: "{words}"',
    "swarms.try.no_commit": "Its work does not fit what it started from.",
    "swarms.try.link": "It made a link to somewhere else: {path}",
    "swarms.try.outside": "It changed files that are not its own: {files}",
    "swarms.try.setup": "The copy with its work could not be set up: {command}",
    "swarms.try.tests_fail": "Its tests do not pass: {command}",
    "swarms.try.still_fails": "This still fails: {tests}",
    "swarms.try.no_test": "No test ran: {command}",
    "swarms.try.passes_already": "Its tests pass before anything is built, so they test nothing: {command}",
    "swarms.try.not_loaded": "Its tests stop before the first one runs: {command}",
    "swarms.try.not_found": "No agreed command runs its tests where they are: {command}",
    "swarms.try.wrote_none": "It wrote no test file.",
    "swarms.try.name": "A test file's name cannot be used in a command: {path}",
    "swarms.try.other_tests": "None of the ways to run tests in the plan runs the files it wrote.",
    "swarms.try.too_large": "The change is too large to be read in one go. It has to be smaller.",
    "swarms.try.sent_back": "The reviewer sent it back.",
    "swarms.try.unsure": "The reviewer could not tell whether it is right.",
    "swarms.try.conflict": "It does not go together with what came in meanwhile.",
    "swarms.try.together": "With what came in meanwhile it does not hold. {why}",
    # what an agent claims to have found, and why it is not kept
    "swarms.claim.none": "It found nothing it could show.",
    "swarms.claim.long": 'Not kept, because it is longer than {high} characters: "{claim}"',
    "swarms.claim.quote": (
        'Not kept, because the words it quotes are not {low} to {high} characters long: "{claim}"'
    ),
    "swarms.claim.not_public": 'Not kept, because {url} is not a public address: "{claim}"',
    "swarms.claim.no_page": 'Not kept, because {url} could not be read ({why}): "{claim}"',
    "swarms.claim.not_there": 'Not kept, because the words it quotes are not on {url}: "{claim}"',
    "swarms.claim.not_kept": 'Not kept: "{claim}" {why}',
    "swarms.claim.not_carried": 'Not kept, because the quoted words do not say it: "{claim}"',
    "swarms.claim.more": ("One more is not kept.", "{n} more are not kept."),
    # what she decided, and why
    "swarms.why.widen": "It needed {files} too, which no other piece holds.",
    "swarms.why.mend": "The chapter's checks did not pass: {command}",
    "swarms.why.mend_work": 'A reader found something to mend in "{piece}", which is in already.',
    "swarms.why.tidy": "Each agent saw only its own part. One looks after the whole.",
    "swarms.why.unsaid": "She gave no reason.",
    "swarms.mend.title": "Make the checks pass: {chapter}",
    "swarms.mend.done": "These commands pass: {commands}",
    "swarms.mend_work.title": "Mend: {piece}",
    "swarms.mend_work.done": "This work is in already. Each remark of its reader that is truly a fault is "
    "mended, with a test that fails without the mend, and nothing else is changed. "
    "What the work was asked for: {done}",
    "swarms.tidy.title": "Tidy up",
    "swarms.tidy.what": "What several agents built side by side is of one piece.",
    "swarms.tidy.done": "Everything is built, by several agents who each saw only their own part. Look "
    "after the whole, and add nothing new. What two parts do alike stands once, where that makes it "
    "shorter. Nothing is left that nobody uses. What a person sees looks and speaks alike in every part. "
    "Lists and maps of files that the project keeps are up to date. It takes away more lines than it adds. "
    "What the parts do stays exactly as it is, with every name that a document gives. No rule, "
    "limit or test is loosened, and no explanation is taken out to come under a limit.",
    "swarms.tidy.broke": "These commands fail on the whole, and pass when you are done: {commands}",
    # a piece that did not come
    "swarms.piece.left_out": "You left it out.",
    "swarms.piece.with_it": "It needed a piece that was dropped.",
    "swarms.piece.narrower": "Narrower questions took its place.",
    "swarms.piece.not_reached": "It was not finished before the end.",
    # what she asks
    "swarms.ask": '"{piece}" does not work out. {why}',
    "swarms.answer.again": "Try it again",
    "swarms.answer.drop": "Leave it out, with what needs it",
    "swarms.answer.over": "Stop here and hand over what is in",
    "swarms.no_question": "That question is settled already.",
    # how it ended
    "swarms.stopped": "You stopped it.",
    "swarms.over.answer": "You ended it here.",
    "swarms.over.tokens_max": "The {n} million tokens you allowed are used.",
    "swarms.over.minutes_max": "The {n} minutes you allowed are used.",
    "swarms.over.tries_max": "The {n} tries you allowed are used.",
    "swarms.over.none": "No piece was finished, so there is nothing to hand over.",
    "swarms.over.no_answer": "Nothing was found that stands on a public page, so there is nothing to keep.",
    "swarms.over.unanswered": "Without an answer: {names}.",
    "swarms.over.broken": "What was built does not pass the project's checks, so nothing is handed over.",
    "swarms.over.part": "Not handed over, because the checks do not pass with it: {names}.",
}
