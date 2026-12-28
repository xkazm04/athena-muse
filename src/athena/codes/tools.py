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
    "pictures.generate.failed": "The picture was not drawn: {why}",
    "pictures.nowhere": "Athena has no folder here to keep pictures in.",
    "pictures.generate.not_kept": (
        "The picture was larger than {most} MB, or no picture at all, so it was not kept. The limit is in "
        "Settings."
    ),
}
