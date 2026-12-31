"""The words of the tools beside the model: who searches the web (`athena.web`) and who draws
(`athena.pictures`). Each says what is missing and what changes it, never "nothing was found"."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    # why a public page was not read
    "pages.scheme": "only http and https addresses are read",
    "pages.signs_in": "an address that signs in is not read",
    "pages.not_public": "its host is not a public address",
    "pages.robots": "its robots.txt does not let this app read it",
    "pages.answered": "the site answered {status}",
    "pages.large": "it is larger than {most} bytes",
    "pages.unreached": "it could not be reached ({why})",
    "pages.redirects": "it redirected too many times",
    "pages.no_address": "there is no address",
    "pages.enough": "{most} pages were read already",
    "pages.no_page": "it is not a page ({kind})",
    "search.reading_off": "Reading public pages is off in Settings, so nothing is looked up.",
    "search.cannot": "{engine} cannot search the web. Choose in Settings who searches.",
    "search.not_installed": (
        "{engine} would search the web, but it is not installed here. Install it, or choose in Settings who "
        "searches."
    ),
    "search.local_only": "Local-only is on in Settings, so nothing is looked up on the web.",
    "search.failed": "The search did not work: {why}",
    "pictures.generate.not_installed": (
        "{engine} would draw, but it is not installed here. Install it, or choose in Settings who draws."
    ),
    "pictures.generate.local_only": (
        "Local-only is on in Settings, and {engine} draws away from this computer."
    ),
    "pictures.generate.no_key": (
        "Pictures would be drawn on your OpenAI key, but there is none here. Add one in Settings, or choose "
        "there who draws."
    ),
    "pictures.generate.failed": "The picture was not drawn: {why}",
    "pictures.generate.stopped": "You stopped it, so this picture was not drawn.",
    "pictures.nowhere": "Athena has no folder here to keep pictures in.",
    "pictures.generate.not_kept": (
        "The picture was larger than {most} MB, so it was not kept. The limit is in Settings."
    ),
    "pictures.generate.nothing": "No picture came back. It may work when you try again.",
    # on the person's OpenAI key (pictures/openai.py)
    "pictures.openai.never": (
        "Pictures on your OpenAI key may cost nothing this month, so none is drawn. The limit is in Settings."
    ),
    "pictures.openai.limit": (
        "This could cost up to {up_to_usd} (est.) and pass the {limit_usd} a month you allow for pictures on "
        "your OpenAI key; {spent_usd} of it is used (est.). Nothing was drawn. The limit is in Settings."
    ),
    "pictures.openai.key_refused": "OpenAI did not accept your key. Put in another one in Settings.",
    "pictures.openai.not_allowed": (
        "OpenAI does not let this key draw. Whoever owns the account may first have to confirm with OpenAI "
        "who they are."
    ),
    "pictures.openai.no_credit": (
        "The OpenAI account behind your key has no credit left, or has reached a limit set there."
    ),
    "pictures.openai.busy": "OpenAI is too busy to draw now. Try again in a minute.",
    "pictures.openai.turned_down": "OpenAI would not draw this. Say it in other words and try again.",
    "pictures.openai.not_taken": "OpenAI did not take what it was asked ({kind}).",
    "pictures.openai.unreachable": "OpenAI could not be reached. Look at your internet connection.",
    "pictures.openai.broke": (
        "The connection to OpenAI broke before the picture came. It may have been paid for all the same."
    ),
    "pictures.openai.nothing": "OpenAI answered without a picture.",
    # on the person's Leonardo key (pictures/leonardo.py)
    "pictures.leonardo.no_key": (
        "Pictures would be drawn on your Leonardo key, but there is none here. Add one with /key-add, or "
        "choose in Settings who draws."
    ),
    "pictures.leonardo.locked": "Your Leonardo key could not be read ({why}).",
    "pictures.leonardo.local_only": (
        "Local-only is on in Settings, and Leonardo draws away from this computer."
    ),
    "pictures.leonardo.never": (
        "Pictures on your Leonardo key may cost nothing this month, so none is drawn. The limit is in "
        "Settings."
    ),
    "pictures.leonardo.limit": (
        "Pictures on your Leonardo key have cost {spent_usd} this month, and you allow {limit_usd}. Nothing "
        "was drawn. The limit is in Settings."
    ),
    "pictures.leonardo.no_change": (
        "Athena can have Leonardo draw a new picture, but not change one. Choose ChatGPT or OpenAI in "
        "Settings for that."
    ),
    "pictures.leonardo.key_refused": "Leonardo did not accept your key. Put in another one with /key-add.",
    "pictures.leonardo.not_allowed": "Leonardo does not let this key draw.",
    "pictures.leonardo.no_credit": "There is not enough left on the Leonardo account behind your key.",
    "pictures.leonardo.busy": "Leonardo is too busy to draw now. Try again in a minute.",
    "pictures.leonardo.turned_down": "Leonardo would not draw this. Say it in other words and try again.",
    "pictures.leonardo.not_taken": "Leonardo did not take what it was asked ({kind}).",
    "pictures.leonardo.unreachable": "Leonardo could not be reached. Look at your internet connection.",
    "pictures.leonardo.broke": (
        "The connection to Leonardo broke before the picture came. It may have been paid for all the same; "
        "then it lies in your library there."
    ),
    "pictures.leonardo.slow": (
        "Leonardo took too long, so Athena stopped waiting. When it is done, the picture lies in your "
        "library there."
    ),
    "pictures.leonardo.failed": ("Leonardo could not draw this one. It says that such a try is paid back."),
    "pictures.leonardo.nothing": "Leonardo answered without a picture.",
    "pictures.leonardo.elsewhere": (
        "Leonardo named a place for the picture that Athena does not know, so she did not fetch it."
    ),
}
