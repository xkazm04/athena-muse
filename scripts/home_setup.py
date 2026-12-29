"""Setting up another device in a made-up life (`home_around.py`): she asks for each step, the person signs
it, the device asks to be let in, and it is there. All of it is played here and labelled simulated.

Nothing of the computer is asked or changed: the steps a signature runs (`athena.peer.setup.SetupTools`) go to
a stand-in that starts no program, the private network is a word kept here, nothing listens (it never has an
address), no page is opened, and her side of it is written down below."""

from __future__ import annotations

import os
import threading
from collections.abc import Callable, Iterator, Sequence
from datetime import timedelta
from typing import Any

from athena.app import Daemon
from athena.engine import Engine, TextDelta, ToolCall, Usage
from athena.engine.scripted import ScriptedEngine
from athena.peer import devices, ids, setup
from athena.peer.listener import PeerHost
from athena.peer.overlay import OverlayPeer, OverlayState, Status, overlay_peers
from athena.peer.pairing import PairingRecord
from athena.peer.registry import PeerRow

#: So long a made-up program takes, and the person takes to walk over to the other device, in seconds.
#: A program that takes longer than `setup_wait_min` shows a step that failed, and came about after all.
TAKES_S = float(os.environ.get("ATHENA_MADE_UP_TAKES_S") or 3.0)
WALKS_S = 14.0
#: Where the made-up computer would be, were anything there.
NOWHERE = "http://100.64.0.7:17491"

SAID = {
    "install": (
        "(Simulated) Your devices need a road of their own to each other first. It is called Tailscale: "
        "free, and only your own devices are on it. I can install it here once you sign. "
        "Windows may ask you as well."
    ),
    "login": (
        "(Simulated) The road is there. Now you sign in to it. That is the one step only you can do: the "
        "page opens by itself once you sign."
    ),
    "open.phone": (
        "(Simulated) This computer is ready. Once you sign, I open the door for your phone, for five minutes."
    ),
    "open.pc": (
        "(Simulated) This computer is ready. Once you sign, I open the door for the other one, for five "
        "minutes, and tell you the code to type there."
    ),
    "wait": "(Simulated) A moment, that step is still on its way.",
    "scan": (
        "(Simulated) The door is open. Point your phone's camera at the code. The phone needs the Tailscale "
        "app, signed in to the same account."
    ),
    "type": "(Simulated) The door is open. Type this code on the other computer, on its page Devices.",
    "in": "(Simulated) That is it. It is one of your devices now.",
}
SAID_AR = {
    "install": (
        "(محاكاة) تحتاج أجهزتك أولًا إلى طريق خاص بينها. اسمه Tailscale: مجاني، ولا يصل إليه إلا أجهزتك. "
        "أستطيع تثبيته هنا بعد توقيعك، وقد يسألك Windows أيضًا."
    ),
    "login": (
        "(محاكاة) الطريق جاهز. الآن تسجّل الدخول إليه، وهذه خطوة لا يقوم بها غيرك: تُفتح الصفحة بعد توقيعك."
    ),
    "open.phone": "(محاكاة) هذا الحاسوب جاهز. بعد توقيعك أفتح الباب لهاتفك خمس دقائق.",
    "open.pc": (
        "(محاكاة) هذا الحاسوب جاهز. بعد توقيعك أفتح الباب للحاسوب الآخر خمس دقائق وأعطيك الرمز لتكتبه هناك."
    ),
    "wait": "(محاكاة) لحظة، ما زالت الخطوة جارية.",
    "scan": (
        "(محاكاة) الباب مفتوح. وجّه كاميرا هاتفك إلى الرمز. يحتاج الهاتف إلى تطبيق Tailscale بالحساب نفسه."
    ),
    "type": "(محاكاة) الباب مفتوح. اكتب هذا الرمز على الحاسوب الآخر، في صفحة الأجهزة.",
    "in": "(محاكاة) تم. صار من أجهزتك.",
}


def later(seconds: float, act: Callable[[], None]) -> None:
    timer = threading.Timer(seconds, act)
    timer.daemon = True
    timer.start()


class MadeUpHost(PeerHost):
    """The other devices of a made-up life. The private network has a state and never an address, so
    nothing listens."""

    network: OverlayState = "absent"

    def base_url(self) -> str | None:
        return NOWHERE if self.network == "up" else None

    def becomes(self, network: OverlayState) -> None:
        self.network = network
        self.overlay(fresh=True)
        self.publish("peer.changed", peer_id=None)


class NoProgram:
    """Every program a step would start: nothing is, and what it would have done is there a
    little later."""

    def __init__(self, host: MadeUpHost) -> None:
        self.host = host

    def run(self, argv: Sequence[str], timeout: float) -> setup.Ran | None:
        if "status" in argv:
            running = "Running" if self.host.network == "up" else "NeedsLogin"
            return setup.Ran(
                0, f'{{"BackendState": "{running}", "AuthURL": "https://login.tailscale.com/made-up"}}'
            )
        return setup.Ran(0, setup.FIREWALL_RULE)

    def spawn(self, argv: Sequence[str]) -> bool:
        later(TAKES_S, lambda: self.host.becomes("up" if argv[-1] == "login" else "logged_out"))
        return True


class Played(ScriptedEngine):
    """Her side of the set-up, by how far it is."""

    def __init__(self, daemon: Daemon, host: MadeUpHost) -> None:
        super().__init__()
        self.daemon, self.host = daemon, host

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        if messages[-1].get("role") != "tool":
            said = SAID_AR if self.daemon.settings.locale()["locale"] == "ar" else SAID
            asked = next((m["content"] for m in reversed(messages) if m["role"] == "user"), "")
            words, step = self.now([str(m["content"]) for m in messages if m["role"] == "user"] or [asked])
            for word in said[words].split(" "):
                yield TextDelta(word + " ")
            if step is not None:
                yield ToolCall("call_setup", *step)
        yield Usage(input_tokens=0, output_tokens=0)

    def now(self, asked: list[str]) -> tuple[str, tuple[str, dict[str, Any]] | None]:
        for words in reversed(asked):
            low = words.lower()
            if "phone" in low or "هاتف" in low or "computer" in low or "حاسوب" in low:
                kind = "phone" if "phone" in low or "هاتف" in low else "pc"
                break
        else:
            kind = "phone"
        cards = self.daemon.gate.list(space_id=setup.SETUP_SPACE)
        signed = {c["args"].get("tool") for c in cards[:1] if c["state"] == "approved"}
        if (setup.of(self.daemon).state.view() or {}).get("phase") == "failed":
            signed = set()  # that step came to nothing: she asks for it once more
        if self.host.network == "absent":
            return ("wait", None) if "install_overlay" in signed else ("install", ("install_overlay", {}))
        if self.host.network == "logged_out":
            return ("wait", None) if "overlay_login" in signed else ("login", ("overlay_login", {}))
        if self.host.pairings.window_open():
            return ("scan" if kind == "phone" else "type", None)
        return (f"open.{kind}", ("open_pairing", {"kind": kind}))


def install(daemon: Daemon, host: MadeUpHost, there: Callable[[str, str], None]) -> None:
    """`there(token, name)`: a computer let in answers from now on."""
    setup.of(
        daemon,
        setup.SetupTools(
            host,
            runner=NoProgram(host),
            knock=lambda _ip, _port: False,
            opener=lambda _url: None,
            platform="win32",
            binary=lambda: None if host.network == "absent" else "made-up-tailscale",
            sleep=lambda _s: None,
        ),
    )
    opens, admits = host.pairings.open_window, host.admit

    def opened(kind: str) -> PairingRecord:
        record = opens(kind)
        name = "New phone (simulated)" if kind == "phone" else "New computer (simulated)"
        later(WALKS_S, lambda: asks(host, record, name))
        return record

    def admitted(record: PairingRecord) -> PeerRow:
        row = admits(record)
        if record.kind == "pc":
            token = f"made-up-{row.peer_id}"
            there(token, record.name)
            host.keys.keep(row.peer_id, "http://127.0.0.1:9", token)
        host.registry.touch(row.peer_id)
        # it comes for its token at once, or the row would lapse with the window
        later(1.0, lambda: void(host.pairings.claim(pairing_id=record.pairing_id, nonce=record.nonce)))
        return row

    host.pairings.open_window = opened  # type: ignore[method-assign]
    host.admit = admitted  # type: ignore[method-assign]


def serve(daemon: Daemon) -> None:
    """For the process that serves a made-up life, and no other: what the routes call by name is
    replaced in it."""
    host = daemon.peers
    if not isinstance(host, MadeUpHost):
        return
    run = setup.run_setup_turn

    def turn(
        d: Daemon, _engine: Engine, text: str | None, *, start: bool = False
    ) -> Iterator[dict[str, Any]]:
        return run(d, Played(d, host), text, start=start)

    setup.run_setup_turn = turn
    # the page asks for the computers of the real network otherwise, by their names
    devices.overlay_peers = lambda: overlay_peers(
        Status(
            installed=host.network != "absent",
            logged_in=host.network == "up",
            ip="100.64.0.7",
            peers=(OverlayPeer("Spare laptop (simulated)", "100.64.0.31", "windows", True),),
        )
    )


def void(_: object) -> None:
    return None


def asks(host: MadeUpHost, record: PairingRecord, name: str, *, stays: timedelta | None = None) -> None:
    """The device asks to be let in. `stays`: so long the request waits, in place of five minutes."""
    if record.state != "open":
        return
    pc = record.kind == "pc"
    host.pairings.request(
        pairing_id=record.pairing_id,
        nonce=record.nonce,
        name=name,
        kind=record.kind,
        device_id=ids.mint("device") if pc else None,
        requested_grants=["chat", "approve", "memory"] if pc else ["chat", "approve"],
        address="100.64.0.21",
    )
    if stays is not None:
        record.expires_at = host.now() + stays
    host.publish("pair.requested", pending=host.pending_view(record))
