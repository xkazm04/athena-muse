"""One project file's bytes (ADR 0098): what a build-up's material names, served as it was kept.

The route finds the file by its id in that project and reads it from the store's own path, so a caller
never names a path; another project's file, an unknown id and a file whose bytes are gone are each
`unknown_ref`. Its media type is the one kept, which knows `.webp` even where the platform's table
does not.
"""

from __future__ import annotations

from pathlib import Path

from starlette.testclient import TestClient

from athena.app import Daemon
from athena.contracts import ROUTES
from athena.server import create_app

TOKEN = "t"
WEBP = b"RIFF\x1a\x00\x00\x00WEBPVP8 simulated frame"


def _client(daemon: Daemon) -> TestClient:
    return TestClient(create_app(daemon, token=TOKEN), headers={"Authorization": f"Bearer {TOKEN}"})


def _kept(daemon: Daemon, space: str, name: str, data: bytes) -> str:
    source = daemon.files.incoming(space) / name
    source.write_bytes(data)
    return daemon.files.ingest(space, source, name, "person")["id"]


def test_a_projects_file_comes_back_as_its_bytes_with_its_media_type(tmp_path: Path) -> None:
    daemon = Daemon.open(tmp_path)
    try:
        client = _client(daemon)
        space = daemon.spaces.create({"name": "Eldervale (simulated)", "brief": ""})["id"]
        file_id = _kept(daemon, space, "grovekeeper-simulated.webp", WEBP)
        got = client.get(ROUTES["space_file"].format(id=space, file_id=file_id))
        assert got.status_code == 200
        assert got.content == WEBP
        assert got.headers["content-type"] == "image/webp"
        assert got.headers["x-content-type-options"] == "nosniff"
        listed = client.get(ROUTES["space_files"].format(id=space)).json()["files"]
        assert [(f["id"], f["name"], f["mime"]) for f in listed] == [
            (file_id, "grovekeeper-simulated.webp", "image/webp")
        ]
    finally:
        daemon.store.close()


def test_a_file_is_found_only_in_its_own_project_and_only_while_its_bytes_are_kept(tmp_path: Path) -> None:
    daemon = Daemon.open(tmp_path)
    try:
        client = _client(daemon)
        mine = daemon.spaces.create({"name": "Mine (simulated)", "brief": ""})["id"]
        other = daemon.spaces.create({"name": "Other (simulated)", "brief": ""})["id"]
        file_id = _kept(daemon, mine, "plan-simulated.svg", b"<svg xmlns='http://www.w3.org/2000/svg'/>")
        for space, wanted in ((other, file_id), (mine, "fil_nothere"), ("spc_nothere", file_id)):
            refused = client.get(ROUTES["space_file"].format(id=space, file_id=wanted))
            assert refused.status_code == 404 and refused.json()["error"] == "unknown_ref", (space, wanted)
        daemon.files.path(daemon.files.get(mine, file_id)).unlink()
        gone = client.get(ROUTES["space_file"].format(id=mine, file_id=file_id))
        assert gone.status_code == 404 and gone.json()["error"] == "unknown_ref"
    finally:
        daemon.store.close()
