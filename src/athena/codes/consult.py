"""The words of a question put to other makers' models (`athena.consult`): why one is not asked, and what
came of the ones that were."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    # Why nobody is asked here at all.
    "consult.local_only": "Local-only is on in Settings, so no question leaves this computer.",
    "consult.local_project": "This runs on a model on this computer, so its questions stay here.",
    "consult.folder": "This question names what is in a folder on this computer, so it stays here.",
    "consult.tool": "This question is about what Athena can use on this computer, so it stays here.",
    "consult.gone": "That question is not open any more.",
    # Why one of them is not.
    "consult.off": "You have not switched this one on.",
    "consult.nobody_on": "Switch on who may be asked first.",
    "consult.none": "There is no such question to the others.",
    "consult.other_model": "{answered} answered, not {asked}, so this does not count.",
    "consult.not_installed": "{program} is not installed here: run `{command}` once.",
    "consult.not_installed_muse": (
        "Muse Code is not installed here: install it from Meta's page, or add your Meta key in Settings."
    ),
    "consult.old": "This {program} is an older one that cannot be asked this way: run `{command}` once.",
    "consult.not_offered": "{model} is not among the models this maker offers you here.",
    "consult.fable": (
        "The plan you are signed in with is not known to include Fable, which would then be billed on top."
    ),
    "consult.plan_low": "Your {plan} plan is nearly used up, and this takes a little more of it.",
    "consult.budget_low": "This month's budget for {maker} is nearly used up.",
    # What came of asking.
    "consult.late": (
        "It took longer than {n} second, so it was stopped. How long to wait is in Settings.",
        "It took longer than {n} seconds, so it was stopped. How long to wait is in Settings.",
    ),
    "consult.unread": "Its answer could not be read as one of the choices.",
    "consult.closed": "Athena was closed while it was thinking.",
    "consult.failed": "It could not answer: {why}",
    # What the window sent.
    "consult.own_question": "Ask your own question in at most {most} characters.",
    "consult.nothing_new": "It offered no answer of its own.",
}
