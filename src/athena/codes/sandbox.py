"""What the sandbox for agents says (`athena.runs.box`)."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    "sandbox.only_windows": "The sandbox was tried on Windows alone, so no agent works contained here yet.",
    "sandbox.no_program": "The sandbox is a part of Codex, and Codex is not on this computer.",
    "sandbox.not_started": "Codex's sandbox did not start on this computer, so nothing works in it.",
    "sandbox.full": "Every place for contained work is in use. Sign or decline some of the work that waits.",
    "sandbox.too_long": "There is more to close on this computer than one command can say.",
    "sandbox.open_private": "The sandbox let a program read your files, so nothing works in it.",
    "sandbox.open_computer": "The sandbox let a program reach the others here, so nothing works in it.",
    "sandbox.open_internet": "The sandbox let a program reach the internet, so nothing works in it.",
    "sandbox.open_git": "The sandbox let a program change your repository, so nothing works in it.",
    "sandbox.open_temp": "The sandbox let a program write outside its working copy, so nothing works in it.",
    "sandbox.open_copy": "The sandbox did not let a program work in its own copy.",
    "sandbox.workers": "As many agents work here as you allow at once.",
    "sandbox.no_room": "This computer is busy: there is no room for another agent now.",
    "sandbox.no_questions": "A question is looked up in an empty folder, never in a project's.",
    "sandbox.no_commit": "The version it was to start from is not in the project's folder.",
    "sandbox.offline_setup": (
        "Setup did not pass without the network: {command}. A new package has to be in your version first."
    ),
    "sandbox.no_tests_written": "It wrote no test file.",
    "sandbox.passes_already": "Its tests pass before anything is built, so they test nothing: {command}",
    "sandbox.no_test_ran": "No test ran: {command}",
    "sandbox.file_name": "A test file's name cannot be used in a command: {path}",
}
