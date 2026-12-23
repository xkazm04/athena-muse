"""When two addresses are one item of a schedule's page.

Some parts of an address change from visit to visit and name no item: a session, a campaign, a click.
The list is short and named: an unknown parameter keeps two addresses apart, since losing a find is worse
than keeping it twice. This is the schedule's rule alone; the key rule every record shares is unchanged.
"""

from __future__ import annotations

from urllib.parse import urlsplit, urlunsplit

SESSION = frozenset(
    {"sid", "sessionid", "session_id", "phpsessid", "jsessionid", "fbclid", "gclid", "dclid", "msclkid"}
    | {"yclid", "igshid", "mc_cid", "mc_eid", "_ga", "_gl"}
)
TRACKING = "utm_"


def _named(part: str) -> bool:
    name = part.partition("=")[0].casefold()
    return name in SESSION or name.startswith(TRACKING)


def without_tracking(url: str) -> str:
    """The address without its session and tracking parts; the others as they were written."""
    parts = urlsplit(url)
    query = "&".join(p for p in parts.query.split("&") if p and not _named(p))
    return urlunsplit((parts.scheme, parts.netloc, parts.path, query, parts.fragment))


def place(url: str) -> str:
    """What is the same about an item's address however it is reached: also over http or https, with
    `www.` or without, so a site that moved between them does not find everything again."""
    parts = urlsplit(without_tracking(url))
    host = parts.netloc.lower().removeprefix("www.")
    query = f"?{parts.query}" if parts.query else ""
    fragment = f"#{parts.fragment}" if parts.fragment else ""
    return f"//{host}{parts.path.rstrip('/')}{query}{fragment}"


def same_host(one: str, other: str) -> bool:
    """The two addresses are on one host, with `www.` or without, over http or https."""
    return _host(one) == _host(other)


def _host(url: str) -> str:
    return urlsplit(url).netloc.lower().removeprefix("www.")
