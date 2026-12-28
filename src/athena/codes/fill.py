"""How filling a page went, in words."""

from __future__ import annotations

from collections.abc import Mapping

CODES: Mapping[str, str | tuple[str, str]] = {
    "fill.part.none": "Nothing was said about this yet.",
    "fill.stopped.closed": "Athena was closed before this was done. What is in stays.",
    "fill.stopped.engine": "It stopped here: {reason} What is in stays.",
    "fill.stopped.failed": "Something went wrong on the way. What is in stays.",
    "fill.cut": (
        "{n} file is long, and only its first part was read into the page.",
        "{n} files are long, and only their first part was read into the page.",
    ),
}
