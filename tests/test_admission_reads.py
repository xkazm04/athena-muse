"""ADR NEXT-in: what was not signed is not read. Every place in `src/athena` that reads something for a
project asks the one question (`admission.may_read`) or stands in `admission.UNASKED` with its reason."""

from __future__ import annotations

import ast
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import admission, web
from athena.admission import Source
from athena.app import Daemon
from athena.contracts import AccessGrant
from athena.errors import ApiError
from athena.partner import looks
from athena.routines.context import Partial, RunContext
from athena.turn import execute
from athena.usage.params import Params

SRC = Path(__file__).resolve().parents[1] / "src" / "athena"
ASKS = frozenset({"may_read", "must_read"})
#: What reads, by the last names of the call: her browser, an account, a kept file, another project, an app.
READS = (
    "relay.call",
    "connectors.service",
    "vault.request",
    "files.path",
    "app_clients.attempt",
    "sight.named",
    "reach.pages",
    "web.fetch",
    "opener.open",
    "engine.search",
)
#: The same by one name, however it was imported.
ALONE = frozenset(
    {"sent_on", "sent_mail", "mail_text", "page_lines", "space_dir", "urlopen", "urlretrieve", "listdir_of"}
)
#: What dials out by itself, outside the parts that speak to a model, a paired computer or a provider.
DIALS = frozenset(
    {"httpx.Client", "httpx.AsyncClient", "httpx.get", "httpx.post", "httpx.stream", "httpx.request"}
)
OWN_LINES = (
    "athena.engine",  # the model itself: what a call carries was read before it
    "athena.peer",  # the person's own paired computers, each behind its own grant
    "athena.people",  # what others share with a project, each behind its invitation
    "athena.voice",  # her own downloads, pinned by their sums
    "athena.usage",  # the provider's bill, on the person's own key
    "athena.connectors.vault",  # the line itself: `Service` and `reach` stand before it
    "athena.connectors.oauth",
)


def _dotted(node: ast.expr) -> str:
    if isinstance(node, ast.Attribute):
        return f"{_dotted(node.value)}.{node.attr}"
    if isinstance(node, ast.Call):
        return _dotted(node.func)
    return node.id if isinstance(node, ast.Name) else ""


def _reads(call: ast.Call, module: str) -> bool:
    name = _dotted(call.func)
    last = name.rsplit(".", 1)[-1]
    if module == "athena.web" and name in ("fetch", "_client"):
        return True
    if module == "athena.twins.reach" and name == "_read":
        return False  # `_read` itself is found by what it calls
    if name in DIALS:
        return not module.startswith(OWN_LINES) and module != "athena.web"
    return last in ALONE or any(name == r or name.endswith(f".{r}") for r in READS)


def readers_in(root: Path = SRC) -> dict[str, bool]:
    """`module.qualname` of each function that reads -> whether it asks. A lambda or an inner function
    belongs to the function it stands in, unless it has a name of its own."""
    found: dict[str, bool] = {}

    def own(node: ast.AST) -> Iterator[ast.AST]:
        for child in ast.iter_child_nodes(node):
            if isinstance(child, ast.FunctionDef | ast.AsyncFunctionDef | ast.ClassDef):
                continue
            yield child
            yield from own(child)

    def visit(node: ast.AST, path: list[str], module: str) -> None:
        calls = [n for n in own(node) if isinstance(n, ast.Call)]
        if any(_reads(c, module) for c in calls):
            asks = any(_dotted(c.func).rsplit(".", 1)[-1] in ASKS for c in calls)
            found[".".join([module, *path])] = asks
        for sub in inner(node):
            visit(sub, [*path, sub.name], module)

    def inner(node: ast.AST) -> list[ast.FunctionDef | ast.AsyncFunctionDef | ast.ClassDef]:
        out: list[ast.FunctionDef | ast.AsyncFunctionDef | ast.ClassDef] = []
        for child in ast.iter_child_nodes(node):
            if isinstance(child, ast.FunctionDef | ast.AsyncFunctionDef | ast.ClassDef):
                out.append(child)
            else:
                out += inner(child)
        return out

    for path in sorted(root.rglob("*.py")):
        module = ".".join(path.relative_to(root.parent).with_suffix("").parts).removesuffix(".__init__")
        visit(ast.parse(path.read_text(encoding="utf-8")), [], module)
    return found


def test_every_reader_asks_or_says_why_not() -> None:
    found = readers_in()
    silent = sorted(name for name, asks in found.items() if not asks and name not in admission.UNASKED)
    assert not silent, f"these read for a project and do not ask admission.may_read (ADR NEXT-in): {silent}"
    assert sorted(set(admission.UNASKED) - set(found)) == [], "admission.UNASKED names a reader that is gone"
    assert [n for n in admission.UNASKED if found[n]] == [], "it asks now: take it out of UNASKED"


def test_the_guard_finds_a_new_reader(tmp_path: Path) -> None:
    package = tmp_path / "athena"
    package.mkdir()
    (package / "door.py").write_text(
        "def mail(daemon):\n"
        "    return daemon.connectors.service('gmail').recent_threads(3)\n"
        "class Feed:\n"
        "    def page(self):\n"
        "        return self.daemon.relay.call('page_read', {})\n"
        "    def fetch(self, daemon, space, site):\n"
        "        admission.must_read(daemon, space, site)\n"
        "        return daemon.relay.call('page_read', {})\n"
        "def news(url):\n"
        "    return httpx.get(url)\n"
        "def plain(x):\n"
        "    return x\n",
        encoding="utf-8",
    )
    assert readers_in(package) == {
        "athena.door.mail": False,
        "athena.door.Feed.page": False,
        "athena.door.Feed.fetch": True,
        "athena.door.news": False,
    }


# --- the question itself ---------------------------------------------------------------------------

MAIL = Source("mail", "gmail", "Gmail")
PICTURES = Source("picture", "scripted", "Simulated")


def space_of(daemon: Daemon, name: str = "Exams") -> str:
    return daemon.spaces.create({"name": name})["id"]


def code(daemon: Daemon, space: str, source: Source) -> str:
    why = admission.may_read(daemon, space, source)
    return "" if why is None else why.code["code"]


def workspace(daemon: Daemon, space: str, *grants: AccessGrant) -> None:
    import json

    daemon.store.run(
        "INSERT OR REPLACE INTO workspaces(space_id, buildup_id, spec, signed) VALUES (?,?,?,?)",
        (space, "bld_1", json.dumps({"grants": grants}), "2026-12-28"),
    )


@pytest.mark.parametrize(
    ("source", "missing"),
    [
        (Source("file", "fil_none"), "reads.unsigned.file"),
        (Source("site", "https://shop.example"), "reads.unsigned.site"),
        (MAIL, "reads.unsigned.account"),
        (Source("app", "notion", "Notion"), "reads.unsigned.account"),
        (Source("calendar", "gmail", "your calendar"), "reads.unsigned.account"),
        (Source("device", "studio", "Studio"), "reads.unsigned.account"),
        (PICTURES, "reads.unsigned.picture"),
        (Source("project", "spc_none"), "reads.unsigned.project"),
        (Source("mail", "gmail", "Gmail", twin="twn_other"), "reads.unsigned.twin"),
    ],
)
def test_what_nobody_signed_is_refused_by_name(daemon: Daemon, source: Source, missing: str) -> None:
    space = space_of(daemon)
    assert code(daemon, space, source) == missing
    with pytest.raises(ApiError) as refused:
        admission.must_read(daemon, space, source)
    body = refused.value.body()
    assert (body["error"], refused.value.status) == ("not_signed", 403)
    assert body["reason_code"]["code"] == missing


def test_a_signature_lets_it_in_and_it_can_be_taken_back(client: TestClient, daemon: Daemon) -> None:
    space, other = space_of(daemon), space_of(daemon, "Another")
    card = admission.ask(daemon, space, MAIL)
    assert card["action"] == "source_read" and "Gmail" in card["label"]
    assert admission.ask(daemon, space, MAIL)["id"] == card["id"]  # asked once, however often it is wanted
    assert code(daemon, space, MAIL) == "reads.unsigned.account"  # asking is no signature
    daemon.gate.executor = lambda c: execute(daemon, c)
    daemon.gate.resolve(card["id"], "approve")
    assert code(daemon, space, MAIL) == ""
    assert code(daemon, other, MAIL) == "reads.unsigned.account"  # it is this project's alone
    assert admission.signed(daemon, card)
    at = f"/spaces/{space}/reads"
    [kept] = client.get(at).json()["reads"]
    assert (kept["kind"], kept["ref"], kept["state"]) == ("mail", "gmail", "signed")
    left = client.delete(at, params={"kind": "mail", "ref": "gmail"}).json()["reads"]
    assert [r["state"] for r in left] == ["gone"]
    assert code(daemon, space, MAIL) == "reads.gone"
    assert client.delete(at, params={"kind": "mail", "ref": "slack"}).status_code == 404


def test_a_declined_card_lets_nothing_in(daemon: Daemon) -> None:
    space = space_of(daemon)
    daemon.gate.resolve(admission.ask(daemon, space, PICTURES)["id"], "decline")
    assert code(daemon, space, PICTURES) == "reads.unsigned.picture"
    assert admission.waiting(daemon, space, PICTURES) is None  # and it may be asked anew


def test_the_signature_of_a_build_up_is_held_to(daemon: Daemon) -> None:
    """The sources a person signed under, and only those; one taken back since is out again."""
    space = space_of(daemon)
    mail: AccessGrant = {"part": "s1", "label": "Your mailbox", "kind": "mail", "access": "read"}
    notes: AccessGrant = {"part": "s2", "label": "Notion pages", "kind": "app", "access": "read"}
    workspace(daemon, space, mail, notes)  # as one signed before this was kept: no `state`
    assert code(daemon, space, MAIL) == ""
    assert code(daemon, space, Source("app", "notion", "Notion")) == ""
    assert code(daemon, space, Source("app", "slack", "Slack")) == "reads.unsigned.account"
    workspace(daemon, space, {**mail, "state": "gone"}, notes)
    assert code(daemon, space, MAIL) == "reads.unsigned.account"
    assert [(g["state"], g["enforced"]) for g in admission.grants([mail])] == [("signed", True)]


def test_a_closed_project_reads_nothing(daemon: Daemon) -> None:
    space = space_of(daemon)
    daemon.store.run("UPDATE spaces SET phase = 'closed' WHERE id = ?", (space,))
    assert code(daemon, space, Source("web")) == "refusals.closed"


# --- the readers, each at its own door ---------------------------------------------------------------


class Browser:
    """Her browser, which says what it was asked."""

    def __init__(self) -> None:
        self.asked: list[str] = []

    def connected(self) -> bool:
        return True

    def call(self, hand: str, *_: Any, **__: Any) -> dict[str, Any]:
        self.asked.append(hand)
        page = {"id": 1, "url": "https://shop.example/", "title": "Shop", "load": "l1"}
        return {"ok": True, "tab": page, "output": "Prices"}


def test_a_site_nobody_signed_is_not_opened(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> None:
    from athena.browser import actions

    space, browser = space_of(daemon), Browser()
    monkeypatch.setattr(daemon, "relay", browser)
    done = actions.act(daemon, space, "page_open", {"url": "https://shop.example/"})
    assert done.card is not None and browser.asked == []  # it is asked for, and nothing was opened
    done = actions.act(daemon, space, "page_read", {"tab": 1})
    assert done.card is not None and "page_read" not in browser.asked and "Prices" not in done.result
    run = RunContext(daemon, space, {"id": "r", "ceiling_usd": 1.0})  # type: ignore[typeddict-item]
    browser.asked.clear()
    with pytest.raises(Partial):
        run.read("https://shop.example/")
    assert browser.asked == []


def test_the_open_web_is_read_only_while_that_is_on(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> None:
    space = space_of(daemon)
    Params(daemon.settings).set("read_sites", False)

    def dialled(*_: Any, **__: Any) -> Any:
        raise AssertionError("nothing is dialled")

    monkeypatch.setattr(web, "fetch", dialled)
    assert web.read(daemon, space, "https://shop.example/") is None
    with pytest.raises(web.CannotSearch):
        web.search(daemon, object(), "kilns", limit=3, space_id=space)  # type: ignore[arg-type]


def test_a_project_closed_to_the_talk_is_not_looked_into(daemon: Daemon) -> None:
    from athena.memory import Source as Asker

    space = space_of(daemon, "Diary")
    daemon.store.run("UPDATE spaces SET partner_sight = 0 WHERE id = ?", (space,))
    done = looks.act(daemon, "look_into", {"project": "Diary", "at": "state"}, Asker(by="athena"))
    assert done.refused and "closed to you" in done.result


def test_a_twin_reads_only_what_its_setup_gave_it(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> None:
    from athena.twins import lines, missions

    space = space_of(daemon, "Letters")
    twin = daemon.twins.create(space)

    class Mailbox:
        def read_thread(self, _: str) -> list[Any]:
            return ["a message"]

    monkeypatch.setattr(lines.Line, "connected", lambda *_: True)
    monkeypatch.setattr(daemon.connectors, "service", lambda _: Mailbox())
    with pytest.raises(ApiError) as refused:
        missions.read_thread(daemon, "t1", lines.GMAIL, twin)
    assert refused.value.error == "not_signed"
    daemon.twins.save("channels", twin, space, "gmail", {"level": "assist"})
    assert missions.read_thread(daemon, "t1", lines.GMAIL, twin) == ["a message"]
