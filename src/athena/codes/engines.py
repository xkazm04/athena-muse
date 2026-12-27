"""The words of an engine's readiness and a connected account's sign-in, as Settings and the setup show
them. Each sentence is said word for word where it is written (`engine/`, `connectors/part.py`)."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    # An engine's readiness (engine/__init__.py) and whether a plan engine is signed in (engine/sign_in.py).
    "engines.no_key.meta": "There is no Meta key: add one in Settings or set META_API_KEY",
    "engines.no_key.anthropic": "There is no Anthropic key: add one in Settings or set ANTHROPIC_API_KEY",
    "engines.no_key.openai": "There is no OpenAI key: add one in Settings or set OPENAI_API_KEY",
    "engines.not_installed.muse_code": (
        "Muse Code is not installed: put `muse` on PATH, or set another ATHENA_ENGINE"
    ),
    "engines.not_installed.claude_code": (
        "Claude Code is not installed: put `claude` on PATH, or set another ATHENA_ENGINE"
    ),
    "engines.not_installed.codex": (
        "Codex is not installed: put `codex` on PATH, or set another ATHENA_ENGINE"
    ),
    "engines.signed_out.claude": (
        "Claude Code is not signed in: run `claude auth login` and sign in with your Claude plan"
    ),
    "engines.signed_out.codex": "Codex is not signed in: run `codex login` and sign in with ChatGPT",
    "engines.codex_key": (
        "Codex is signed in with an API key, which is billed per use, not your ChatGPT plan: run "
        "`codex logout`, then `codex login` and sign in with ChatGPT"
    ),
    "engines.not_here": (
        "That model runs on its maker's servers, not on this computer: choose one that is here"
    ),
    "engines.muse_unread": "Muse Code says whether it is signed in only when it runs; try it to find out",
    # How an answer ended, and why a call was turned away (engine/ending.py, ADR NEXT-p).
    "engines.who.local": "The local model",
    "engines.stopped": "You stopped it here.",
    # A question the app closed on, closed at the next start (ADR NEXT-v, conversation.py).
    "engines.closed": "Athena closed before she answered.",
    "engines.time_limit": (
        "The answer ran past its time limit of {seconds} seconds and was stopped. The setting is "
        '"End an answer that takes longer than this".'
    ),
    "engines.answer.cut_off": "{who}'s answer was cut off before it finished",
    "engines.answer.errored": "{who} stopped the answer with an error ({kind})",
    "engines.answer.filtered": (
        "{who}'s content filter stopped the answer, so the turn stopped; "
        "Athena does not hand it to another model"
    ),
    "engines.answer.refused": (
        "{who}'s model declined to go on with this, so the turn stopped; "
        "Athena does not hand a refused turn to another model"
    ),
    "engines.answer.refused.claude": (
        "Claude declined to go on with this, so the turn stopped; "
        "Athena does not hand a refused turn to another model"
    ),
    "engines.answer.unreadable": "{who} sent a reply Athena could not read",
    "engines.too_long": (
        "This conversation is too long for {model}. Start a new project, or choose a model with more "
        "room in Settings or on the project's page."
    ),
    "engines.no_model": (
        "{who} has no model {model} for this key; change the model in Settings or on the project's page"
    ),
    "engines.no_model.local": (
        "The local model {model} is not there; pull it first (ollama pull {model}), or change the model "
        "in Settings or on the project's page"
    ),
    "engines.their_words": '{who} answered with an error ({status}). Its own words: "{words}"',
    # What a test call or a first message sends, before it leaves and after (engine/candidate.py, ADR 0095).
    "engines.sent.to.nowhere": "Nowhere: the simulated engine answers on this computer",
    "engines.sent.to.local": "The local model server on this computer ({host})",
    "engines.sent.to.program": "{company}, through {program} on this computer",
    "engines.sent.to.key": "{company} ({host})",
    "engines.sent.credential.typed": ("The {company} key typed here, for this call only: it is not stored"),
    "engines.sent.credential.env": "The {company} key in this computer's environment",
    "engines.sent.credential.kept": "Your {company} key from the key store",
    "engines.sent.credential.program": ("{program}'s own sign-in on this computer; Athena never reads it"),
    "engines.sent.credential.none": "None",
    "engines.sent.with.nothing": (
        "Nothing leaves: the simulated engine answers here, and labels its reply so."
    ),
    "engines.sent.with.claude_code": (
        'Claude Code sends it to {model} with the instruction "{told}", '
        "Athena's note that the account and the computer are not the person's, and its own request "
        "framing, which names the "
        "signed-in account's email address, this folder and the system; every tool is off."
    ),
    "engines.sent.with.program": (
        "{program} sends it to {model} with its own request framing; every tool is off."
    ),
    "engines.sent.with.program.told": (
        '{program} sends it to {model} with the instruction "{told}" and its own request framing; '
        "every tool is off."
    ),
    "engines.sent.with.message": (
        "As one message to {model}, with a reply bound of {tokens} tokens: no instruction from Athena, "
        "no tool, nothing else."
    ),
    "engines.sent.with.message.told": (
        "As one message to {model}, with a reply bound of {tokens} tokens and the instruction "
        '"{told}" No tool, nothing else.'
    ),
    "engines.sent.cost.plan": "est. $0, inside your plan",
    "engines.sent.cost.none": "Nothing: it runs on this computer",
    "engines.sent.cost.counted": "est. {sum}",
    "engines.sent.cost.most": "At most est. {sum}",
    "engines.sent.cost.unpriced": ("Unpriced: Athena has no list price for {model}, so it is not estimated"),
    "engines.sent.cost.uncounted": "Unpriced: no cost was counted for this call",
    "engines.sent.never": "Your files, contacts, memories, other conversations and keys",
    # A connected account's sign-in (connectors/part.py): where it stands, and why it failed.
    "connectors.waiting": "Finish signing in with {who} in your browser.",
    "connectors.exchanging": "{who} said yes. Checking the account.",
    "connectors.done": "Connected.",
    "connectors.done.as": "Connected as {identity}.",
    "connectors.no_seal": "This computer has no safe place to keep a sign-in, so nothing was connected.",
    "connectors.key.refused": "{who} did not accept that key. Check that you copied all of it.",
    "connectors.unreachable": "{who} could not be reached. Check the internet connection and try again.",
    "connectors.refused.microsoft": (
        "Microsoft did not accept the sign-in. Check the client id, and that the app's redirect is "
        "http://localhost/callback for a public client, then try again."
    ),
    "connectors.refused.google": (
        "Google did not accept the sign-in. Check the client id and secret, then try again."
    ),
    "connectors.unread.microsoft": (
        "Microsoft signed you in, but Outlook would not let Athena read your mail."
    ),
    "connectors.unread.google": (
        "Google signed you in, but Gmail would not let Athena in. Check that Gmail is on in your project."
    ),
    "connectors.no_answer": "{who} did not answer in time. Try again.",
    "connectors.denied": "You said no on {who}'s page, so nothing was connected.",
    "connectors.late": "{who}'s page was not answered in time. Try again.",
    "connectors.newer": "A newer sign-in took this one's place.",
    "connectors.stopped": "The sign-in was stopped.",
    "connectors.unfinished": "Signing in with {who} did not finish. Try again.",
}
