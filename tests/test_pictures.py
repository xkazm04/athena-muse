"""Pictures for a decision: a supplier's own, read from its page and kept with its address, and generated
ones, labelled so (COMPOSITION.md 2, 4). Only a JPEG, a PNG or a WebP of at most 2 MB is kept, known by its
bytes; never an SVG. The sites are a mock transport; the generator the scripted one."""

from __future__ import annotations

from collections.abc import Callable, Iterator
from pathlib import Path

import httpx
import pytest
from starlette.testclient import TestClient

from athena import pictures, web
from athena.app import Daemon
from athena.engine import CannotRun, EngineError, Usage
from athena.needs import lifecycle
from athena.server import create_app
from athena.usage.params import Params

TOKEN = "t"
PNG = pictures.png(4, 3, b"\x10\x20\x30", "a test picture")
JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 64
WEBP = b"RIFF\x24\x00\x00\x00WEBPVP8 " + b"\x00" * 32
SVG = b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'

PAGE = """<html><head><title>Bakeshop Praha: wedding cakes</title>
<meta property="og:image" content="https://cdn.bakery.example/hero.jpg"></head><body>
<p>Our naked cake from 90 CZK a piece.</p>
<img src="/cakes/naked.png" alt="Naked cake with berries">
<img src="/cakes/drip.webp" alt="Drip cake">
<img src="/cakes/badge.svg" alt="Award">
<img src="/cakes/fake.png" alt="Not a picture">
<img src="/cakes/huge.png" alt="Too large">
<img src="/cakes/vector.png" alt="A vector in disguise">
</body></html>"""


@pytest.fixture
def disk(tmp_path: Path) -> Iterator[Daemon]:
    d = Daemon.open(tmp_path / "data")
    yield d
    d.store.close()


@pytest.fixture(autouse=True)
def _web(monkeypatch: pytest.MonkeyPatch) -> Iterator[list[str]]:
    web._ROBOTS.clear()
    web._LOOSE.clear()
    monkeypatch.setattr(web, "resolve", lambda host: ["93.184.216.34"])
    seen: list[str] = []
    answers: dict[str, Callable[[], httpx.Response]] = {
        "https://bakery.example/cakes": lambda: httpx.Response(
            200, text=PAGE, headers={"content-type": "text/html"}
        ),
        "https://cdn.bakery.example/hero.jpg": lambda: httpx.Response(
            200, content=JPEG, headers={"content-type": "image/jpeg"}
        ),
        "https://bakery.example/cakes/naked.png": lambda: httpx.Response(
            200, content=PNG, headers={"content-type": "image/png"}
        ),
        "https://bakery.example/cakes/drip.webp": lambda: httpx.Response(
            200, content=WEBP, headers={"content-type": "image/webp"}
        ),
        "https://bakery.example/cakes/fake.png": lambda: httpx.Response(
            200, text="<html>no</html>", headers={"content-type": "image/png"}
        ),
        "https://bakery.example/cakes/huge.png": lambda: httpx.Response(
            200, content=PNG + b"\x00" * pictures.PICTURE_BYTES_MAX, headers={"content-type": "image/png"}
        ),
        "https://bakery.example/cakes/vector.png": lambda: httpx.Response(
            200, content=SVG, headers={"content-type": "image/png"}
        ),
    }

    def answer(request: httpx.Request) -> httpx.Response:
        seen.append(str(request.url))
        made = answers.get(str(request.url))
        return made() if made else httpx.Response(404)

    monkeypatch.setattr(web, "TRANSPORT", httpx.MockTransport(answer))
    yield seen
    web._ROBOTS.clear()
    web._LOOSE.clear()


def _need(daemon: Daemon) -> str:
    return lifecycle.start(daemon, "Plan our wedding in Prague")["id"]


def test_a_suppliers_pictures_are_kept_from_its_page_each_with_its_address(
    disk: Daemon, _web: list[str]
) -> None:
    need = _need(disk)
    kept = pictures.from_site(disk, need, "https://bakery.example/cakes", limit=8)
    assert [k["alt"] for k in kept] == [
        "Bakeshop Praha: wedding cakes",
        "Naked cake with berries",
        "Drip cake",
    ]
    for k in kept:
        assert k["origin"] == "site" and k["site"] == "https://bakery.example/cakes" and "prompt" not in k
        assert k["src"].startswith(f"/spaces/{need}/pictures/pic_")
    # never an SVG, never bytes that are not a picture whatever type they claim, never one too large
    assert "https://bakery.example/cakes/badge.svg" not in _web
    client = TestClient(create_app(disk, token=TOKEN), headers={"Authorization": f"Bearer {TOKEN}"})
    served = client.get(kept[1]["src"])
    assert served.status_code == 200 and served.content == PNG
    assert (
        served.headers["content-type"] == "image/png"
        and served.headers["x-content-type-options"] == "nosniff"
    )
    assert client.get(kept[0]["src"]).headers["content-type"] == "image/jpeg"
    assert client.get(kept[2]["src"]).headers["content-type"] == "image/webp"
    assert client.get(f"/spaces/{need}/pictures/pic_0000000000000000").status_code == 404
    other = _need(disk)
    assert (
        client.get(kept[1]["src"].replace(need, other)).status_code == 404
    )  # another space's is not its own
    assert pictures.path_of(disk, need, "../../athena.db") is None
    assert (
        pictures.from_site(disk, need, "https://bakery.example/cakes", limit=1) == kept[:1]
    )  # the copy read


def test_only_a_picture_the_page_shows_is_the_suppliers(disk: Daemon) -> None:
    need = _need(disk)
    page = web.read(disk, need, "https://bakery.example/cakes")
    assert page is not None
    elsewhere: web.PagePicture = {
        "src": "https://cdn.bakery.example/hero.jpg?another",
        "alt": "Someone else's",
    }
    assert pictures.from_page(disk, need, page, elsewhere) is None
    shown = page["pictures"][1]
    kept = pictures.from_page(disk, need, page, shown)
    assert kept is not None and kept["site"] == page["url"]


def test_no_supplier_picture_while_pictures_or_reading_are_off_or_with_no_folder(
    disk: Daemon, daemon: Daemon, _web: list[str]
) -> None:
    need = _need(disk)
    Params(disk.settings).set("pictures_site", False)
    assert pictures.from_site(disk, need, "https://bakery.example/cakes", limit=4) == []
    Params(disk.settings).set("pictures_site", True)
    Params(disk.settings).set("read_sites", False)
    assert pictures.from_site(disk, need, "https://bakery.example/cakes", limit=4) == []
    assert _web == []
    assert (
        pictures.from_site(daemon, _need(daemon), "https://bakery.example/cakes", limit=4) == []
    )  # no folder


def test_no_generated_picture_without_a_generator_and_it_says_why(disk: Daemon) -> None:
    need = _need(disk)
    assert Params(disk.settings).get("pictures_generator") == "none"
    assert pictures.generate(disk, need, "a three-tier white wedding cake", n=2) == []
    why = pictures.why_none(disk)
    assert why is not None and why.code["code"] == "pictures.generate.none"
    Params(disk.settings).set("pictures_generator", "openai")  # not built: no key, nothing spent
    assert pictures.generate(disk, need, "a three-tier white wedding cake", n=2) == []


def test_a_generated_picture_is_labelled_generated_with_what_it_was_asked_to_draw(
    disk: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(pictures, "DRAW", pictures.scripted)
    need = _need(disk)
    drawn = pictures.generate(disk, need, "a  three-tier white wedding cake", n=6)
    assert len(drawn) == 4  # pictures_generated_max
    for d in drawn:
        assert (d["origin"], d["prompt"], d["alt"]) == (
            "generated",
            "a three-tier white wedding cake",
            d["prompt"],
        )
        assert "site" not in d
        path = pictures.path_of(disk, need, d["src"].rsplit("/", 1)[1])
        assert path is not None and pictures.kind_of(path.read_bytes()) == "image/png"
    assert b"Generated (scripted)" in path.read_bytes()
    Params(disk.settings).set("pictures_generated_max", 1)
    assert len(pictures.generate(disk, need, "a naked cake", n=3)) == 1
    Params(disk.settings).set("pictures_generate", False)
    assert pictures.generate(disk, need, "a naked cake", n=3) == []
    off = pictures.why_none(disk)
    assert off is not None and off.code["code"] == "pictures.generate.off"


def test_a_kept_picture_says_its_size_from_its_own_header_so_the_window_keeps_its_ratio(disk: Daemon) -> None:
    jpeg = (
        b"\xff\xd8\xff\xe0\x00\x10"
        + b"JFIF\x00"
        + b"\x00" * 9
        + b"\xff\xc0\x00\x11\x08\x01\x2c\x01\x90"
        + b"\x00" * 12
    )
    vp8x = b"RIFF\x24\x00\x00\x00WEBPVP8X\x0a\x00\x00\x00\x00\x00\x00\x00" + (639).to_bytes(3, "little")
    vp8x += (479).to_bytes(3, "little") + b"\x00" * 8
    vp8 = b"RIFF\x24\x00\x00\x00WEBPVP8 \x10\x00\x00\x00\x00\x00\x00\x9d\x01\x2a" + (320).to_bytes(
        2, "little"
    )
    vp8 += (200).to_bytes(2, "little") + b"\x00" * 8
    vp8l = (
        b"RIFF\x24\x00\x00\x00WEBPVP8L\x10\x00\x00\x00\x2f"
        + ((99) | (149 << 14)).to_bytes(4, "little")
        + b"\x00" * 8
    )
    assert pictures.size_of(PNG) == (4, 3)
    assert pictures.size_of(jpeg) == (400, 300)
    assert (pictures.size_of(vp8x), pictures.size_of(vp8), pictures.size_of(vp8l)) == (
        (640, 480),
        (320, 200),
        (100, 150),
    )
    assert pictures.size_of(JPEG) is None and pictures.size_of(SVG) is None  # a header that does not say
    need = _need(disk)
    kept = pictures.keep(disk, need, PNG, {"alt": "A cake", "origin": "generated", "prompt": "a cake"})
    assert kept is not None and (kept["width"], kept["height"]) == (4, 3)
    assert pictures.picture(disk, need, kept["src"].rsplit("/", 1)[1]) == kept
    unsized = pictures.keep(disk, need, JPEG, {"alt": "A cake", "origin": "generated", "prompt": "a cake"})
    assert unsized is not None and "width" not in unsized and "height" not in unsized


def test_erasing_the_need_takes_its_pictures(disk: Daemon, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(pictures, "DRAW", pictures.scripted)
    need = _need(disk)
    [drawn] = pictures.generate(disk, need, "a naked cake", n=1)
    path = pictures.path_of(disk, need, drawn["src"].rsplit("/", 1)[1])
    assert path is not None and path.is_file()
    disk.spaces.erase(need)
    assert not path.exists()


# --- drawn by Codex -------------------------------------------------------------------------------------


class Draws:
    """Codex, by what its image tool leaves."""

    id = "codex"
    model = "gpt"
    cost_estimated = True

    def __init__(self, data: bytes = PNG, fails: Exception | None = None) -> None:
        self.data, self.fails = data, fails
        self.asked: list[str] = []

    def draw(self, words: str) -> Iterator[object]:
        self.asked.append(words)
        if self.fails is not None:
            raise self.fails
        yield self.data
        yield Usage(3700, 100)


@pytest.fixture
def codex(disk: Daemon, monkeypatch: pytest.MonkeyPatch) -> Draws:
    made = Draws()
    monkeypatch.setattr(pictures.engine_mod, "one_of", lambda *_: made)
    monkeypatch.setattr(pictures.engine_mod, "why_not", lambda *_: None)
    Params(disk.settings).set("pictures_generator", "codex")
    return made


def why_not_drawn(disk: Daemon, need: str) -> tuple[str, bool]:
    with pytest.raises(pictures.CannotDraw) as e:
        pictures.draw_one(disk, need, "a shed")
    return e.value.said.code["code"], e.value.stands


def test_codex_draws_one_picture_a_call_and_it_is_on_the_ledger(disk: Daemon, codex: Draws) -> None:
    need = _need(disk)
    kept = pictures.draw_one(disk, need, "a  small shed", alt="A shed", surface="design")
    assert (kept["origin"], kept["prompt"], kept["alt"]) == ("generated", "a small shed", "A shed")
    assert (kept["width"], kept["height"]) == (4, 3) and codex.asked == ["a small shed"]
    [row] = [r for r in disk.ledger.page(5)["rows"] if r.get("tag") == "picture"]
    assert (row["engine"], row["surface"], row["output_tokens"]) == ("codex", "design", 100)


def test_a_generated_picture_may_be_larger_than_a_pages_and_as_large_as_the_person_lets_it(
    disk: Daemon, codex: Draws
) -> None:
    need = _need(disk)
    codex.data = PNG + b"\x00" * 2_700_000
    ref = {"alt": "A cake", "origin": "site", "site": "https://a.example"}
    assert pictures.keep(disk, need, codex.data, ref) is None  # a page's limit has not moved
    assert pictures.draw_one(disk, need, "a shed")["origin"] == "generated"
    Params(disk.settings).set("pictures_generated_bytes_max", 1)
    assert why_not_drawn(disk, need) == ("pictures.generate.not_kept", False)
    codex.data = SVG
    assert why_not_drawn(disk, need) == ("pictures.generate.not_kept", False)


def test_why_nothing_was_drawn_is_told_with_what_changes_it(
    disk: Daemon, codex: Draws, monkeypatch: pytest.MonkeyPatch
) -> None:
    need = _need(disk)
    codex.fails = EngineError("The line broke.")
    assert why_not_drawn(disk, need) == ("pictures.generate.failed", False)
    codex.fails = CannotRun("Not signed in.")
    assert why_not_drawn(disk, need) == ("pictures.generate.failed", True)
    monkeypatch.setattr(pictures.engine_mod, "why_not", lambda *_: "not installed")
    assert why_not_drawn(disk, need) == ("pictures.generate.not_installed", True)
    disk.settings.set_local_only(True)
    assert why_not_drawn(disk, need) == ("pictures.generate.local_only", True)


def test_a_picture_that_comes_after_the_erase_brings_no_folder_back(disk: Daemon, codex: Draws) -> None:
    need = _need(disk)
    draw = codex.draw

    def late(words: str) -> Iterator[object]:
        disk.spaces.erase(need)
        yield from draw(words)

    codex.draw = late  # type: ignore[method-assign]
    assert why_not_drawn(disk, need)[0] == "pictures.unknown"
    assert disk.data_dir is not None and not (disk.data_dir / "spaces" / need / "files").exists()


def test_an_answer_somebody_waits_for_never_waits_for_a_slow_generator(disk: Daemon, codex: Draws) -> None:
    assert pictures.why_none(disk) is None
    assert pictures.generate(disk, _need(disk), "a naked cake", n=3) == [] and codex.asked == []
