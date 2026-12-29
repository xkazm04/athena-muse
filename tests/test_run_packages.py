"""When a second setup may be left out (`athena.runs.packages`)."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from athena.runs import packages


def _node(at: Path, **named: object) -> None:
    at.mkdir(parents=True, exist_ok=True)
    (at / "package.json").write_text(json.dumps(named), encoding="utf-8")


@pytest.mark.parametrize(
    "command",
    [
        "npm ci",
        "npm ci --no-audit --no-fund",
        "npm --prefix tools/one ci --no-audit",
        "npm install",
        "pnpm install --frozen-lockfile",
        "yarn",
        "yarn install --immutable",
        "uv sync --frozen",
        "uv sync --extra=dev",
    ],
)
def test_an_install_alone_is_known(tmp_path: Path, command: str) -> None:
    _node(tmp_path, scripts={"build": "tsc"})
    _node(tmp_path / "tools" / "one")
    (tmp_path / "pyproject.toml").write_text("[project]\nname = 'x'\n", encoding="utf-8")
    assert packages.only_installs([command], tmp_path)


@pytest.mark.parametrize(
    "command",
    [
        "npm run build",
        "npm ci && npm run build",
        "npm ci; make",
        "npm ci > log.txt",
        "npm --prefix ../other ci",
        "npm --prefix gone ci",
        "make",
        "uv run python setup_data.py",
        "",
    ],
)
def test_anything_else_is_run_again(tmp_path: Path, command: str) -> None:
    _node(tmp_path)
    assert not packages.only_installs([command], tmp_path)


def test_a_project_with_steps_of_its_own_is_run_again(tmp_path: Path) -> None:
    for more in ({"scripts": {"postinstall": "node gen.js"}}, {"workspaces": ["a"]}, {"scripts": ["odd"]}):
        _node(tmp_path, **more)
        assert packages.only_installs(["npm ci"], tmp_path) is (more == {"scripts": ["odd"]})
    _node(tmp_path)
    (tmp_path / "pnpm-workspace.yaml").touch()
    assert not packages.only_installs(["pnpm install"], tmp_path)
    (tmp_path / "pyproject.toml").write_text("[tool.hatch.build.hooks.custom]\n", encoding="utf-8")
    assert not packages.only_installs(["uv sync"], tmp_path)


def test_what_names_the_packages() -> None:
    for path in (
        "package.json",
        "a/b/package-lock.json",
        "requirements-dev.txt",
        "patches/next.patch",
        "uv.lock",
    ):
        assert packages.named_in(["src/a.ts", path]), path
    assert not packages.named_in(["src/package.ts", "docs/uv.md", "src/patches.ts"])


def test_no_setup_at_all_has_nothing_to_run_again(tmp_path: Path) -> None:
    assert packages.only_installs([], tmp_path)


def test_only_what_npm_and_yarn_install_can_be_copied(tmp_path: Path) -> None:
    _node(tmp_path, dependencies={"next": "16"})
    (tmp_path / "pyproject.toml").write_text("[project]\nname = 'x'\n", encoding="utf-8")
    assert packages.can_move(["npm ci --no-audit"], tmp_path) and packages.can_move(["yarn"], tmp_path)
    for setup in ([], ["pnpm install"], ["uv sync"], ["npm ci", "uv sync"], ["npm run build"]):
        assert not packages.can_move(setup, tmp_path), setup
    _node(tmp_path, dependencies={"own": "file:tools/own"})
    assert not packages.can_move(["npm ci"], tmp_path)
