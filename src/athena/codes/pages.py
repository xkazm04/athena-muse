"""How the writing of a page went, in words."""

from __future__ import annotations

from collections.abc import Mapping

CODES: Mapping[str, str | tuple[str, str]] = {
    "pages.run.engine": "The page is not finished: {reason}",
    "pages.run.failed": "The page is not finished: something went wrong on the way.",
    "pages.run.broken": "The page Athena wrote did not open as it should, so it is not shown.",
    "pages.run.wish": "The changed page did not open as it should, so the page stays as it was.",
    "pages.run.wish_kept": "The changed page did not open as it should, so it stays as it was. "
    "What you told is in it.",
    "pages.run.untried": "The page could not be tried on this computer just now, so it is not shown yet.",
}
