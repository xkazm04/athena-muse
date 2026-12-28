"""Which days nobody works on, by the project's region: the public holidays out of the library `holidays`,
which holds them for some 250 countries and asks no server. It is loaded the first time somebody asks."""

from __future__ import annotations

from datetime import date
from functools import lru_cache


def off(region: str | None, day: str) -> list[str] | None:
    """The public holidays of the year before that day's, its own and the next, for the frame to open a page
    with; None while the region is not known, and then a page says so and counts none. `region`: a country's
    two letters, with a part of it where it has holidays of its own ("CZ", "DE-BY")."""
    if not region:
        return None
    found = _off(region.strip().upper(), date.fromisoformat(day[:10]).year)
    return None if found is None else list(found)


@lru_cache(maxsize=32)
def _off(region: str, year: int) -> tuple[str, ...] | None:
    import holidays

    country, _, part = region.partition("-")
    years = range(year - 1, year + 2)
    try:
        known = holidays.country_holidays(country, subdiv=part or None, years=years)
    except NotImplementedError:  # the library's word for a country or a part of it that it does not have
        if not part:
            return None
        return _off(country, year)  # the country's own days hold there too
    return tuple(sorted({d.isoformat() for d in known if d.year in years}))
