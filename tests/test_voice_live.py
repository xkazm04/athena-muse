"""The files of her ears and of her quick voice (ADR 0112): pinned, downloaded only when asked, whole or
not there, handed to a window by the manifest's names alone, and none of them a program the daemon starts."""

from __future__ import annotations

import hashlib
import importlib.util
import io
import threading
import time
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from types import ModuleType
from typing import IO, Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.contracts import LivePart
from athena.server import create_app
from athena.voice import install, live, manifest
from athena.voice.manifest import MIB, Download, Package, files_alone

ROOT = Path(__file__).resolve().parents[1]
RUNTIME = "ort-wasm-simd-threaded.jspi.wasm"
#: What the window asks for, by the names its workers know (`lumen/meeting/live/`).
EARS = (
    RUNTIME,
    "silero-vad.onnx",
    "smart-turn-v3.2-cpu.onnx",
    "moonshine-encoder.onnx",
    "moonshine-decoder.onnx",
)
VOICE = (
    RUNTIME,
    "graph.onnx",
    "index.json",
    "w1.bin",
    "w2.bin",
    "w3.bin",
    "heart.bin",
    "bella.bin",
    "emma.bin",
    "george.bin",
    "michael.bin",
)
#: Small files under the real names, a different one each.
BODIES = {name: name.encode() * 20_000 for name in (*EARS, *VOICE)}


def small(names: tuple[str, ...], address: str) -> Package:
    return files_alone(
        *(
            Download(
                f"{address}{name}" if address else "",
                hashlib.sha256(BODIES[name]).hexdigest(),
                len(BODIES[name]),
                "file",
                (name,),
            )
            for name in names
        )
    )


class House:
    """A daemon on a folder of its own, whose live parts are small and come from `bodies`."""

    def __init__(self, folder: Path) -> None:
        self.folder = folder
        self.bodies = {f"https://a.example/{name}": body for name, body in BODIES.items()}
        self.packs = {"ears": small(EARS, "https://a.example/"), "voice": small(VOICE, "")}
        self.fetched: list[str] = []
        self.started: list[Any] = []
        self.told: list[Any] = []
        self.gate: threading.Event | None = None  # held closed, a download stands still after one piece
        self.reached = threading.Event()
        self.daemon = Daemon.open(folder)
        self.files = self.daemon.voice.live.installer
        self.files._package_of = lambda part: self.packs[part]  # type: ignore[index]
        self.files._fetch = self._fetch
        self.daemon.voice.children.run = self._run  # type: ignore[method-assign]
        self.daemon.events.listen(lambda e: self.told.append(e) if e["type"] == "voice" else None)
        app = create_app(self.daemon, token="t")
        self.http = TestClient(app, headers={"Authorization": "Bearer t"})
        self.stranger = TestClient(app)

    def _run(self, *args: Any) -> Any:
        self.started.append(args)
        raise AssertionError("none of these files is a program")

    @contextmanager
    def _fetch(self, url: str) -> Iterator[IO[bytes]]:
        self.fetched.append(url)
        house, body = self, io.BytesIO(self.bodies[url])

        class Slow(io.RawIOBase):
            def read(self, n: int = -1) -> bytes:
                if house.gate is not None and body.tell():
                    house.reached.set()
                    house.gate.wait(10)
                return body.read(n)

        yield Slow()  # type: ignore[misc]

    def status(self) -> Any:
        return self.http.get("/voice/live").json()

    def install(self, part: LivePart = "ears") -> Any:
        return self.http.post("/voice/live/install", json={"part": part, "size_mb": self.packs[part].size_mb})

    def finish(self, part: LivePart = "ears") -> Any:
        end = time.monotonic() + 10
        while self.status()[part]["state"] == "installing" and time.monotonic() < end:
            time.sleep(0.01)
        return self.status()[part]

    def lay(self, part: LivePart, names: tuple[str, ...]) -> Path:
        """The files of a part put in their place by hand, as `scripts/live_files.py` leaves them."""
        place = self.folder / live.FOLDER / part
        place.mkdir(parents=True)
        for name in names:
            (place / name).write_bytes(BODIES[name])
        return place

    def left(self) -> list[str]:
        root = self.folder / live.FOLDER
        return sorted(p.name for p in root.iterdir()) if root.exists() else []


@pytest.fixture
def house(tmp_path: Path) -> Iterator[House]:
    it = House(tmp_path / "data")
    yield it
    assert not it.started
    it.daemon.store.close()


# --- the pins -------------------------------------------------------------------------------------------


@pytest.mark.parametrize("system", ["win32", "darwin", "linux"])
def test_the_pins_are_the_same_files_on_every_system(system: str, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(manifest.sys, "platform", system)
    ears, voice = manifest.package("ears"), manifest.package("voice")
    assert ears is not None and voice is not None
    assert tuple(d.keep[0] for d in ears.downloads) == EARS and ears.size_mb == 88 and ears.offered
    assert tuple(d.keep[0] for d in voice.downloads) == VOICE and voice.size_mb == 99 and voice.offered
    for pack in (ears, voice):
        assert pack.program is None and pack.unpacked == pack.size == pack.room
        assert all(d.kind == "file" and len(d.sha256) == 64 and d.size > 0 for d in pack.downloads)
    # An address that names a version or a commit: what is behind it cannot change under the hash.
    assert all(
        "@1.31.1/" in d.url or len(d.url.split("/resolve/")[-1].split("/")[0]) == 40 for d in ears.downloads
    )
    assert all(d.url.startswith("https://") for d in (*ears.downloads, *voice.downloads))
    # Ours are a release of files alone, each under its own name (scripts/release/voice.mjs).
    ours = "https://github.com/xkazm04/athena-muse/releases/download/voice-1/"
    assert all(d.url == f"{ours}{d.keep[0]}" for d in voice.downloads[1:])
    assert voice.downloads[0] == ears.downloads[0]  # one runtime for both


def test_the_hash_of_a_folder_follows_from_its_pins(tmp_path: Path) -> None:
    for name in EARS:
        (tmp_path / name).write_bytes(BODIES[name])
    assert install.tree_digest(tmp_path) == small(EARS, "").tree


def test_an_archive_needs_room_twice_and_a_file_once() -> None:
    archive = Download("https://a.example/z", "0" * 64, 30, "zip", ("run.exe",))
    alone = Download("https://a.example/m", "0" * 64, 100, "file", ("model.bin",))
    assert Package((archive, alone), "run.exe", "0" * 64, 150).room == 180


# --- downloading ----------------------------------------------------------------------------------------


def test_a_part_is_downloaded_whole_and_told(house: House) -> None:
    size = house.packs["ears"].size_mb
    assert house.status()["ears"] == {"state": "absent", "size_mb": size, "offered": True}
    assert not house.fetched  # looking downloads nothing
    house.gate = threading.Event()
    begun = house.install()
    assert begun.status_code == 200 and begun.json()["ears"]["state"] == "installing"
    assert house.reached.wait(10) and "progress" in house.status()["ears"]
    house.gate.set()
    assert house.finish() == {"state": "ready", "size_mb": size, "offered": True}
    assert house.fetched == [d.url for d in house.packs["ears"].downloads]
    assert house.left() == ["ears"]
    place = house.folder / live.FOLDER / "ears"
    assert {p.name: p.read_bytes() for p in place.iterdir()} == {name: BODIES[name] for name in EARS}
    # Told under `live`, never as a change of the voice's two sides.
    assert house.told and all(set(e) == {"type", "live"} for e in house.told)
    percents = [e["live"]["ears"].get("progress", 100) for e in house.told]
    assert percents == sorted(percents) and house.told[-1]["live"] == house.status()
    house.install()  # whole already: nothing is fetched again
    assert len(house.fetched) == len(EARS)


def test_only_the_size_that_was_shown_starts_one(house: House) -> None:
    size = house.packs["ears"].size_mb
    for body in (
        {"part": "ears"},
        {"part": "ears", "size_mb": size + 1},
        {"part": "ears", "size_mb": str(size)},
    ):
        refused = house.http.post("/voice/live/install", json=body)
        assert refused.status_code == 400 and f"{size} MB" in refused.json()["reason"]
    for part in (None, "hear", "both"):
        assert house.http.post("/voice/live/install", json={"part": part, "size_mb": size}).status_code == 400
        assert house.http.delete("/voice/live/install", params={"part": str(part)}).status_code == 400
    assert not house.fetched and not house.left()


def test_a_file_that_is_not_the_pinned_one_is_not_used(house: House) -> None:
    house.bodies["https://a.example/silero-vad.onnx"] = b"x" * len(BODIES["silero-vad.onnx"])
    house.install()
    side = house.finish()
    assert side["state"] == "absent" and "not the one" in side["reason"] and not house.left()


def test_a_cancel_leaves_nothing_and_a_removal_takes_it_away(house: House) -> None:
    house.gate = threading.Event()
    house.install()
    assert house.reached.wait(10)
    threading.Timer(0.1, house.gate.set).start()
    ended = house.http.delete("/voice/live/install", params={"part": "ears"})
    assert ended.json()["ears"]["state"] == "absent" and not house.left()
    house.install()
    assert house.finish()["state"] == "ready"
    gone = house.http.delete("/voice/live/install", params={"part": "ears"}).json()
    assert gone["ears"]["state"] == "absent" and not house.left()


def test_a_changed_file_is_not_ready_until_it_is_downloaded_again(house: House) -> None:
    house.install()
    assert house.finish()["state"] == "ready"
    (house.folder / live.FOLDER / "ears" / "silero-vad.onnx").write_bytes(b"other")
    side = house.status()["ears"]
    assert side["state"] == "broken" and side["reason"] == install.CHANGED
    refused = house.http.get("/voice/live/ears/silero-vad.onnx")
    assert refused.status_code == 503 and refused.json()["reason"] == install.CHANGED
    house.install()
    assert house.finish()["state"] == "ready"


def test_a_full_disk_is_told_before_anything_is_fetched(
    house: House, monkeypatch: pytest.MonkeyPatch
) -> None:
    class Usage:
        free = 10 * MIB

    monkeypatch.setattr(install.shutil, "disk_usage", lambda _: Usage)
    refused = house.install()
    assert refused.status_code == 503 and "not enough room" in refused.json()["reason"] and not house.fetched


# --- a part with no address (the house gives her quick voice none) ---------------------------------------


def test_a_part_with_no_address_is_not_offered_and_its_download_is_refused(house: House) -> None:
    size = house.packs["voice"].size_mb
    absent = {"state": "absent", "size_mb": size, "offered": False, "reason": install.NO_ADDRESS}
    assert house.status()["voice"] == absent
    refused = house.install("voice")
    assert refused.status_code == 503 and refused.json()["reason"] == install.NO_ADDRESS
    assert not house.fetched and not house.left() and house.status()["voice"] == absent


def test_a_part_with_no_address_works_where_its_files_are(house: House) -> None:
    place = house.lay("voice", VOICE)
    size = house.packs["voice"].size_mb
    assert house.status()["voice"] == {"state": "ready", "size_mb": size, "offered": False}
    assert house.http.get("/voice/live/voice/heart.bin").content == BODIES["heart.bin"]
    assert house.install("voice").status_code == 503  # there or not, there is nowhere to download it from
    (place / "w2.bin").unlink()
    side = house.status()["voice"]
    assert side["state"] == "broken" and side["reason"] == live.NOT_WHOLE  # and no word of downloading again
    assert (
        house.http.delete("/voice/live/install", params={"part": "voice"}).json()["voice"]["state"]
        == "absent"
    )


# --- handing the files to a window ----------------------------------------------------------------------


def test_a_ready_part_is_served_by_the_names_of_the_manifest(house: House) -> None:
    assert house.http.get(f"/voice/live/ears/{RUNTIME}").status_code == 503  # not there yet
    house.lay("ears", EARS)
    for name in EARS:
        got = house.http.get(f"/voice/live/ears/{name}")
        assert got.status_code == 200 and got.content == BODIES[name]
        assert (
            got.headers["cache-control"] == "no-store" and got.headers["x-content-type-options"] == "nosniff"
        )
        assert int(got.headers["content-length"]) == len(BODIES[name])
        wanted = "application/wasm" if name == RUNTIME else "application/octet-stream"
        assert got.headers["content-type"] == wanted
    house.lay("voice", VOICE)
    assert house.http.get("/voice/live/voice/index.json").headers["content-type"] == "application/json"


def test_no_other_name_reaches_the_disk(house: House) -> None:
    place = house.lay("ears", EARS)
    (house.folder / "secret.txt").write_text("not for a window", encoding="utf-8")
    for path in (
        "ears/graph.onnx",  # the other part's
        "ears/SILERO-VAD.ONNX",
        "ears/silero-vad.onnx.",
        "ears/silero-vad.onnx::$DATA",
        "ears/..%2F..%2Fsecret.txt",
        "ears/..%5C..%5Csecret.txt",
        f"ears/{place.as_posix().replace('/', '%2F')}%2Fsilero-vad.onnx",
        "hear/whisper-cli.exe",
        "voice-live/ears",
    ):
        got = house.http.get(f"/voice/live/{path}")
        assert got.status_code == 404 and b"not for a window" not in got.content, path


def test_a_file_is_only_for_a_window_with_the_token(house: House) -> None:
    house.lay("ears", EARS)
    for method, path in (
        ("GET", "/voice/live"),
        ("GET", "/voice/live/ears/silero-vad.onnx"),
        ("GET", "/voice/live/ears/silero-vad.onnx?token=t"),  # an address is written down in too many places
        ("POST", "/voice/live/install"),
        ("DELETE", "/voice/live/install?part=ears"),
    ):
        assert house.stranger.request(method, path).status_code == 401
    assert house.status()["ears"]["state"] == "ready"


# --- the folder -----------------------------------------------------------------------------------------


def test_the_next_start_sweeps_what_was_left_and_keeps_the_parts(house: House) -> None:
    house.lay("ears", EARS)
    house.lay("voice", VOICE)
    (house.folder / live.FOLDER / "new-ears-x" / "files").mkdir(parents=True)
    (house.folder / live.FOLDER / "old-ears-y").mkdir()
    (house.folder / "voice" / "hear").mkdir(parents=True)
    (house.folder / "voice" / "tmp").mkdir()
    house.daemon.voice.start()
    end = time.monotonic() + 10
    while set(house.files._seen) != {"ears", "voice"} and time.monotonic() < end:
        time.sleep(0.01)
    assert set(house.files._seen) == {"ears", "voice"}  # hashed in the background, before a window asks
    assert house.left() == ["ears", "voice"]
    assert [p.name for p in (house.folder / "voice").iterdir()] == ["hear"]
    status = house.status()
    assert (status["ears"]["state"], status["voice"]["state"]) == ("ready", "ready")


def test_a_daemon_that_keeps_nothing_has_nowhere_to_put_them(client: TestClient) -> None:
    status = client.get("/voice/live").json()
    assert status["ears"] == {"state": "absent", "size_mb": 88, "offered": True, "reason": install.NO_FOLDER}
    refused = client.post("/voice/live/install", json={"part": "ears", "size_mb": 88})
    assert refused.status_code == 503 and refused.json()["reason"] == install.NO_FOLDER


# --- scripts/live_files.py ------------------------------------------------------------------------------


@pytest.fixture(scope="module")
def script() -> ModuleType:
    spec = importlib.util.spec_from_file_location("live_files", ROOT / "scripts" / "live_files.py")
    assert spec is not None and spec.loader is not None
    found = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(found)
    return found


@pytest.fixture
def prototype(tmp_path: Path, script: ModuleType) -> Path:
    """The prototype's folder with small files, the decoder in its two pieces."""
    source = tmp_path / "live"
    for name in dict.fromkeys((*EARS, *VOICE)):
        paths = script.places(source, name)
        size = -(-len(BODIES[name]) // len(paths))
        for i, path in enumerate(paths):
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(BODIES[name][i * size : (i + 1) * size])
    assert (source / "ears" / "write-2.bin").stat().st_size > 0
    return source


def test_the_script_leaves_what_a_download_would(house: House, script: ModuleType, prototype: Path) -> None:
    for part, names in (("ears", EARS), ("voice", VOICE)):
        assert script.put(prototype, house.folder, part, house.packs.get) is None
        for name in names:
            assert house.http.get(f"/voice/live/{part}/{name}").content == BODIES[name]
    assert house.left() == ["ears", "voice"] and not house.fetched
    assert script.put(prototype, house.folder, "ears", house.packs.get) is None  # and again: nothing to do


def test_the_script_names_the_file_that_is_missing_or_another(
    house: House, script: ModuleType, prototype: Path
) -> None:
    (prototype / "ears" / "turn.onnx").write_bytes(b"x" * len(BODIES["smart-turn-v3.2-cpu.onnx"]))
    why = script.put(prototype, house.folder, "ears", house.packs.get)
    assert why.startswith("smart-turn-v3.2-cpu.onnx: ") and "not the one" in why
    why = script.put(prototype / "nowhere", house.folder, "ears", house.packs.get)
    assert "there is no" in why and "ort-wasm" in why
    assert house.status()["ears"]["state"] == "absent" and not house.left()


def test_the_script_refuses_the_folder_a_person_uses(
    script: ModuleType, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    asked: list[Any] = []
    monkeypatch.setattr(script, "put", lambda source, data, part: asked.append((data, part)))
    for real in (tmp_path / "ai.athena.meta", tmp_path / "AI.Athena.Meta" / "voice", script.default_data()):
        assert script.main(["--from", str(tmp_path), "--data", str(real)]) == 2
    assert not asked and "Name another" in capsys.readouterr().err
    mine = str(tmp_path / "ai.athena.meta")
    assert script.main(["--from", str(tmp_path), "--data", mine, "--part", "ears", "--real"]) == 0
    assert script.main(["--from", str(tmp_path), "--data", str(tmp_path / "trial")]) == 0
    assert [part for _, part in asked] == ["ears", "ears", "voice"]
