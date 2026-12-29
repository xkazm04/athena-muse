"""The films of her for the row: a still of 36 moments the window draws once and then only shows.

They are made here, on this computer, by the window, and stay here: no package holds one and none is part of
which version she is. So what is looked at is only that one is what the row can show: a WebP of exactly the
size the row's own films have (`apps/desktop/src/lumen/meeting/films.json`, held to it by a test).
"""

from __future__ import annotations

from typing import Literal

from athena.athenas import still
from athena.athenas.refused import MB, Refused
from athena.codes import said
from athena.errors import ApiError

Light = Literal["night", "dusk", "day"]
LIGHTS: tuple[Light, ...] = ("night", "dusk", "day")
FILES: dict[Light, str] = {light: f"film-{light}.webp" for light in LIGHTS}
BYTES_MAX = 4 * MB

WIDTH, HEIGHT, COLUMNS, MOMENTS = 288, 352, 6, 36
SIZE = (WIDTH * COLUMNS, HEIGHT * -(-MOMENTS // COLUMNS))


def light_of(word: object) -> Light:
    found = next((light for light in LIGHTS if light == word), None)
    if found is None:
        raise ApiError("bad_request", said("athenas.film.light"))
    return found


def check(raw: bytes) -> None:
    """Refused unless this is a film as the row needs it."""
    if len(raw) > BYTES_MAX:
        raise too_big()
    try:
        found = still.read(raw)
    except Refused:
        found = None
    if found is None or found.type != "image/webp" or (found.width, found.height) != SIZE:
        raise ApiError("bad_request", said("athenas.film.picture"))


def too_big() -> ApiError:
    return ApiError("bad_request", said("athenas.film.big", most=BYTES_MAX // MB), status=413)
