"""The twins of the sample world (`sample_world.py`), and the mail and the notes they work on.

Gmail and Notion are the fakes of the twin tests (`tests/twins_kit.py`, `tests/missions_kit.py`), which
answer in those services' own shapes; nothing leaves the process. Here the letters are the sample person's,
their days are counted from today, and what is sent or written in the sample is kept in its folder
(`post.json`), so it is still there the next time.

Three twins, each in a project of the sample life, made through the routes the page itself calls: one is live
with drafts that wait, one is live and paused, and one is still being set up."""

from __future__ import annotations

import json
import threading
from collections.abc import Callable, Mapping
from datetime import datetime, timedelta
from email.utils import format_datetime
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

import twin_fixture
from starlette.testclient import TestClient

import connectors_kit
import missions_kit
import twins_kit
from athena.app import Daemon
from athena.server import create_app

ME, ADDRESS, STUDIO = "Robin", "robin@home.example", "Low Tide Visuals"
TOKEN = "sample"
POST = "post.json"

#: (thread, days ago, who, their address, what it is about, what was said: me or them)
LETTERS = (
    (
        "thharbor",
        3,
        "Harbor Bakery",
        "accounts@harbor-bakery.example",
        "Invoice 2026-031",
        ("me", "Hi, a friendly reminder that invoice 2026-031 is now two weeks overdue."),
        ("them", "Hi Robin, sorry this slipped. Can you resend the invoice? It goes out by Friday."),
    ),
    (
        "thquote",
        2,
        "Oren Vale",
        "oren@greywater.example",
        "Album artwork quote",
        ("me", "Hi Oren, here is the quote for the album artwork: three covers, delivered in two weeks."),
        ("them", "Looks good to me. Yes, go ahead!"),
    ),
    (
        "thrush",
        1,
        "Pia North",
        "pia@northlight.example",
        "Poster for Saturday",
        ("them", "Could you rush the poster for Saturday? What would that cost, is $300 enough?"),
    ),
    (
        "thmoss",
        1,
        "Moss Arcade",
        "moss.arcade@creators.example",
        "Low Tide Radio on the channel?",
        ("me", "Hi, I'd love to feature 'Low Tide Radio' this Friday with a full visualizer. Up for it?"),
        ("them", "Sounds great! What would I get out of it, and would it be exclusive to your channel?"),
    ),
    (
        "thvelvet",
        0,
        "Velvet Static",
        "velvet.static@creators.example",
        "Tin Lanterns",
        ("me", "Hi, may I use 'Tin Lanterns' in a short film about night trains?"),
        ("them", "Maybe. Which licence do you mean, and for how long would you use it?"),
    ),
)
#: What the live twin works on: the thread and its goal.
GOALS = (
    ("thmoss", "Get Moss Arcade's yes to feature 'Low Tide Radio'"),
    ("thvelvet", "Agree on a licence for 'Tin Lanterns'"),
    ("thquote", "Get Oren's sign-off on the artwork quote"),
    ("thrush", "Answer Pia's rush request for the poster"),
)


class Post(missions_kit.MissionWorld):
    """The made-up mail and notes of the sample, kept in its folder. What the tests' fakes do not know is a
    page that is not there, as it would be with the service."""

    def __init__(self, daemon: Daemon, folder: Path, now: datetime) -> None:
        self.file = folder / POST
        self.lock = threading.Lock()
        _as_robin(now)
        client = TestClient(create_app(daemon, token=TOKEN), headers={"Authorization": f"Bearer {TOKEN}"})
        super().__init__(daemon, client)
        daemon.connectors = connectors_kit.connectors_over(None, self.provider, _Signs(self))  # type: ignore[arg-type]
        if self.file.exists():
            kept = json.loads(self.file.read_text(encoding="utf-8"))
            self.threads, self.sent, self.pages = kept["threads"], kept["sent"], kept["pages"]
            self.notes = [(page, text) for page, text in kept["notes"]]
        else:
            for thread, ago, who, address, subject, *said in LETTERS:
                then = now - timedelta(days=ago, hours=4)
                self.threads[thread] = letters(who, address, subject, then, said)  # type: ignore[arg-type]
            self.keep()

    def keep(self) -> None:
        body = {"threads": self.threads, "sent": self.sent, "pages": self.pages, "notes": self.notes}
        self.file.write_text(json.dumps(body, ensure_ascii=False), encoding="utf-8")

    def answer(self, method: str, address: str, headers: Mapping[str, str], body: bytes | None) -> Any:
        parts = urlsplit(address)
        if parts.path.endswith("/token"):  # a sign-in, or one that is renewed after its hour
            return 200, {"access_token": "sample", "refresh_token": "sample", "expires_in": 3600}
        if parts.path.endswith("/revoke"):
            return 200, {}
        with self.lock:
            try:
                said = super().answer(method, address, headers, body)
            except (AssertionError, KeyError, IndexError):
                return 404, {"error": {"message": "not found"}}
            if method != "GET":
                self.keep()
        return said


class _Signs(list[str]):
    """The browser of a sign-in: it says yes by itself, on this computer, and no page is opened."""

    def __init__(self, _: Post) -> None:
        super().__init__()

    def append(self, address: str) -> None:
        def yes() -> None:
            connectors_kit.callback(address, code="sample", state=connectors_kit.state_of(address))

        threading.Timer(1.5, yes).start()


def letters(
    who: str, address: str, subject: str, last: datetime, said: list[tuple[str, str]]
) -> list[dict[str, Any]]:
    """A thread in Gmail's own shape, the last letter at `last` and each before it a day earlier."""
    me, them = f"{ME} <{ADDRESS}>", f"{who} <{address}>"
    out = []
    for n, (by, text) in enumerate(said):
        sender, to = (me, them) if by == "me" else (them, me)
        when = last - timedelta(days=len(said) - 1 - n)
        about = subject if n == 0 else f"Re: {subject}"
        key = f"{address.split('@')[0]}{n}"
        out.append(missions_kit.message(key, sender, to, text, subject=about, date=format_datetime(when)))
    return out


def _as_robin(now: datetime) -> None:
    """The fakes answer for the sample's person, on days that are counted from today."""

    def mine(
        mid: str, text: str, *, to: str, extra: dict[str, str] | None = None, **_: Any
    ) -> dict[str, Any]:
        sender, date = f"{ME} <{ADDRESS}>", format_datetime(datetime.now().astimezone())
        return missions_kit.message(mid, sender, to, text, date=date, extra=extra)

    missions_kit.mine = mine  # type: ignore[assignment]
    for kit in (connectors_kit, twins_kit, missions_kit):
        kit.ACCOUNT = ADDRESS  # type: ignore[attr-defined]
    twins_kit.SENT = tuple(  # type: ignore[assignment]
        (mail, to, subject, format_datetime(now - timedelta(days=30 * (n + 1))), text)
        for n, (mail, to, subject, _, text) in enumerate(twins_kit.SENT)
    )
    twin_fixture.SIGNS_AS = f"As {ME} from {STUDIO}"


def _drive(daemon: Daemon, post: Post, clock: twin_fixture.Clock) -> twin_fixture.Drive:
    d = twin_fixture.Drive.__new__(twin_fixture.Drive)
    d.clock, d.daemon, d.client, d.world = clock, daemon, post.client, post
    return d


def put(
    daemon: Daemon,
    post: Post,
    clock: twin_fixture.Clock,
    now: datetime,
    *,
    live: str,
    paused: str,
    young: str,
) -> dict[str, str]:
    """The three twins, in the projects named; answers {how it stands: its id}. A setup is part of what was
    said in its project, so the first two are made before anything newer is said there."""
    d = _drive(daemon, post, clock)

    def new(space_id: str, when: datetime) -> str:
        clock.set(when)
        return str(d.call("POST", "twins", {"space_id": space_id}, status=201)["id"])

    def works(space_id: str, when: datetime, need: str, goal: str) -> str:
        twin_id = new(space_id, when)
        twin_fixture.set_up(d, twin_id, need, goal, own_name=False, gap_s=40)
        twin_fixture.rehearse(d, twin_id, goal)
        d.post(twin_id, "twin_golive")
        return twin_id

    ids = {
        "live": works(
            live,
            now - timedelta(days=20),
            "Writes to small creators whose songs we want on the channel, until we agree",
            GOALS[0][1],
        ),
        "paused": works(
            paused,
            now - timedelta(days=12),
            "Answers the accountant about the year's receipts: what a slip was for",
            "Send the accountant the two receipts that were missing",
        ),
    }
    clock.set(now - timedelta(days=2))
    d.post(ids["paused"], "twin_pause")
    # Auto is a signed limit (ADR 0036) that runs out: the person signed it again the day before yesterday
    split = {"first_message": "assist", "reply": "auto"}
    week = {"autonomy": "auto", "hours": 168, "sends": 20}
    d.post(ids["live"], "twin_autonomy", {"channel": "gmail", "bar": 90, "split": split, **week})
    d.post(ids["live"], "twin_autonomy", {"channel": "notion", "bar": 60, **week})
    for n, (thread, goal) in enumerate(GOALS):
        clock.set(now - timedelta(hours=9 - 2 * n))
        d.call("POST", "twin_missions", {"thread": thread, "goal": goal}, status=201, id=ids["live"])
    ids["young"] = new(young, now - timedelta(minutes=50))
    need = "Answers mail about free Saturdays, rehearsal rooms and trains for the choir."
    steps: list[tuple[Callable[[], Any], Any]] = twin_fixture.steps(
        d, ids["young"], need, "Agree on a free Saturday with the parish office", own_name=False
    )
    for act, said in steps[:2]:
        act()
        twin_fixture.say(d, ids["young"], said)
        clock.wait(60)
    return ids


def signed_in(daemon: Daemon, post: Post) -> None:
    """Both accounts are there again after a restart, with the leave to write that going live gave them: a
    made-up sign-in is held in memory only."""
    post.connect_gmail()
    post.connect_notion()
    daemon.connectors.set_writes("gmail", True)
    daemon.connectors.set_writes("notion", True)


__all__ = ["ADDRESS", "ME", "POST", "STUDIO", "Post", "put", "signed_in"]
