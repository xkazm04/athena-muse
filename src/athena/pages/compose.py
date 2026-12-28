"""A page put into its frame: the look, the rules, the bridge, its set and records, then her code, behind
headers that let nothing out. W1.4 builds it."""

from __future__ import annotations

from athena.contracts import OwnSet, PageRecord


def page(
    html: str, own: OwnSet, records: list[PageRecord], *, day: str, look: str, began: str
) -> tuple[bytes, dict[str, str]]:
    """The whole document and its headers, for the shell alone to load (W1.4). Until then her code stands in
    an empty document whose policy runs nothing."""
    shut = "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; sandbox"
    headers = {
        "Content-Security-Policy": shut,
        "Content-Type": "text/html; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
    }
    return f'<!doctype html><html data-look="{look}"><body>{html}</body></html>'.encode(), headers
