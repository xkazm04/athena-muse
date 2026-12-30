"""The words of the free trial (docs/features/trial.md): how it stands, and why something of it was refused.
`trial.refused.*` are our service's own refusals (`trial/wire.py`), each a stop in words a person understands;
the window opens the ways on by the code (`lumen/trial/`)."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    "trial.not_offered": "This version of Athena has no free trial.",
    "trial.no_pass": "No invitation was taken on this computer. Take yours in Settings, with the engines.",
    "trial.local_only": (
        "Local-only is on, and the trial thinks through our service. Turn local-only off first."
    ),
    "trial.locked": (
        "Your trial does not open on this computer. Take your invitation again with the same Google "
        "account: what is left goes on."
    ),
    "trial.no_seal": "This computer has no safe place to keep your trial, so nothing was taken.",
    "trial.no_page": "The page for invitations is not open yet. If you have a code, type it.",
    "trial.unreachable": ("Our service could not be reached. Check the internet connection and try again."),
    "trial.unreadable": "Our service answered in a way Athena could not read. Try again in a little while.",
    "trial.code_form": "A code has eight letters and digits, such as ABCD-2345.",
    "trial.late": "The page in your browser was not answered within ten minutes. Open it again.",
    "trial.denied": "You said no on the page, so nothing was taken.",
    "trial.unfinished": "Taking the invitation did not finish. Try again.",
    "trial.time_over": "The time of your free trial is over.",
    "trial.upstream": (
        "Anthropic turned our service away ({status}). That is on our side, not yours. Try again in a "
        "little while."
    ),
    "trial.refused.sign_in": "Sign in again on the page, then take your invitation once more.",
    "trial.refused.not_invited": "This Google account has no invitation yet.",
    "trial.refused.code_wrong": (
        "That code did not work. It may be mistyped, used already, or older than ten minutes."
    ),
    "trial.refused.too_many_tries": "Too many wrong codes came from here. Try again in an hour.",
    "trial.refused.pass_unknown": (
        "Your trial goes on at another computer, or was given back. Take your invitation again to have it "
        "here."
    ),
    "trial.refused.signature_wrong": (
        "Our service did not accept this computer's signature. Check that its clock is right, then try again."
    ),
    "trial.refused.used_up": "Your free trial is used up.",
    "trial.refused.too_little_left": "What is left of your free trial is too little for this.",
    "trial.refused.stopped": "Your free trial was ended. If that is a mistake, write to us.",
    "trial.refused.paused": (
        "The free trial is paused for a while. Nothing is lost: try again in a little while."
    ),
    "trial.refused.not_allowed": "The free trial does not take this kind of call.",
    "trial.refused.busy": "Too much runs on your free trial at once. Try again in a moment.",
    "trial.refused.no_plan": "There is no monthly plan to take yet.",
    "trial.refused.plan_exists": "You have a monthly plan already.",
    "trial.refused.not_found": "Our service does not know this call. A newer Athena may be needed.",
    # told once each (usage/acting.py)
    "trial.told.low": "{usd} is left of your free trial.",
    "trial.told.used_up": (
        "Your free trial is used up. Everything you made stays. How to go on stands in Settings, with the "
        "engines."
    ),
    "trial.told.month_used_up": "What you had for this month is used up. Everything you made stays.",
    "trial.holds": "The free trial is used up, so routines that can wait are held.",
    # what goes out with it (engine/candidate.py)
    "engines.sent.to.trial": "Our service, then Anthropic",
    "engines.sent.credential.trial": "Your invitation's pass, with this computer's signature",
    "engines.sent.cost.gift": "Nothing: at most est. {sum} of the gift",
    "engines.sent.cost.gift_counted": "Nothing: est. {sum} of the gift",
    "engines.sent.kept.trial": (
        "Our service keeps what each call cost and when, never a word of it. Anthropic keeps calls for a "
        "time, by its own terms."
    ),
}
