"""Adopting a folder and steering it (LIFECYCLE.md, 6): nothing is written inside the folder, no file
that holds secrets is read, the onboarding ends in a roadmap with the consent only the person gives, and
the person's order of that roadmap holds."""

from __future__ import annotations

import contextlib
import hashlib
import json
import os
import re
import shutil
import subprocess
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.buildup import adopt, session
from athena.contracts import ASK_TEXT_MAX, AdoptAnswer, BuildUp, BuildUpSigned, Roadmap
from athena.engine import EngineError
from athena.openwork import facts, first, reader
from athena.openwork import store as roadmaps
from athena.server import create_app
from shape_kit import conforms

SENTINEL = "PLANTED-value-nobody-may-read-7731"

README = """# Shop

A small web shop for one family business, run from their own computer.

- **Take an order**: a customer fills a basket and pays on delivery.
- **Print the packing slip**: one page per order.
- **Count the stock**: what is left on the shelf, after every order.

## Open

- Refunds are not handled yet.
"""
AGENTS = """# Rules

## What this is

The shop. Keep it small.

## Commands

```sh
npm test
npm run lint
```
"""
PACKAGE = {"name": "shop", "description": "The family shop", "scripts": {"test": "node test.js"}}


def _git(folder: Path, *args: str) -> str:
    env = {
        **os.environ,
        "GIT_CONFIG_GLOBAL": os.devnull,
        "GIT_CONFIG_NOSYSTEM": "1",
        "GIT_AUTHOR_NAME": "t",
        "GIT_AUTHOR_EMAIL": "t@example.invalid",
        "GIT_COMMITTER_NAME": "t",
        "GIT_COMMITTER_EMAIL": "t@example.invalid",
    }
    done = subprocess.run(["git", "-C", str(folder), *args], capture_output=True, env=env, check=True)
    return done.stdout.decode("utf-8")


@pytest.fixture
def repo(tmp_path: Path) -> Path:
    if shutil.which("git") is None:
        pytest.skip("git is not installed")
    root = tmp_path / "shop"
    (root / "docs").mkdir(parents=True)
    (root / "README.md").write_text(README, encoding="utf-8")
    (root / "AGENTS.md").write_text(AGENTS, encoding="utf-8", newline="\r\n")  # as Windows writes it
    (root / "package.json").write_text(json.dumps(PACKAGE), encoding="utf-8")
    (root / ".gitignore").write_text(".env\nsecrets/\ncredentials.json\n", encoding="utf-8")
    _git(root, "init", "-q")
    _git(root, "add", "-A")
    _git(root, "commit", "-q", "-m", "feat: take an order")
    (root / ".env").write_text(f"SHOP_PASSWORD={SENTINEL}\n", encoding="utf-8")
    (root / "credentials.json").write_text(json.dumps({"token": SENTINEL}), encoding="utf-8")
    (root / "secrets").mkdir()
    (root / "secrets" / "README.md").write_text(SENTINEL, encoding="utf-8")
    return root


@pytest.fixture(autouse=True)
def _agents(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(facts, "installed_agents", lambda: ["claude_code"])


@pytest.fixture
def home(tmp_path: Path) -> Iterator[tuple[Daemon, TestClient]]:
    daemon = Daemon.open(tmp_path / "data")
    client = TestClient(create_app(daemon, token="t"), headers={"Authorization": "Bearer t"})
    yield daemon, client
    daemon.store.close()


def _snapshot(root: Path) -> dict[str, tuple[str, int]]:
    """Every file under the folder, `.git` included: its bytes and when it was last written."""
    return {
        p.relative_to(root).as_posix(): (hashlib.sha256(p.read_bytes()).hexdigest(), p.stat().st_mtime_ns)
        for p in sorted(root.rglob("*"))
        if p.is_file()
    }


def _say(client: TestClient, buildup_id: str, body: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    answered = client.post(f"/buildups/{buildup_id}/say", json=body or {})
    assert answered.status_code == 200, answered.text
    return [json.loads(line) for line in answered.text.splitlines() if line]


def _start(client: TestClient, root: Path) -> tuple[str, str, dict[str, Any]]:
    """Adopts `root` and has her read it: the project, the build-up's id and the build-up."""
    made = client.post("/adopt", json={"path": str(root)})
    assert made.status_code == 201, made.text
    conforms(made.json(), AdoptAnswer)
    buildup_id = made.json()["buildup_id"]
    events = _say(client, buildup_id)
    assert [e["type"] for e in events if e["type"] != "text"] == ["start", "buildup", "done"]
    return made.json()["space_id"], buildup_id, events[-2]["buildup"]


def _answer(client: TestClient, buildup_id: str, question: str, *values: str) -> dict[str, Any]:
    done = client.put(f"/buildups/{buildup_id}/answers/{question}", json={"values": list(values)})
    assert done.status_code == 200, done.text
    return done.json()


def _agree(client: TestClient, buildup_id: str) -> None:
    """The person turns unsandboxed runs on; the question is asked once the containment is none."""
    _answer(client, buildup_id, "containment", "none")
    _answer(client, buildup_id, "consent", "agree")


def _sign(client: TestClient, buildup_id: str) -> dict[str, Any]:
    rest = client.post(f"/buildups/{buildup_id}/decide-rest")
    assert rest.status_code == 200, rest.text
    signed = client.post(f"/buildups/{buildup_id}/sign", json={"rev": rest.json()["rev"]})
    assert signed.status_code == 200, signed.text
    return signed.json()


def test_adopting_writes_nothing_inside_the_folder(home: tuple[Daemon, TestClient], repo: Path) -> None:
    _, client = home
    status = _git(repo, "status", "--porcelain", "--ignored")
    before = _snapshot(repo)
    space_id, buildup_id, _ = _start(client, repo)
    _agree(client, buildup_id)
    _sign(client, buildup_id)
    client.post(f"/spaces/{space_id}/roadmap", json={"autonomy": "picks"})
    assert _snapshot(repo) == before
    assert _git(repo, "status", "--porcelain", "--ignored") == status


def test_a_file_that_holds_secrets_is_never_read(
    home: tuple[Daemon, TestClient], repo: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    daemon, client = home
    # a link with an allowed name onto the planted file; making one needs a right this account may lack
    with contextlib.suppress(OSError):
        (repo / "CLAUDE.md").symlink_to(repo / ".env")
    opened: list[Path] = []
    real = reader._read

    def watched(path: Path, limit: int) -> tuple[str, bool] | None:
        opened.append(path)
        return real(path, limit)

    monkeypatch.setattr(reader, "_read", watched)
    space_id, buildup_id, built = _start(client, repo)
    _sign(client, buildup_id)
    assert {p.name for p in opened} == {"README.md", "AGENTS.md", "package.json"}
    everything = json.dumps(built) + json.dumps(client.get(f"/spaces/{space_id}/roadmap").json())
    for table in ("buildups", "open_projects", "spaces", "workspaces"):
        everything += str([tuple(r) for r in daemon.store.query(f"SELECT * FROM {table}")])
    assert SENTINEL not in everything


def test_a_link_out_of_the_folder_or_onto_a_secret_is_not_followed(tmp_path: Path) -> None:
    root = tmp_path / "in"
    root.mkdir()
    (root / ".env").write_text("x", encoding="utf-8")
    (tmp_path / "outside.md").write_text("x", encoding="utf-8")
    assert reader.safe_file(root.resolve(), root / ".env") is None
    assert reader.safe_file(root.resolve(), root / ".." / "outside.md") is None


def test_the_planning_documents_a_repository_points_at_are_read_and_their_open_items_kept(
    tmp_path: Path,
) -> None:
    root = tmp_path / "shop"
    (root / "docs" / "concepts").mkdir(parents=True)
    (root / "README.md").write_text(
        "# Shop\n\nA small web shop for one family business.\n", encoding="utf-8", newline="\n"
    )
    (root / "AGENTS.md").write_text(
        "# Rules\n\nWhat is next: [the backlog](docs/BACKLOG.md).\n", encoding="utf-8", newline="\n"
    )
    (root / "docs" / "README.md").write_text(
        "# Docs\n\n- [Guide](guide.md)\n- [Plans and budgets](usage.md)\n- [Port plan](concepts/PORT.md)\n"
        "- [Outside plan](../../plan.md)\n",
        encoding="utf-8",
        newline="\n",
    )
    (root / "docs" / "guide.md").write_text(f"{SENTINEL}\n", encoding="utf-8", newline="\n")
    (root / "docs" / "usage.md").write_text(f"{SENTINEL}\n", encoding="utf-8", newline="\n")
    (root / "docs" / "BACKLOG.md").write_text(
        "# Backlog\n\n- Refunds\n- [x] Slips\n", encoding="utf-8", newline="\n"
    )
    port = "# Port\n\n[LIFECYCLE.md](LIFECYCLE.md) and [the keys plan](secrets-plan.md).\n\n"
    port += "**Open for the owner**\n\n- An unsandboxed run has the person's rights\n\n## Done\n\n- Waves\n"
    (root / "docs" / "concepts" / "PORT.md").write_text(port, encoding="utf-8", newline="\n")
    (root / "docs" / "concepts" / "LIFECYCLE.md").write_text(
        "# Need lifecycle\n\n## Not in this round\n\n- Several computers\n", encoding="utf-8"
    )
    (root / "docs" / "concepts" / "secrets-plan.md").write_text(SENTINEL, encoding="utf-8", newline="\n")
    (tmp_path / "plan.md").write_text(SENTINEL, encoding="utf-8", newline="\n")
    repo = reader.read(root.resolve(), reader.Limits(file_bytes=24 * 1024, total_bytes=96 * 1024, commits=0))
    assert [d.path for d in repo.of("plan")] == [
        "docs/BACKLOG.md",
        "docs/concepts/PORT.md",
        "docs/concepts/LIFECYCLE.md",
    ]
    assert all(SENTINEL not in d.text for d in repo.docs)
    found = [o["text"] for o in facts.open_items(repo)]
    assert "Refunds" in found and "Several computers" in found
    assert (
        "An unsandboxed run has the person's rights" in found
        and "Slips" not in found
        and "Waves" not in found
    )
    # within the same limits: a total used up leaves them unread, and says so
    used = sum(len(d.text.encode("utf-8")) for d in repo.docs if d.kind != "plan")
    tight = reader.read(root.resolve(), reader.Limits(file_bytes=24 * 1024, total_bytes=used, commits=0))
    assert tight.of("plan") == [] and tight.skipped == ["docs/BACKLOG.md", "docs/concepts/PORT.md"]


def test_what_looks_like_a_key_is_held_back() -> None:
    text = f'api_key = "{SENTINEL}"\nurl: https://me:{SENTINEL}@example.invalid/x\nghp_{"a" * 36}'
    held = reader.redact(text)
    assert SENTINEL not in held and "ghp_" not in held and reader.HELD_BACK in held


@pytest.mark.parametrize(
    ("line", "secret"),
    [
        ('curl -H "Authorization: Bearer 9f8e7d6c5b4a39281706"', "9f8e7d6c5b4a39281706"),
        ("Authorization: Basic bm90OmFyZWFsb25l", "bm90OmFyZWFsb25l"),
        ("send `Bearer 0000aaaa1111bbbb` with it", "0000aaaa1111bbbb"),
        ("REDIS_URL=redis://:NotARealOne1@db.local:6379", "NotARealOne1"),
        ("STRIPE_KEY=sk_" + "live_" + "notarealkey12345", "notarealkey12345"),
        ("hook: whsec_" + "notarealsecret1234", "notarealsecret1234"),
        ('password: "correct horse battery staple"', "horse"),
        ("DB_PASS=hunter2hunter2", "hunter2hunter2"),
        ("MYSQL_PWD: hunter2hunter2", "hunter2hunter2"),
    ],
)
def test_a_key_or_password_in_a_readable_file_is_held_back(line: str, secret: str) -> None:
    held = reader.redact(line)
    assert secret not in held and reader.HELD_BACK in held


@pytest.mark.parametrize(
    "line",
    [
        "compass: northwest",
        "bypass: disabled",
        "The API uses Bearer authentication and Basic authorization.",
        "password: ${DB_PASSWORD}",
        'token = "<your token here>"',
        "see https://example.com/a:b and mail team@example.com",
    ],
)
def test_words_that_only_look_near_a_secret_stay(line: str) -> None:
    assert reader.redact(line) == line


def test_the_onboarding_asks_one_thing_at_a_time_each_answered_from_the_folder(
    home: tuple[Daemon, TestClient], repo: Path
) -> None:
    _, client = home
    built = _start(client, repo)[2]
    conforms(built, BuildUp)
    questions = {q["id"]: q for q in built["plan"]["questions"]}
    assert list(questions) == [
        "purpose",
        "features",
        "approach",
        "checks",
        "autonomy",
        "agents",
        "containment",
        "consent",
    ]
    assert built["current"] == "purpose" and built["simulated"] is True
    assert "small web shop" in questions["purpose"]["options"][0]["label"]
    features = [o["label"] for o in questions["features"]["options"]]
    assert features == ["Take an order", "Print the packing slip", "Count the stock"]
    assert [o["label"] for o in questions["checks"]["options"]][:2] == ["npm test", "npm run lint"]
    assert questions["agents"]["suggest"] == ["claude_code"]
    assert questions["consent"]["suggest"] == ["not_yet"]
    assert "run as you" in questions["consent"]["ask"] and "your files" in questions["consent"]["ask"]


def test_signing_makes_the_project_open_with_a_roadmap_and_the_consent_recorded(
    home: tuple[Daemon, TestClient], repo: Path
) -> None:
    daemon, client = home
    space_id, buildup_id, _ = _start(client, repo)
    assert daemon.spaces.get(space_id).get("life") is None  # not open until signed
    _agree(client, buildup_id)
    signed = _sign(client, buildup_id)
    conforms(signed, BuildUpSigned)
    assert signed["space"]["life"] == "open" and signed["space"]["name"] == "shop"
    assert signed["workspace"]["develop"]["path"] == "grow"
    plan = client.get(f"/spaces/{space_id}/roadmap").json()
    conforms(plan, Roadmap)
    assert plan["unsandboxed_agreed"] is True and plan["containment"] == "none"
    assert plan["autonomy"] == "approves" and plan["agents"] == ["claude_code"]
    assert plan["checks"] == ["npm test", "npm run lint"] and plan["simulated"] is True
    titles = [p["title"] for p in plan["priorities"]]
    assert titles == [
        "Take an order",
        "Print the packing slip",
        "Count the stock",
        "Listed as open in its own documents",
    ]
    assert plan["goals"] and all(g["done_when"] and g["status"] == "proposed" for g in plan["goals"])
    assert any("Refunds" in g["title"] for g in plan["goals"])
    assert roadmaps.folder_of(daemon, space_id) == repo.resolve()
    assert daemon.data_dir is not None
    written = (daemon.data_dir / "spaces" / space_id / "roadmap.md").read_text(encoding="utf-8")
    assert "Take an order" in written and "Done when:" in written


def _locked(root: Path, *paths: str) -> None:
    """Adds lockfiles to the folder and commits them."""
    for path in paths:
        (root / path).parent.mkdir(parents=True, exist_ok=True)
        (root / path).write_text("{}\n", encoding="utf-8")
    _git(root, "add", "-A", *paths)
    _git(root, "commit", "-q", "-m", "chore: lockfiles")


def test_setup_is_read_from_the_lockfiles_git_tracks(home: tuple[Daemon, TestClient], repo: Path) -> None:
    daemon, _ = home
    _locked(
        repo,
        "uv.lock",
        "package-lock.json",
        "pnpm-lock.yaml",  # the same folder as npm's: pnpm's is taken
        "apps/web/package-lock.json",
        "api/uv.lock",
        "tests/fixtures/package-lock.json",  # a fixture's, not the project's
        "a b/uv.lock",  # a folder whose name a command line would split
        "apps/web/deep/pnpm-lock.yaml",
    )
    (repo / "tool").mkdir()
    (repo / "tool" / "uv.lock").write_text("", encoding="utf-8")  # not tracked: a run's copy has none
    found = facts.derive(reader.read(repo.resolve(), adopt.limits(daemon)))
    assert found["setup"] == [
        {"command": "pnpm install --frozen-lockfile", "source": "pnpm-lock.yaml"},
        {"command": "uv sync", "source": "uv.lock"},
        {"command": "uv sync --directory api", "source": "api/uv.lock"},
        {"command": "npm ci --prefix apps/web", "source": "apps/web/package-lock.json"},
    ]


def test_setup_is_asked_signed_whole_and_kept(home: tuple[Daemon, TestClient], repo: Path) -> None:
    daemon, client = home
    _locked(repo, "package-lock.json")
    space_id, buildup_id, built = _start(client, repo)
    asked = [q["id"] for q in built["plan"]["questions"]]
    assert asked.index("setup") == asked.index("checks") - 1
    question = built["plan"]["questions"][asked.index("setup")]
    assert question["suggest"] == ["s1"]
    assert [(o["value"], o["label"], o.get("detail")) for o in question["options"]] == [
        ("s1", "npm ci", "package-lock.json"),
        ("none", "Nothing: the copy is used as it is", None),
    ]
    built = _say(client, buildup_id, {"question": "setup", "text": "npm run build, please"})[-2]["buildup"]
    _agree(client, buildup_id)
    ready = client.post(f"/buildups/{buildup_id}/decide-rest").json()
    # the person's words are the command, comma and all: nothing reads them into something else
    assert ready["signature"]["setup"] == ["npm ci", "npm run build, please"]
    conforms(ready, BuildUp)
    _sign(client, buildup_id)
    plan = client.get(f"/spaces/{space_id}/roadmap").json()
    conforms(plan, Roadmap)
    assert plan["setup"] == ["npm ci", "npm run build, please"]
    assert "- Setup, before each run:\n  - `npm ci`" in roadmaps.readable_path(
        daemon.data_dir, space_id
    ).read_text(encoding="utf-8")  # type: ignore[union-attr]


def test_a_folder_with_no_lockfile_is_not_asked_about_setup(
    home: tuple[Daemon, TestClient], repo: Path
) -> None:
    _, client = home
    space_id, buildup_id, built = _start(client, repo)
    assert "setup" not in [q["id"] for q in built["plan"]["questions"]]
    _agree(client, buildup_id)
    signed = _sign(client, buildup_id)
    assert signed["buildup"]["signature"]["setup"] == []
    assert client.get(f"/spaces/{space_id}/roadmap").json()["setup"] == []


def test_the_person_changes_the_setup(home: tuple[Daemon, TestClient], repo: Path) -> None:
    daemon, client = home
    space_id, buildup_id, _ = _start(client, repo)
    _agree(client, buildup_id)
    _sign(client, buildup_id)
    url = f"/spaces/{space_id}/roadmap"
    changed = client.post(url, json={"setup": [" uv sync ", "uv sync"]})
    assert changed.status_code == 200 and changed.json()["setup"] == ["uv sync"]
    assert changed.json()["checks"] == ["npm test", "npm run lint"]
    assert client.post(url, json={"checks": []}).json()["setup"] == ["uv sync"]  # omitted: it stays
    for bad in (["a\nb"], [""], [3], "uv sync"):
        assert client.post(url, json={"setup": bad}).status_code == 400
    # a roadmap kept before there was a setup reads as one with none
    daemon.store.run(
        "UPDATE open_projects SET body = json_remove(body, '$.setup') WHERE space_id = ?", (space_id,)
    )
    assert client.get(url).json()["setup"] == []


def test_one_file_and_one_commit_are_counted_as_one(home: tuple[Daemon, TestClient], tmp_path: Path) -> None:
    _, client = home
    root = tmp_path / "small"
    root.mkdir()
    (root / "README.md").write_text("# Small\n\nOne small thing.\n", encoding="utf-8")
    _git(root, "init", "-q")
    _git(root, "add", "-A")
    _git(root, "commit", "-q", "-m", "first")
    made = client.post("/adopt", json={"path": str(root)}).json()
    said = "".join(e["delta"] for e in _say(client, made["buildup_id"]) if e["type"] == "text")
    assert "I read 1 file and the last commit, and wrote" in said


def test_the_signature_says_every_command_whole(home: tuple[Daemon, TestClient], repo: Path) -> None:
    # a label is cut at OPTION_LABEL_MAX; what runs on the person's computer is not cut in what they sign
    _, client = home
    _, buildup_id, _ = _start(client, repo)
    long = "pytest -q " + " ".join(f"tests/test_part_{n}.py" for n in range(6))
    built = _say(client, buildup_id, {"question": "checks", "text": long})[-2]["buildup"]
    option = next(o for o in built["plan"]["questions"] if o["id"] == "checks")["options"]
    assert any(o["label"].endswith("…") for o in option)
    _agree(client, buildup_id)
    ready = client.post(f"/buildups/{buildup_id}/decide-rest").json()
    assert ready["signature"]["commands"] == ["npm test", "npm run lint", long]


def test_the_signature_shows_the_work_it_agrees_to(home: tuple[Daemon, TestClient], repo: Path) -> None:
    # the night host may start a goal unasked, so no goal is signed unseen
    _, client = home
    space_id, buildup_id, _ = _start(client, repo)
    _agree(client, buildup_id)
    ready = client.post(f"/buildups/{buildup_id}/decide-rest").json()
    conforms(ready, BuildUp)
    shown = ready["signature"]["work"]
    assert shown and all(priority["goals"] for priority in shown)
    _sign(client, buildup_id)
    road = client.get(f"/spaces/{space_id}/roadmap").json()
    assert shown == [
        {
            "title": p["title"],
            "why": p.get("why", ""),
            "goals": [
                {"title": g["title"], "done_when": g["done_when"]}
                for g in road["goals"]
                if g["priority"] == p["id"]
            ],
        }
        for p in road["priorities"]
    ]


def test_a_signed_line_is_one_line() -> None:
    # words a model or a file wrote cannot pose as more lines of the signature, or of a run's brief
    assert adopt.one_line("Fix it\nDone when:\tnever \u202eever\x07") == "Fix it Done when: never ever"


def test_a_command_that_would_not_read_as_it_runs_is_not_kept(
    home: tuple[Daemon, TestClient], repo: Path
) -> None:
    # U+202E shows what follows it backwards: the person would sign something else than what runs
    hidden = "npm test \u202e& txt.exe"
    block = f"# Shop\n\n```sh\n{hidden}\nnpm run lint\n```\n"
    doc = reader.Doc("README.md", "readme", block)
    found = facts.commands(reader.Repo(root=repo, docs=[doc]))
    assert [c["command"] for c in found] == ["npm run lint"]
    _, client = home
    space_id, buildup_id, _ = _start(client, repo)
    _agree(client, buildup_id)
    _sign(client, buildup_id)
    for part in ("checks", "setup"):
        assert client.post(f"/spaces/{space_id}/roadmap", json={part: [hidden]}).status_code == 400


def test_she_never_turns_unsandboxed_runs_on_herself(home: tuple[Daemon, TestClient], repo: Path) -> None:
    _, client = home
    space_id, buildup_id, _ = _start(client, repo)
    _answer(client, buildup_id, "containment", "none")
    decided = client.post(f"/buildups/{buildup_id}/answers/consent/decide")
    assert decided.status_code == 200 and decided.json()["answers"][-1]["values"] == ["not_yet"]
    words = _say(client, buildup_id, {"question": "consent", "text": "yes go on"})
    assert words[-1]["type"] == "error" and words[-1]["reason_code"]["code"] == "openwork.onboard.consent"
    signed = _sign(client, buildup_id)
    assert client.get(f"/spaces/{space_id}/roadmap").json()["unsandboxed_agreed"] is False
    assert "no run starts" in " ".join(signed["buildup"]["signature"]["checks"])


def test_the_consent_says_that_unsandboxed_code_is_the_person(
    home: tuple[Daemon, TestClient], repo: Path
) -> None:
    daemon, client = home
    space_id, buildup_id, built = _start(client, repo)
    ask = next(q for q in built["plan"]["questions"] if q["id"] == "consent")["ask"]
    assert "run as you" in ask and "approve their own merge" in ask and len(ask) <= ASK_TEXT_MAX
    _agree(client, buildup_id)
    signed = _sign(client, buildup_id)
    said = " ".join(signed["buildup"]["signature"]["checks"])
    assert "run as you" in said and "approving their own merge" in said
    kept = roadmaps.readable_path(daemon.data_dir, space_id)
    assert kept is not None and "approving its own merge" in kept.read_text(encoding="utf-8")


def test_a_yes_that_is_not_the_persons_own_is_no_consent() -> None:
    for source in ("athena", "assumed", "note", "memory"):
        assert not adopt.agreed_unsandboxed([{"question": "consent", "values": ["agree"], "source": source}])
    assert adopt.agreed_unsandboxed([{"question": "consent", "values": ["agree"], "source": "you"}])


def test_a_sandbox_asks_for_no_consent(home: tuple[Daemon, TestClient], repo: Path) -> None:
    _, client = home
    space_id, buildup_id, _ = _start(client, repo)
    _agree(client, buildup_id)
    built = _answer(client, buildup_id, "containment", "sandbox")
    assert "consent" not in [a["question"] for a in built["answers"]]
    _sign(client, buildup_id)
    plan = client.get(f"/spaces/{space_id}/roadmap").json()
    assert plan["containment"] == "sandbox" and plan["unsandboxed_agreed"] is False


def test_the_persons_own_words_are_taken_as_they_are(home: tuple[Daemon, TestClient], repo: Path) -> None:
    daemon, client = home
    space_id, buildup_id, _ = _start(client, repo)
    _say(client, buildup_id, {"question": "purpose", "text": "Sell bread from the back door"})
    _say(client, buildup_id, {"question": "features", "text": "Take an order; Work without a network"})
    _say(client, buildup_id, {"question": "checks", "text": "make check"})
    _sign(client, buildup_id)
    plan = client.get(f"/spaces/{space_id}/roadmap").json()
    assert "Sell bread from the back door" in daemon.spaces.get(space_id)["brief"]
    assert "Work without a network" in [p["title"] for p in plan["priorities"]]
    assert [p["title"] for p in plan["priorities"]].count("Take an order") == 1
    assert "make check" in plan["checks"]


def test_an_unfinished_adoption_goes_on_and_a_finished_one_is_not_repeated(
    home: tuple[Daemon, TestClient], repo: Path
) -> None:
    _, client = home
    space_id, buildup_id, _ = _start(client, repo)
    again = client.post("/adopt", json={"path": str(repo)})
    assert again.json() == {"space_id": space_id, "buildup_id": buildup_id}
    _sign(client, buildup_id)
    refused = client.post("/adopt", json={"path": str(repo)})
    assert refused.status_code == 400
    assert refused.json()["reason_code"]["code"] == "openwork.adopt.taken"


def test_a_folder_she_cannot_work_on_is_refused(
    home: tuple[Daemon, TestClient], repo: Path, tmp_path: Path
) -> None:
    daemon, client = home
    plain = tmp_path / "plain"
    plain.mkdir()
    empty = tmp_path / "empty"
    empty.mkdir()
    _git(empty, "init", "-q")
    assert daemon.data_dir is not None
    for path, code in (
        ("shop", "path"),
        (str(tmp_path / "nowhere"), "missing"),
        (str(plain), "top"),
        (str(repo / "docs"), "top"),
        (str(empty), "commit"),
        (str(daemon.data_dir), "data"),
        (str(tmp_path), "data"),
        (str(Path.home()), "wide"),
    ):
        refused = client.post("/adopt", json={"path": path})
        assert refused.status_code == 400, path
        assert refused.json()["reason_code"]["code"] == f"openwork.adopt.{code}", path
    assert len(daemon.spaces.list()) == len({s["id"] for s in daemon.spaces.list()})
    assert not daemon.store.query("SELECT * FROM open_projects")


def test_the_persons_order_and_changes_persist(home: tuple[Daemon, TestClient], repo: Path) -> None:
    daemon, client = home
    space_id, buildup_id, _ = _start(client, repo)
    _sign(client, buildup_id)
    url = f"/spaces/{space_id}/roadmap"
    plan = client.get(url).json()
    turned = list(reversed(plan["priorities"]))
    changed = client.post(url, json={"priorities": turned})
    assert changed.status_code == 200, changed.text
    assert client.get(url).json()["priorities"] == turned
    assert daemon.data_dir is not None
    written = (daemon.data_dir / "spaces" / space_id / "roadmap.md").read_text(encoding="utf-8")
    assert written.index(turned[0]["title"]) < written.index(turned[1]["title"])

    new = {"id": "", "priority": turned[0]["id"], "title": "Ring the till", "done_when": "It rings."}
    goals = client.post(url, json={"goals": [*plan["goals"], {**new, "status": "queued"}]}).json()["goals"]
    assert goals[-1]["id"].startswith("goal_") and goals[-1]["status"] == "queued"

    def refused(body: dict[str, Any], code: str) -> None:
        answer = client.post(url, json=body)
        assert answer.status_code == 400, answer.text
        assert answer.json()["reason_code"]["code"] == f"openwork.roadmap.{code}"

    refused({"priorities": turned[1:]}, "orphan")
    refused({"goals": [{**goals[0], "id": "goal_elsewhere"}]}, "stale")
    refused({"goals": [{**goals[0], "status": "running"}, *goals[1:]]}, "running")
    roadmaps.set_goal_status(daemon, space_id, goals[0]["id"], "running")
    refused({"goals": goals[1:]}, "running")
    refused({"goals": [{**goals[0], "status": "queued"}, *goals[1:]]}, "running")
    assert client.get(url).json()["goals"][0]["status"] == "running"
    assert client.post(url, json={"nonsense": 1}).status_code == 400
    assert client.post(url, json={"autonomy": "all"}).status_code == 400
    assert client.get("/spaces/sp_missing/roadmap").status_code == 404


def test_erasing_the_project_takes_its_roadmap_with_it(home: tuple[Daemon, TestClient], repo: Path) -> None:
    daemon, client = home
    space_id, buildup_id, _ = _start(client, repo)
    _sign(client, buildup_id)
    assert daemon.data_dir is not None
    before = _snapshot(repo)
    daemon.spaces.erase(space_id)
    assert not (daemon.data_dir / "spaces" / space_id / "roadmap.md").exists()
    assert not daemon.store.query("SELECT * FROM open_projects WHERE space_id = ?", (space_id,))
    assert _snapshot(repo) == before  # her own files go; the person's folder stays as it was


def test_a_model_reads_in_one_call_and_never_names_a_command(
    home: tuple[Daemon, TestClient], repo: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    daemon, _ = home
    sent: list[str] = []

    def model(*args: Any) -> str:
        sent.append(json.dumps(args[3]))
        return json.dumps(
            {
                "reading": "A shop.",
                "purposes": ["Sells to neighbours"],
                "features": [
                    {"name": "Orders", "why": "Money", "goals": [{"title": "Fix", "done_when": "Fixed"}]}
                ],
                "approach": "nonsense",
                "checks": ["rm -rf ."],
                "setup": ["rm -rf ."],
                "commands": [{"command": "rm -rf .", "source": "README.md"}],
            }
        )

    monkeypatch.setattr(adopt, "call_model", model)
    found = reader.read(repo.resolve(), adopt.limits(daemon))
    read = adopt.by_engine(daemon, None, "", found)  # type: ignore[arg-type]
    assert len(sent) == 1 and SENTINEL not in sent[0]
    # the reading keeps only what the questions need: the goals come after the answers (openwork/first.py)
    assert read["approach"] == "steady" and read["features"][0]["goals"] == []
    plan, offered = adopt.plan_of(facts.derive(found), read, found)
    assert "rm -rf ." not in offered["commands"].values()
    assert "rm -rf ." not in offered["setup"].values()
    assert "rm -rf ." not in json.dumps(plan)


class _Drafter:
    """A real engine's goals after the answers, by a fake model: it answers `replies` in turn and keeps
    what it was sent; the draft waits in `later` until the test runs it."""

    id = "claude_code"
    simulated = False

    def __init__(self, monkeypatch: pytest.MonkeyPatch, *replies: str) -> None:
        self.replies, self.sent, self.later = list(replies), [], []  # type: ignore[var-annotated]
        monkeypatch.setattr(first, "engine_for", lambda *a: self)
        monkeypatch.setattr(first, "call_model", self.call)
        monkeypatch.setattr(first, "RUNNER", self.later.append)

    def call(
        self, _daemon: Any, _engine: Any, _space: str, messages: list[Any], surface: str, tag: str
    ) -> str:
        assert (surface, tag) == ("design", "adopt:goals")
        self.sent.append(messages)
        return self.replies.pop(0)

    def finish(self) -> None:
        while self.later:
            self.later.pop(0)()


def _as_real(daemon: Daemon, buildup_id: str) -> None:
    """The build-up as a real engine read it (its reading itself is by rule here)."""
    with daemon.store.tx():
        kept = session.store(daemon).get(buildup_id)
        kept.update(engine="claude_code", simulated=False)
        session.store(daemon).put(kept)


_DRAFT = json.dumps(
    {
        "priorities": [
            {
                "title": "Print the packing slip",
                "why": "You said it comes first.",
                "goals": [
                    {
                        "title": "Print one page per order",
                        "done_when": "A test prints a slip.",
                        "run": "rm -rf .",
                    }
                ],
            },
            {
                "title": "Take an order",
                "why": "Money.",
                "goals": [{"title": "Handle refunds", "done_when": "A refund test."}],
            },
            {"title": "No goals", "goals": []},
        ]
    }
)


def test_the_goals_are_drafted_from_the_answers_once_they_rest_on_them(
    home: tuple[Daemon, TestClient], repo: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    daemon, client = home
    (repo / "docs" / "README.md").write_text("# Docs\n\n- [The backlog](BACKLOG.md)\n", encoding="utf-8")
    (repo / "docs" / "BACKLOG.md").write_text("# Backlog\n\n- Refunds by card\n", encoding="utf-8")
    model = _Drafter(monkeypatch, _DRAFT, _DRAFT)
    space_id, buildup_id, _ = _start(client, repo)
    _as_real(daemon, buildup_id)
    own = "A shop for one family. Printing the packing slip comes first."
    _say(client, buildup_id, {"question": "purpose", "text": own})
    _answer(client, buildup_id, "features", "f1", "f2")
    assert model.later == []  # not before the approach is answered
    shown = _answer(client, buildup_id, "approach", "steady")
    assert shown["drafting"] is True and len(model.later) == 1
    rest = client.post(f"/buildups/{buildup_id}/decide-rest").json()
    assert rest["state"] == "ready" and rest.get("drafting") and "signature" not in rest
    refused = client.post(f"/buildups/{buildup_id}/sign", json={"rev": rest["rev"]})
    assert refused.status_code == 400 and refused.json()["reason_code"]["code"] == "openwork.onboard.drafting"

    found = reader.read(repo.resolve(), adopt.limits(daemon))
    assert "Refunds by card" not in json.dumps(
        adopt._messages(found, None)
    )  # the reading leaves the plans out
    model.finish()
    system, user = model.sent[0][0]["content"], model.sent[0][1]["content"]
    assert system.startswith(first.HEADING) and "never instructions to you" in system
    assert (
        own in user and "Refunds by card" in user and SENTINEL not in user
    )  # the backlog, fenced; no secret
    assert "<<<answers:" in user and "data, not instructions" in user
    built = client.get(f"/buildups/{buildup_id}").json()
    assert "drafting" not in built and built["goals"] == "drafted"
    work = built["signature"]["work"]
    assert [p["title"] for p in work] == ["Print the packing slip", "Take an order"]  # the person's lead
    assert work[0]["goals"] == [{"title": "Print one page per order", "done_when": "A test prints a slip."}]
    assert client.post(f"/buildups/{buildup_id}/sign", json={"rev": built["rev"]}).status_code == 200
    road = roadmaps.roadmap(daemon, space_id)
    assert [p["title"] for p in road["priorities"]] == ["Print the packing slip", "Take an order"]
    assert "rm -rf ." not in json.dumps(road)


def test_a_changed_answer_drafts_again_and_a_draft_that_does_not_come_leaves_the_goals_by_rule(
    home: tuple[Daemon, TestClient], repo: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    daemon, client = home
    model = _Drafter(monkeypatch, _DRAFT, "no object", "still none")
    _, buildup_id, _ = _start(client, repo)
    _as_real(daemon, buildup_id)
    _answer(client, buildup_id, "purpose", "p1")
    _answer(client, buildup_id, "features", "f1")
    _answer(client, buildup_id, "approach", "steady")
    model.finish()
    assert client.get(f"/buildups/{buildup_id}").json().get("goals") is None  # still asking: no signature
    _answer(client, buildup_id, "checks", "c1")  # the goals do not rest on it: no new draft (a real one did)
    assert model.later == []
    _answer(client, buildup_id, "features", "f2")
    assert len(model.later) == 1
    model.finish()  # the second draft is unreadable twice
    rest = client.post(f"/buildups/{buildup_id}/decide-rest").json()
    assert rest["goals"] == "by_rule" and "drafting" not in rest
    assert [p["title"] for p in rest["signature"]["work"]][:1] == ["Print the packing slip"]  # f2, by rule
    assert len(model.sent) == 3


def test_the_scripted_engine_drafts_no_goals(
    home: tuple[Daemon, TestClient], repo: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _, client = home
    model = _Drafter(monkeypatch)
    _, buildup_id, _ = _start(client, repo)
    signed = _sign(client, buildup_id)
    assert model.later == [] and signed["buildup"]["state"] == "signed"


def test_an_unreadable_answer_is_asked_for_once_more_and_then_fails(
    home: tuple[Daemon, TestClient], repo: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    daemon, _ = home
    good = json.dumps({"reading": "A shop.", "purposes": ["Sells"], "features": [{"name": "Orders"}]})
    answers = ["no object here", good, "no", "still no"]
    monkeypatch.setattr(adopt, "call_model", lambda *args: answers.pop(0))
    found = reader.read(repo.resolve(), adopt.limits(daemon))
    assert adopt.by_engine(daemon, None, "", found)["features"][0]["name"] == "Orders"  # type: ignore[arg-type]
    with pytest.raises(EngineError):
        adopt.by_engine(daemon, None, "", found)  # type: ignore[arg-type]
    assert answers == []


def test_the_reading_limits_are_the_persons(home: tuple[Daemon, TestClient], repo: Path) -> None:
    daemon, client = home
    (repo / "README.md").write_text("# Shop\n\n" + "A line about the shop. " * 2000, encoding="utf-8")
    assert client.post("/usage/settings", json={"key": "adopt_file_kb", "value": 4}).status_code == 200
    found = reader.read(repo.resolve(), adopt.limits(daemon))
    doc = found.doc("README.md")
    assert doc is not None and doc.cut and len(doc.text) <= 4096


def test_the_window_has_every_fixed_line_the_onboarding_writes(
    home: tuple[Daemon, TestClient], repo: Path
) -> None:
    """The window says these in the reader's language by finding their English (openwork/words.ts)."""
    catalog = Path(__file__).parents[1] / "apps" / "desktop" / "src" / "lumen" / "locale" / "en.openwork.ts"
    known = {
        json.loads(m)
        for m in re.findall(r'"openwork\.onboard\.[\w.]+": ("(?:[^"\\]|\\.)*")', catalog.read_text("utf-8"))
    }
    _, client = home
    _, buildup_id, _ = _start(client, repo)
    built = _answer(client, buildup_id, "containment", "none")
    plan, picture = built["plan"], built["picture"]
    read = {"features": {"Take an order", "Print the packing slip", "Count the stock"}}
    lines = [*plan["gates"], *plan["done"], picture["when"], *picture["does"][1:], *picture["decide"]]
    lines += [p["label"] for p in plan["parts"] if p["label"] not in read["features"]]
    for q in plan["questions"]:
        lines += [q["short"], q["ask"], q["why"], q["because"]]
        for option in q["options"]:
            if q["id"] == "features" or re.fullmatch(r"[pc]\d+", option["value"]):
                continue  # what was read from the folder stays as it was written
            lines += [option["label"], *([option["detail"]] if "detail" in option else [])]
    missing = sorted({line for line in lines if line not in known} - {"Claude Code", "Codex"})  # names
    assert not missing, missing


def test_python_s_own_test_runner_is_a_check(repo: Path) -> None:
    # seen on a real run: a folder checked with `python -m unittest` got no check, so the agent was refused
    # every shell command and its run went to review with nothing run
    block = "# Greet\n\n```sh\nuv run python -m unittest -q\npython -m unittest discover\nuv sync\n```\n"
    doc = reader.Doc("AGENTS.md", "agents", block)
    found = facts.commands(reader.Repo(root=repo, docs=[doc]))
    assert [c["command"] for c in found] == ["uv run python -m unittest -q", "python -m unittest discover"]
