"""Downloads: only what is pinned, only when asked, never half of it."""

from __future__ import annotations

import hashlib
import io
import tarfile
import threading
import time
import zipfile
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import IO, Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.contracts import VoiceDirection
from athena.errors import ApiError
from athena.voice import install, manifest
from athena.voice.children import Children, Done
from athena.voice.manifest import MIB, Download, Package


def zipped(files: dict[str, bytes]) -> bytes:
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as z:
        for name, data in files.items():
            z.writestr(name, data)
    return out.getvalue()


def tarred(files: dict[str, bytes], link: str = "") -> bytes:
    out = io.BytesIO()
    with tarfile.open(fileobj=out, mode="w:bz2") as t:
        for name, data in files.items():
            info = tarfile.TarInfo(name)
            info.size = len(data)
            t.addfile(info, io.BytesIO(data))
        if link:
            info = tarfile.TarInfo(link)
            info.type, info.linkname = tarfile.SYMTYPE, "../../outside"
            t.addfile(info)
    return out.getvalue()


PROGRAM = zipped({"Release/run.exe": b"program", "Release/spare.exe": b"not wanted"})
MODEL = b"model" * 200_000
DATA = tarred({"kit/data/a.txt": b"a", "kit/data/b/c.txt": b"c", "kit/README": b"not wanted"})
WANTED = {"run.exe": b"program", "model.bin": MODEL, "data/a.txt": b"a", "data/b/c.txt": b"c"}


def digest(files: dict[str, bytes]) -> str:
    whole = hashlib.sha256()
    for name in sorted(files):
        whole.update(f"{name}\0{hashlib.sha256(files[name]).hexdigest()}\n".encode())
    return whole.hexdigest()


def pinned(address: str, body: bytes, kind: Any, keep: tuple[str, ...], root: str = "") -> Download:
    return Download(address, hashlib.sha256(body).hexdigest(), len(body), kind, keep, root)


PACK = Package(
    downloads=(
        pinned("https://a.example/p.zip", PROGRAM, "zip", ("run.exe",), "Release"),
        pinned("https://a.example/m.bin", MODEL, "file", ("model.bin",)),
        pinned("https://a.example/d.tar.bz2", DATA, "tar.bz2", ("data",), "kit"),
    ),
    program="run.exe",
    tree=digest(WANTED),
    unpacked=sum(map(len, WANTED.values())),
)


class Shop:
    """An installer over a throwaway folder, whose addresses answer from `bodies`."""

    def __init__(self, root: Path) -> None:
        self.root = root
        self.bodies = {"https://a.example/p.zip": PROGRAM, "https://a.example/m.bin": MODEL}
        self.bodies["https://a.example/d.tar.bz2"] = DATA
        self.fetched: list[str] = []
        self.pack = PACK
        self.code = 0
        self.tried = 0
        self.gate: threading.Event | None = None  # held closed, a download stands still after one piece
        self.reached = threading.Event()
        self.seen: list[int] = []
        children = Children()
        children.run = self._run  # type: ignore[method-assign]
        self.installer = install.Installer(
            root, children, self._changed, fetch=self._fetch, package_of=lambda side: self.pack
        )

    def _run(self, side: Any, argv: list[str], cwd: Path, timeout_s: float) -> Done:
        assert Path(argv[0]).read_bytes() == b"program" and argv[1:] == ["--help"]
        self.tried += 1
        return Done(self.code, b"")

    def _changed(self) -> None:
        self.seen.append(self.side().get("progress", -1))

    @contextmanager
    def _fetch(self, url: str) -> Iterator[IO[bytes]]:
        self.fetched.append(url)
        shop, body = self, io.BytesIO(self.bodies[url])

        class Slow(io.RawIOBase):
            def read(self, n: int = -1) -> bytes:
                if shop.gate is not None and body.tell():
                    shop.reached.set()
                    shop.gate.wait(10)
                return body.read(n)

        yield Slow()  # type: ignore[misc]

    def side(self, side: VoiceDirection = "hear") -> Any:
        return self.installer.side(side)

    def start(self) -> None:
        self.installer.start("hear", self.pack.size_mb)

    def finish(self) -> Any:
        end = time.monotonic() + 10
        while self.side()["state"] == "installing" and time.monotonic() < end:
            time.sleep(0.01)
        return self.side()

    def left(self) -> list[str]:
        return sorted(p.name for p in self.root.iterdir()) if self.root.exists() else []


@pytest.fixture
def shop(tmp_path: Path) -> Shop:
    return Shop(tmp_path / "voice")


def test_a_download_ends_whole_and_checked(shop: Shop) -> None:
    assert shop.side() == {"engine": "on_device", "state": "absent", "size_mb": PACK.size_mb}
    assert not shop.fetched  # looking downloads nothing
    shop.start()
    assert shop.finish() == {"engine": "on_device", "state": "ready"}
    files = {
        p.relative_to(shop.root / "hear").as_posix(): p.read_bytes()
        for p in (shop.root / "hear").rglob("*")
        if p.is_file()
    }
    assert files == WANTED and shop.left() == ["hear"]
    percents = [p for p in shop.seen if p >= 0]
    assert percents == sorted(percents) and percents[-1] == 99
    fetched = len(shop.fetched)
    shop.start()  # whole already: nothing is fetched again
    assert len(shop.fetched) == fetched


def test_a_size_other_than_the_one_shown_fetches_nothing(shop: Shop) -> None:
    for size in (PACK.size_mb + 1, 0, -1, None, str(PACK.size_mb), float(PACK.size_mb), True):
        with pytest.raises(ApiError) as refused:
            shop.installer.start("hear", size)
        assert refused.value.error == "bad_request" and f"{PACK.size_mb} MB" in refused.value.reason
    assert not shop.fetched and shop.side()["state"] == "absent" and not shop.left()


@pytest.mark.parametrize(
    ("body", "says"),
    [(MODEL[:-1], "cut short"), (MODEL + b"x", "not the one"), (b"other" * 200_000, "not the one")],
    ids=["short", "long", "other"],
)
def test_a_file_that_is_not_the_pinned_one_is_not_used(shop: Shop, body: bytes, says: str) -> None:
    shop.bodies["https://a.example/m.bin"] = body
    shop.start()
    side = shop.finish()
    assert side["state"] == "absent" and says in side["reason"] and side["size_mb"] == PACK.size_mb
    assert not shop.left()
    shop.bodies["https://a.example/m.bin"] = MODEL
    shop.start()
    assert shop.finish()["state"] == "ready"


def test_a_cancel_leaves_nothing(shop: Shop) -> None:
    shop.gate = threading.Event()
    shop.start()
    assert shop.reached.wait(10) and shop.side()["state"] == "installing"
    threading.Timer(0.1, shop.gate.set).start()
    shop.installer.cancel_or_remove("hear")
    assert shop.side() == {"engine": "on_device", "state": "absent", "size_mb": PACK.size_mb}
    assert not shop.left() and not (shop.root / "hear").exists()


@pytest.mark.parametrize(
    ("name", "link"),
    [
        ("../evil.txt", ""),
        ("kit/data/../../../evil.txt", ""),
        ("/evil.txt", ""),
        ("C:/evil.txt", ""),
        ("kit/data/a.txt:stream", ""),
        ("kit\\..\\evil.txt", ""),
        ("kit/data/fine.txt", "kit/data/link"),
    ],
)
def test_an_archive_cannot_write_outside_its_folder(shop: Shop, tmp_path: Path, name: str, link: str) -> None:
    body = tarred({name: b"evil"}, link)
    bad = pinned("https://a.example/d.tar.bz2", body, "tar.bz2", ("data",), "kit")
    shop.pack = Package((*PACK.downloads[:2], bad), PACK.program, PACK.tree, PACK.unpacked + 100)
    shop.bodies["https://a.example/d.tar.bz2"] = body
    shop.start()
    side = shop.finish()
    assert side["state"] == "absent" and "was not unpacked" in side["reason"]
    assert not shop.left() and not list(tmp_path.rglob("evil*"))


def test_more_than_expected_or_other_files_are_not_used(shop: Shop) -> None:
    for tree, unpacked in ((PACK.tree, PACK.unpacked - 1), ("0" * 64, PACK.unpacked)):
        shop.pack = Package(PACK.downloads, PACK.program, tree, unpacked)
        shop.start()
        assert shop.finish()["state"] == "absent" and not shop.left()
    assert not shop.tried  # a program that is not the pinned one is never started


def test_a_program_that_does_not_start_is_not_ready(shop: Shop) -> None:
    shop.code = 3
    shop.start()
    side = shop.finish()
    assert side["state"] == "absent" and "Visual C++" in side["reason"] and not shop.left()


@pytest.mark.parametrize("change", ["edit", "add", "remove"])
def test_ready_is_read_from_the_files(shop: Shop, change: str) -> None:
    shop.start()
    assert shop.finish()["state"] == "ready"
    tried = shop.tried
    shop.side()
    assert shop.tried == tried + 0  # nothing moved: the last look stands
    if change == "edit":
        (shop.root / "hear" / "data" / "a.txt").write_bytes(b"b")
    elif change == "add":
        (shop.root / "hear" / "more.dll").write_bytes(b"x")
    else:
        (shop.root / "hear" / "model.bin").unlink()
    side = shop.side()
    assert side["state"] == "broken" and side["size_mb"] == PACK.size_mb and side["reason"] == install.CHANGED
    shop.start()  # and downloading again mends it
    assert shop.finish()["state"] == "ready" and shop.left() == ["hear"]


def test_removing_takes_the_files_away(shop: Shop) -> None:
    shop.start()
    shop.finish()
    shop.installer.cancel_or_remove("hear")
    assert shop.side()["state"] == "absent" and not shop.left()


def test_what_an_ended_daemon_left_is_swept(shop: Shop) -> None:
    shop.start()
    shop.finish()
    for name in ("tmp/v1", "new-hear-x/files", "old-hear-y", "codex-z"):
        (shop.root / name).mkdir(parents=True)
        (shop.root / name / "in.wav").write_bytes(b"x")
    shop.installer.sweep()
    assert shop.left() == ["hear"] and shop.side()["state"] == "ready"


def test_a_full_disk_is_told_before_anything_is_fetched(shop: Shop, monkeypatch: pytest.MonkeyPatch) -> None:
    class Usage:
        free = 10 * MIB

    monkeypatch.setattr(install.shutil, "disk_usage", lambda _: Usage)
    with pytest.raises(ApiError, match="not enough room"):
        shop.start()
    assert not shop.fetched


def test_only_https_is_opened_or_followed() -> None:
    with pytest.raises(install.InstallFailure), install.fetch_https("http://a.example/x"):
        pass
    follow: Callable[..., Any] = install._HttpsOnly().redirect_request
    with pytest.raises(install.InstallFailure):
        follow(None, None, 302, "", {}, "http://a.example/x")


def test_every_pin_is_https_and_whole() -> None:
    packs = [manifest._WHISPER, *manifest._KOKORO.values()]
    for pack in packs:
        assert len(pack.tree) == 64 and pack.unpacked > pack.size / 2 and pack.size_mb > 100
        for d in pack.downloads:
            assert d.url.startswith("https://") and len(d.sha256) == 64 and d.size > 0 and d.keep


def test_the_routes_ask_for_the_size_and_a_side(client: TestClient, daemon: Daemon) -> None:
    assert client.post("/voice/install", json={"side": "both", "size_mb": 1}).status_code == 400
    assert client.delete("/voice/install").status_code == 400
    # This daemon keeps nothing on the disk, so it has nowhere to put one.
    refused = client.post("/voice/install", json={"side": "hear", "size_mb": 149})
    assert refused.status_code == 503 and refused.json()["reason"]


def test_the_route_refuses_another_size(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    from athena.server import create_app

    daemon = Daemon.open(tmp_path)
    installer = daemon.voice.installer
    monkeypatch.setattr(installer, "_package_of", lambda side: PACK)
    monkeypatch.setattr(installer, "_fetch", lambda url: pytest.fail("nothing may be fetched"))
    http = TestClient(create_app(daemon, token="t"), headers={"Authorization": "Bearer t"})
    http.post("/settings/voice", json={"hear": "on_device"})
    shown = http.get("/voice").json()["hear"]["size_mb"]
    refused = http.post("/voice/install", json={"side": "hear", "size_mb": shown + 5})
    assert refused.status_code == 400 and refused.json()["error"] == "bad_request"
    assert http.post("/voice/install", json={"side": "hear"}).status_code == 400
    daemon.store.close()
