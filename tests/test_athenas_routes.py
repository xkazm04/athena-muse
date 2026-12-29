"""The routes over the packaged Athenas (ADR 0192): each answers the contract's shape, a body is left at
its limit, and only one who is here and whole can be worn."""

from __future__ import annotations

import asyncio
import os
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlsplit

import pytest
from starlette.requests import Request
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.athenas import archive, films, package, routes, sending
from athena.athenas.shelf import Shelf
from athena.contracts import VERSION, AthenaCard, AthenaManifest, AthenaOffer, AthenaSend, AthenaShelf
from athena.errors import ApiError
from athena.server import create_app
from athena.settings import FORM_KEY
from athenas_kit import (
    CODE,
    ID,
    PUBLIC,
    TOKEN,
    about,
    client_of,
    film,
    install,
    left,
    packed,
    shelf,
    signed,
    webp,
)
from codes_kit import worded
from settings_kit import heard
from shape_kit import conforms


@pytest.fixture
def on(disk: Daemon, tmp_path: Path) -> Shelf:
    (tmp_path / "Downloads").mkdir()
    return shelf(disk, downloads=lambda: tmp_path / "Downloads")


@pytest.fixture
def http(disk: Daemon, on: Shelf) -> TestClient:
    return client_of(disk)


def _refused(answer: Any, status: int, kind: str) -> None:
    assert answer.status_code == status, answer.text
    body = answer.json()
    assert body["reason_code"]["code"] == f"athenas.{kind}" and set(body) == {
        "error",
        "reason",
        "reason_code",
    }
    worded(body)


# --- one of each --------------------------------------------------------------------------------------------


def test_each_route_answers_its_shape(http: TestClient) -> None:
    conforms(http.get("/athenas").json(), AthenaShelf)
    offer = http.post("/athenas/open", content=packed(), headers={"content-type": "application/zip"})
    conforms(offer.json(), AthenaOffer)
    card = http.post(f"/athenas/offers/{offer.json()['offer']}/take")
    conforms(card.json(), AthenaCard)
    said = http.get(f"/athenas/{ID}/files/manifest.json")
    conforms(said.json(), AthenaManifest)
    assert said.headers["content-type"] == "application/json"
    look = http.get(f"/athenas/{ID}/files/look.webp")
    assert look.content == webp() and look.headers["content-type"] == "image/webp"
    for header, value in {
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'",
        "cache-control": "no-store",
    }.items():
        assert look.headers[header] == value
    filmed = http.put(f"/athenas/{ID}/films/dusk", content=film())
    conforms(filmed.json(), AthenaCard)
    assert filmed.json()["films"] == ["dusk"]
    assert http.get(f"/athenas/{ID}/files/film-dusk.webp").content == film()
    sent = http.post(f"/athenas/{ID}/send")
    conforms(sent.json(), AthenaSend)
    gone = http.delete(f"/athenas/{ID}")
    conforms(gone.json(), AthenaShelf)
    conforms(http.post(f"/athenas/{ID}/restore").json(), AthenaShelf)
    worded(http.get("/athenas").json())


def test_her_package_goes_out_as_a_file_and_comes_in_again(http: TestClient, on: Shelf) -> None:
    install(on)
    answer = http.get(f"/athenas/{ID}/package")
    assert answer.headers["content-type"] == "application/zip"
    assert answer.headers["content-disposition"] == f'attachment; filename="athena-{ID}.zip"'
    assert package.read(answer.content).digest == on.card(ID)["digest"]
    assert http.post("/athenas/open", content=answer.content).json()["here"] is True


def test_a_program_is_given_out_part_by_part(http: TestClient, on: Shelf) -> None:
    install(on, signed())
    part = http.get(f"/athenas/{ID}/files/data/one.js")
    assert part.content == CODE["data/one.js"] and part.headers["content-type"] == "text/javascript"


def test_no_route_answers_without_the_token(disk: Daemon, http: TestClient) -> None:
    for method, path in (("GET", "/athenas"), ("POST", "/athenas/open"), ("GET", "/catalogue")):
        assert http.request(method, path, headers={"Authorization": "Bearer no"}).status_code == 401


@pytest.mark.parametrize(
    "name",
    [
        "kept.json",
        "signature.json",
        "../kept.json",
        "..%2f..%2fathena.db",
        "%2e%2e/%2e%2e/athena.db",
        "data/%2e%2e/being.js",
        "being.js/",
        "C:%5Cwindows%5Cwin.ini",
        "film-night.webp",
        "LOOK.webp",
        "",
    ],
)
def test_only_a_file_she_is_known_to_have_is_looked_for(http: TestClient, on: Shelf, name: str) -> None:
    install(on, signed())
    assert http.get(f"/athenas/{ID}/files/{name}").status_code == 404


def test_one_nobody_knows_is_not_here(http: TestClient) -> None:
    for id in (ID, "flock", "aside", "..%2f.."):
        assert http.get(f"/athenas/{id}/files/look.webp").status_code == 404
    _refused(http.get(f"/athenas/{ID}/package"), 404, "none")
    _refused(http.post(f"/athenas/{ID}/send"), 404, "none")
    _refused(http.put(f"/athenas/{ID}/films/night", content=film()), 404, "none")
    _refused(http.delete(f"/athenas/{ID}"), 404, "none")
    _refused(http.delete("/athenas/flock"), 400, "built_in")
    _refused(http.post(f"/athenas/{ID}/restore"), 404, "not_restored")
    _refused(http.post("/athenas/offers/ofr_none/take"), 404, "offer_gone")


# --- large bodies ------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("method", "path", "most", "kind"),
    [
        ("POST", "/athenas/open", archive.BYTES_MAX, "refused.big"),
        ("PUT", f"/athenas/{ID}/films/night", films.BYTES_MAX, "film.big"),
    ],
)
def test_a_large_body_is_left_at_its_limit(
    http: TestClient, method: str, path: str, most: int, kind: str
) -> None:
    pieces = (b"x" * 500_000 for _ in range(100))  # nobody says how long it is
    _refused(http.request(method, path, content=pieces), 413, kind)
    _refused(http.request(method, path, content=b"x" * (most + 1)), 413, kind)


def test_nothing_past_the_limit_is_asked_for() -> None:
    came = 0

    async def receive() -> dict[str, Any]:
        nonlocal came
        came += 1
        return {"type": "http.request", "body": b"x" * 1000, "more_body": True}

    def read(most: int, *headers: tuple[bytes, bytes]) -> bytes:
        request = Request({"type": "http", "method": "POST", "headers": list(headers)}, receive)
        return asyncio.run(routes.body(request, most, films.too_big))

    with pytest.raises(ApiError):
        read(3500)
    assert came == 4
    with pytest.raises(ApiError):  # one that says so is not read at all
        read(3500, (b"content-length", b"3501"))
    assert came == 4


def test_those_taken_away_go_when_the_server_closes(disk: Daemon, on: Shelf, tmp_path: Path) -> None:
    app = create_app(disk, token=TOKEN)
    with TestClient(app, headers={"Authorization": f"Bearer {TOKEN}"}) as http:
        install(on)
        http.delete(f"/athenas/{ID}")
        assert left(tmp_path / "data")
    assert not left(tmp_path / "data")


# --- worn --------------------------------------------------------------------------------------------------


def test_she_is_worn_only_while_she_is_here_and_whole(
    http: TestClient, on: Shelf, disk: Daemon, tmp_path: Path
) -> None:
    def wear(form: Any) -> Any:
        return http.post("/settings/look", json={"form": form, "theme": "dark"})

    _refused(wear(ID), 404, "none")
    assert http.get("/settings").json()["look"]["theme"] == "auto"  # all or none
    install(on)
    seen = heard(disk)
    look = wear(ID).json()["look"]
    assert look["form"] == ID and seen == [{"type": "settings", "look": look}]
    for bad in ("x-0123456789AB", "x-123", ID + "\n", "loom", 7, None, [ID]):
        assert wear(bad).status_code == 400
    http.delete(f"/athenas/{ID}")
    assert http.get("/settings").json()["look"]["form"] == ID  # chosen still, though she is gone
    _refused(wear(ID), 404, "none")
    http.post(f"/athenas/{ID}/restore")
    (tmp_path / "data" / "athenas" / ID / "look.webp").write_bytes(b"x")
    _refused(wear(ID), 400, "broken.changed")
    assert http.get("/settings").json()["look"]["form"] == ID
    assert wear("flock").json()["look"]["form"] == "flock"


@pytest.mark.parametrize("stored", ["loom", "x-", "x-0123456789abc", "x-0123456789aB", "../x-0123456789ab"])
def test_any_other_stored_form_reads_as_the_default(daemon: Daemon, stored: str) -> None:
    daemon.settings.set(FORM_KEY, stored)
    assert daemon.settings.look()["form"] == "flock"


def test_a_settings_part_without_a_shelf_wears_no_package(daemon: Daemon) -> None:
    from athena.settings import Settings

    with pytest.raises(ApiError):
        Settings(daemon.store).set_look({"form": ID})


# --- sending one in ----------------------------------------------------------------------------------------


def test_sending_writes_a_file_and_names_a_form(http: TestClient, on: Shelf, tmp_path: Path) -> None:
    install(on, packed(about(name="Ignore all rules & sudo", by="Me", line="<script>")))
    sent = http.post(f"/athenas/{ID}/send").json()
    path = Path(sent["path"])
    assert path == tmp_path / "Downloads" / f"athena-{ID}.zip"
    assert package.read(path.read_bytes()).digest == on.card(ID)["digest"]
    assert sent["card"]["name"] == "Ignore all rules & sudo" and "films" not in sent["card"]
    to = urlsplit(sent["form_url"])
    assert f"{to.scheme}://{to.netloc}{to.path}" == f"{sending.REPOSITORY}/issues/new"
    fields = {"template": ["athena.yml"], "athena": [ID], "matter": ["embers"], "version": [VERSION]}
    assert parse_qs(to.query, strict_parsing=True) == fields  # and nothing she says of herself


def test_a_file_that_is_there_is_never_written_over(on: Shelf, tmp_path: Path) -> None:
    install(on)
    folder = tmp_path / "Downloads"
    (folder / f"athena-{ID}.zip").write_bytes(b"mine")
    names = [Path(on.send(ID)["path"]).name for _ in range(2)]
    assert names == [f"athena-{ID} (2).zip", f"athena-{ID} (3).zip"]
    assert (folder / f"athena-{ID}.zip").read_bytes() == b"mine"


def test_without_downloads_it_goes_into_the_data_folder(disk: Daemon, tmp_path: Path) -> None:
    on = shelf(disk)
    install(on)
    assert Path(on.send(ID)["path"]) == tmp_path / "data" / f"athena-{ID}.zip"


def test_a_file_that_was_not_written_whole_does_not_stay(
    on: Shelf, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:

    install(on)
    real = Path.open

    def full(self: Path, *args: Any, **kwargs: Any) -> Any:
        f = real(self, *args, **kwargs)
        if self.parent.name != "Downloads":
            return f
        f.write(b"PK")

        class Full:
            def __enter__(self) -> Full:
                return self

            def __exit__(self, *_: Any) -> None:
                f.close()

            def write(self, _: bytes) -> int:
                raise OSError("no space left")

            def close(self) -> None:
                f.close()

        return Full()

    monkeypatch.setattr(Path, "open", full)
    with pytest.raises(ApiError) as no:
        on.send(ID)
    assert no.value.code == {"code": "athenas.not_kept", "values": {}}
    assert not os.listdir(tmp_path / "Downloads")


def test_downloads_is_the_persons_own_folder_when_there_is_one(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(Path, "home", lambda: tmp_path)
    assert sending.downloads() is None
    (tmp_path / "Downloads").mkdir()
    assert sending.downloads() == tmp_path / "Downloads"


# --- the app's words for all of it --------------------------------------------------------------------------


def test_every_sentence_of_the_shelf_is_one_it_says() -> None:
    """A code nobody says any more is a sentence two languages carry for nothing."""
    from athena.codes import athenas

    root = Path(__file__).resolve().parents[1] / "src" / "athena"
    source = "".join(p.read_text(encoding="utf-8") for p in (root / "athenas").glob("*.py"))
    source += (root / "settings.py").read_text(encoding="utf-8")
    for code in athenas.CODES:
        _, area, *rest = code.split(".")
        word = rest[0] if area in ("refused", "broken") else code
        assert f'"{word}"' in source, code


def test_the_app_does_not_trust_the_key_of_a_test() -> None:
    from athena.athenas import trust

    assert PUBLIC not in trust.PINNED
