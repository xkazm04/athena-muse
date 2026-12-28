"""What is typed under a page and what is entered on it: whether she asks first, what becomes of a sentence,
what is carried on, and that every step can be taken back."""

from __future__ import annotations

from starlette.testclient import TestClient

from athena.app import Daemon
from fill_kit import made
from pages_kit import project


def test_each_page_remembers_whether_she_asks_first(client: TestClient, daemon: Daemon) -> None:
    one, other = made(daemon), made(daemon)
    assert "change_mode" not in client.get(f"/spaces/{one}/page").json()
    asked = client.post(f"/spaces/{one}/page/mode", json={"change_mode": "ask"}).json()
    assert asked["change_mode"] == "ask"
    assert client.get(f"/spaces/{one}/page").json()["change_mode"] == "ask"
    assert "change_mode" not in client.get(f"/spaces/{other}/page").json()
    assert "change_mode" not in client.post(f"/spaces/{one}/page/mode", json={"change_mode": "do"}).json()
    assert client.post(f"/spaces/{one}/page/mode", json={"change_mode": "never"}).status_code == 400
    assert client.post(f"/spaces/{project(daemon)}/page/mode", json={"change_mode": "ask"}).status_code == 404
