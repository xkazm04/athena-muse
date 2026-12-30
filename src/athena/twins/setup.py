"""Setting a twin up in conversation (ADR 0010): the drafts machinery on the twin's rubric.

A setup turn is a design turn in the twin's Project (`turn.run_turn` with a `TwinDesign`), so the
shaping rules are the chore's: coverage comes from the pieces, never from a model; a piece is the
person's (ink) only when a quote proves it is their words; one question per reply. On the wire the
turn speaks the twin's lines: `sketch` carries `PieceOp`s, `ask` a `TwinAsk` naming the working slip
the question needs, `coverage` the coverage, `ready` and `readiness`.

Some places fill from the slips, not from the conversation (the pages, the chores, how much it may
send alone, what it remembers): she cannot write pieces there. A voice piece she writes must be the
person's own words: the rest of the voice is learned only from messages they wrote, sent or pasted. A
channel piece is inked by the account being connected (`sync`), never by a quote.
"""

from __future__ import annotations

import copy
from collections.abc import Iterator, Sequence
from typing import Any, ClassVar, cast

from athena import regions
from athena.app import Daemon
from athena.codes import said
from athena.connectors._fence import wrap_untrusted
from athena.contracts import (
    ASK_TEXT_MAX,
    BAR_DEFAULT,
    LABEL_MAX,
    NAME_MAX,
    NEED_MAX,
    TEXT_MAX,
    ChannelKind,
    ConnectorKind,
    PieceOp,
    SetupPanel,
    Sketch,
    SketchNode,
    StyleDial,
    Surface,
    TwinAsk,
)
from athena.engine import Engine, ToolCall
from athena.errors import ApiError
from athena.sketching import sketch as sketches
from athena.sketching.design import SketchDesign
from athena.sketching.sketch import SketchError
from athena.turn import run_turn
from athena.twins import style
from athena.twins.rubric import KINDS, PLACES, TWIN_RUBRIC, coverage, piece, readiness, ready

#: The connected-account channels: inked when the account is connected (Outlook and Slack: ADR 0097).
CHANNEL_KINDS: tuple[ConnectorKind, ...] = ("gmail", "notion", "outlook", "slack")
LABELS: dict[ConnectorKind, str] = {
    "gmail": "Gmail",
    "notion": "Notion",
    "outlook": "Outlook",
    "slack": "Slack",
}
#: The channels a twin writes to people on, whose sent messages its voice is learned from.
SPEAKING: tuple[ConnectorKind, ...] = ("gmail", "outlook", "slack")
#: The web channels (business Phase 2): no account to connect, it speaks through her browser and
#: every message waits for the person's signature. Inked when the person confirms the piece.
WEB_LABELS: dict[ChannelKind, str] = {"mail_web": "Business mail", "bio": "Bio links", "comment": "Comments"}
#: The channels the person sends every message on themselves (ADR 0097): no account to connect, the
#: twin learns from a chat they exported. Inked when a chat is dropped in.
BY_HAND_LABELS: dict[str, str] = {"whatsapp": "WhatsApp"}
#: Every channel a twin may hold, in plain words.
CHANNEL_LABELS: dict[str, str] = {
    str(k): v for k, v in (*LABELS.items(), *WEB_LABELS.items(), *BY_HAND_LABELS.items())
}
#: What a web channel may touch, in plain words.
WEB_SCOPE: dict[ChannelKind, str] = {
    "mail_web": "only messages you sign, from your mailbox in her browser",
    "bio": "opens a creator's bio link; you send the message yourself",
    "comment": "only comments you sign, under a creator's track",
}
#: Places that fill from a working slip; her pieces there would claim what the person did not do.
SLIP_PLACES = frozenset({"knowledge", "chores", "autonomy", "memory"})
#: What a Notion channel may touch, in plain words.
NOTION_SCOPE = "the pages you picked, and its practice page"
#: The piece that says what it is for when that was agreed before the twin was made (`begun`).
AGREED = "p_purpose"
#: What her frame adds then: the person signed those words, so they are not asked for them again.
AGREED_FRAME = (
    "### Agreed before you began\n"
    'The person signed for this twin with these words of yours: "{why}" Never ask what it is for, nor on '
    "which channel it writes while one stands on the sketch; an account still has to be connected. Begin "
    "with who it speaks as."
)
#: The name of a Project a twin made for itself, until the setup names the twin.
NEW_TWIN = "New twin"

RULES = (
    "## Setting up a twin with the person\n"
    "The person is making a twin: a clone that writes messages as them, on Gmail, Outlook, Slack and "
    "Notion, or through "
    "their browser (business mail, a creator's bio link, a comment under a track). Together "
    "you fill in its document, one place at a time. Use `sketch` to write what they told you and to "
    "propose what is missing; use `ask` for the next useful question. Some places fill from the "
    "working slip on their screen: signing in, their sent mail, the style dials, the Notion pages, "
    "the ready-made chores, how much it may send alone, and what it remembers. Ask about such a place "
    "and its slip opens; never write pieces there yourself.\n"
    "Rules:\n"
    "- At most one `ask` per reply, with 2 to 4 short suggested answers.\n"
    "- Never say or imply the twin is complete or ready. The person decides when to rehearse it.\n"
    "- Write the person's own words with `quote` set to their exact words; anything else you add is "
    "your proposal, and the person confirms it on screen.\n"
    "- Its voice is learned only from mail the person wrote. Never write an example message, and add "
    "a voice piece only in the person's own words.\n"
    "- Keep your line to one or two short sentences. Never mention tools, ids or places by name."
)


def _tool(name: str, description: str, props: dict[str, str], required: list[str]) -> dict[str, Any]:
    return {
        "type": "function",
        "function": {
            "name": name,
            "description": description,
            "parameters": {
                "type": "object",
                "properties": {k: {"type": "string", "description": v} for k, v in props.items()},
                "required": required,
            },
        },
    }


def piece_tool() -> dict[str, Any]:
    return _tool(
        "sketch",
        "Change the twin's document at once: add a piece, change or remove one of your proposals, or "
        "set a style dial in the person's own words. Pieces never move; a new one goes last in its place.",
        {
            "op": "add, change, remove or dial",
            "id": "The piece's id (add: optional, one is given if empty; change and remove: required)",
            "place": f"{', '.join(PLACES)} (add: required)",
            "kind": f"{', '.join(KINDS)} (add: required): name and purpose sit in who; gmail, outlook, "
            "slack, whatsapp (a chat they export; they send its messages themselves), notion, mail_web "
            "(business mail in the browser), bio (a creator's bio link) and comment (under a track) are "
            "the channels; everything else is a line",
            "label": f"A few plain words, at most {LABEL_MAX} characters (add: required)",
            "detail": "An optional second line",
            "quote": "add or dial: the person's exact words this comes from (3 words or more)",
            "dial": f"dial: one of {', '.join(style.DIAL_IDS)}",
            "value": "dial: 1 to 5",
        },
        ["op"],
    )


def ask_tool() -> dict[str, Any]:
    return _tool(
        "ask",
        "Ask the person one question about one place, with 2 to 4 short suggested answers. At most one "
        "per reply. The working slip that place needs opens beside it.",
        {
            "place": ", ".join(PLACES),
            "text": f"The question, at most {ASK_TEXT_MAX} characters",
            "suggestions": "2 to 4 short answers, separated by ' | '",
        },
        ["place", "text", "suggestions"],
    )


def _arg(call: ToolCall, key: str) -> str:
    value = call.arguments.get(key)
    return "" if value is None else str(value).strip()


def connected(daemon: Daemon, kind: ConnectorKind) -> bool:
    return daemon.connectors.connection(kind)["status"] == "connected"


def channel_kinds(nodes: list[SketchNode]) -> list[ChannelKind]:
    """Every channel on the sketch: the connected accounts and the web channels."""
    return [
        cast("ChannelKind", n["kind"])
        for n in nodes
        if str(n["slot"]) == "channels" and str(n["kind"]) in CHANNEL_LABELS
    ]


def connector_kinds(nodes: list[SketchNode]) -> list[ConnectorKind]:
    """The connected-account channels on the sketch."""
    return [c for k in channel_kinds(nodes) for c in CHANNEL_KINDS if c == k]


def web_only(nodes: list[SketchNode]) -> bool:
    """The twin speaks only on web channels, so it has no Gmail to learn a voice from."""
    kinds = channel_kinds(nodes)
    return bool(kinds) and not any(k in LABELS for k in kinds)


def panel(
    daemon: Daemon, twin_id: str, place: str, nodes: list[SketchNode]
) -> tuple[SetupPanel, ConnectorKind | None] | None:
    """The working slip a question about `place` needs, worked out from where the twin stands."""
    if place == "channels":
        wanted: list[ConnectorKind] = connector_kinds(nodes) or ([] if channel_kinds(nodes) else ["gmail"])
        for kind in wanted:
            if not connected(daemon, kind):
                return "connect", kind
        return None
    if place == "voice":
        if web_only(nodes):  # no Gmail: its voice is what the person pastes on the samples slip
            return "samples", None
        speaking = [k for k in connector_kinds(nodes) if k in SPEAKING] or ["gmail"]
        rows = daemon.twins.rows("samples", twin_id)
        pasted = any(r.get("pasted") and not r.get("channel") for r in rows)  # these need no account
        if not pasted and not any(connected(daemon, k) for k in speaking):
            return "connect", speaking[0]
        return ("style", None) if any(r.get("picked") for r in rows) else ("samples", None)
    if place == "knowledge":
        if web_only(nodes):  # no Notion: what it knows is said in the conversation (the business, the offer)
            return None
        return ("pages", None) if connected(daemon, "notion") else ("connect", "notion")
    slips: dict[str, SetupPanel] = {"chores": "chores", "autonomy": "autonomy", "memory": "memory"}
    return (slips[place], None) if place in slips else None


def sync(daemon: Daemon, twin_id: str) -> list[PieceOp]:
    """Inks each channel piece whose account is connected (the person signed in: that is their act,
    no quote needed), names the account on it, and opens the twin's channel there at Assist. A web
    channel has no account: the person inks its piece themselves (`confirm`), and its channel then
    opens at Assist, where it stays (a web channel's message always waits for a signature)."""
    twins = daemon.twins
    row = twins.row(twin_id)
    sketch = twins.sketch(twin_id)
    ops: list[PieceOp] = []
    for node in sketch["nodes"]:
        if str(node["slot"]) != "channels":
            continue
        if str(node["kind"]) in WEB_LABELS:
            web = cast("ChannelKind", node["kind"])
            if node["confirmed"] and twins.one("channels", twin_id, web) is None:
                opened = {"autonomy": "assist", "bar": BAR_DEFAULT, "scope": WEB_SCOPE[web]}
                twins.save("channels", twin_id, row["space_id"], web, opened)
            continue
        if str(node["kind"]) in BY_HAND_LABELS:
            kept = twins.one("channels", twin_id, str(node["kind"]))
            chats = kept.get("chats") if kept is not None else None
            if isinstance(chats, dict) and chats and not (node["origin"] == "you" and node["confirmed"]):
                node["origin"], node["confirmed"] = "you", True  # dropping a chat in is their act
                node["detail"] = f"{len(chats)} exported chat{'s' if len(chats) != 1 else ''}"
                node.pop("quote", None)
                ops.append({"op": "change", "piece": piece(node)})
            continue
        if str(node["kind"]) not in LABELS:
            continue
        kind = cast("ConnectorKind", node["kind"])
        conn = daemon.connectors.connection(kind)
        if conn["status"] != "connected":
            continue
        if twins.one("channels", twin_id, kind) is None:
            body: dict[str, Any] = {"autonomy": "assist", "bar": BAR_DEFAULT}
            if kind == "notion":
                body["scope"] = NOTION_SCOPE
            twins.save("channels", twin_id, row["space_id"], kind, body)
            if row["state"] == "live":  # as going live does for each connected channel (ADR 0008)
                daemon.connectors.set_writes(kind, True)
        account = conn.get("account", "")
        if node["origin"] == "you" and node["confirmed"] and (not account or node.get("detail") == account):
            continue
        node["origin"], node["confirmed"] = "you", True
        if account:
            node["detail"] = account
        node.pop("quote", None)
        ops.append({"op": "change", "piece": piece(node)})
    if ops:
        twins.put(twin_id, sketch=sketch)
    return ops


class TwinDesign(SketchDesign):
    """One setup turn over one twin, on the twin's rubric. Ledgered on surface `twin`."""

    surface: ClassVar[Surface] = "twin"
    rules: ClassVar[str] = RULES
    subject: ClassVar[str] = "the twin"

    def __init__(self, daemon: Daemon, twin_id: str) -> None:
        twins = daemon.twins
        row = twins.row(twin_id)
        super().__init__(
            daemon,
            TWIN_RUBRIC,
            twins.sketch(twin_id),
            row["need"],
            row["space_id"],
            frozenset(),
            twins.asked(twin_id),
        )
        self.twin_id = twin_id
        self.dialled: dict[str, int] = {}
        self.twin_ask: TwinAsk | None = None

    # --- what run_turn asks -----------------------------------------------------------------------

    def tools(self) -> list[dict[str, Any]]:
        return [piece_tool(), ask_tool()]

    @property
    def progressed(self) -> bool:
        return super().progressed or bool(self.dialled)

    def frame(self) -> str:
        # a twin the person began themselves has their own words for it (`need`) and nothing signed before
        signed = [n for n in self.sketch["nodes"] if n["id"] == AGREED and not self.need]
        agreed = [AGREED_FRAME.format(why=n.get("detail") or n["label"]) for n in signed]
        return "\n".join([super().frame(), *agreed, self._slips()])

    def call(self, call: ToolCall) -> tuple[str, list[dict[str, Any]]]:
        args = dict(call.arguments)
        if "place" in args and "slot" not in args:
            args["slot"] = args.pop("place")
        call = ToolCall(call.id, call.name, args)
        if call.name == "sketch":
            refused = self._refused(call)
            if refused:
                return f"Not written: {refused} The twin is unchanged.", []
            if _arg(call, "op").lower() == "dial":
                return self._dial(call)
            if _arg(call, "slot") == "channels":
                args.pop("quote", None)  # a channel is the person's once they sign in, not by a quote
                call = ToolCall(call.id, call.name, args)
        result, events = super().call(call)
        return result, [self._wire(e) for e in events]

    def fallback(self) -> str:
        return self.ask["text"] if self.ask is not None else "I changed the twin."

    def settle(self) -> list[dict[str, Any]]:
        """Stores the pieces, the questions asked, the open question and the dials set in the person's
        words; then inks a channel this reply added for an account already connected, and readies the
        slip the question opens. Answers the closing `sketch` (when it inked) and `coverage`."""
        from athena.twins import panels  # panels reads this module's sync and panel

        twins = self.daemon.twins
        named = name_of(twins.sketch(self.twin_id))
        twins.put(self.twin_id, sketch=self.sketch, asked=self.asked_after(), ask=self.twin_ask)
        space_id = self.space_id
        rename_project(self.daemon, self.twin_id, named)
        for dial_id, value in self.dialled.items():
            twins.save("dials", self.twin_id, space_id, dial_id, {"value": value, "source": "you"})
        inked = sync(self.daemon, self.twin_id)
        if self.twin_ask is not None:
            panels.prepare(self.daemon, self.twin_id, self.twin_ask.get("panel"))
        cov = coverage(twins.sketch(self.twin_id))
        out: list[dict[str, Any]] = []
        if inked:
            out.append({"type": "sketch", "ops": inked})
        out.append({"type": "coverage", "coverage": cov, "ready": ready(cov), "readiness": readiness(cov)})
        return out

    # --- the twin's own rules -----------------------------------------------------------------------

    def _refused(self, call: ToolCall) -> str:
        op = _arg(call, "op").lower()
        if op not in ("add", "change", "remove", "dial"):
            return "the op is add, change, remove or dial."
        if op == "remove" and not _arg(call, "id"):
            return "a remove needs the piece's id."
        place = _arg(call, "slot")
        if op in ("add", "change") and place in SLIP_PLACES:
            return f"{place} fills from the working slip; ask about it and the slip opens."
        if op == "add" and place == "voice" and not self._quoted(_arg(call, "quote")):
            return "its voice is learned only from the person's mail or their own words; quote them."
        return ""

    def _dial(self, call: ToolCall) -> tuple[str, list[dict[str, Any]]]:
        dial_id = _arg(call, "dial")
        try:
            value = int(_arg(call, "value"))
        except ValueError:
            value = 0
        if dial_id not in style.DIAL_IDS or not style.valid(value):
            return f"Not set: name one of {', '.join(style.DIAL_IDS)} and a value from 1 to 5.", []
        if not self._quoted(_arg(call, "quote")):
            return "Not set: a dial changes in the person's own words (quote them), or on the dials.", []
        self.dialled[dial_id] = value
        chosen = {
            r["id"]: (int(r["value"]), r["source"]) for r in self.daemon.twins.rows("dials", self.twin_id)
        }
        chosen.update({d: (v, "you") for d, v in self.dialled.items()})
        whole: StyleDial = next(d for d in style.dials(chosen) if d["id"] == dial_id)
        return f"Set {dial_id} to {value}, in the person's words.", [
            {"type": "sketch", "ops": [{"op": "dial", "dial": whole}]}
        ]

    def _wire(self, event: dict[str, Any]) -> dict[str, Any]:
        """A sketch or ask line of the shaping machinery in the twin's own shapes."""
        if event["type"] == "sketch":
            ops = [{"op": op["op"], "piece": piece(op["node"])} for op in event["ops"] if "node" in op]
            return {"type": "sketch", "ops": ops}
        if event["type"] == "ask":
            ask = event["ask"]
            out: TwinAsk = {
                "place": ask["slot"],
                "text": ask["text"],
                "suggestions": ask["suggestions"],
                "follow_up": ask["follow_up"],
            }
            slip = panel(self.daemon, self.twin_id, ask["slot"], self.sketch["nodes"])
            if slip is not None:
                out["panel"] = slip[0]
                if slip[1] is not None:
                    out["channel"] = slip[1]
            self.twin_ask = out
            return {"type": "ask", "ask": out}
        return event

    def _slips(self) -> str:
        """What the working slips hold now, so her next question follows from them."""
        twins, daemon = self.daemon.twins, self.daemon
        lines = ["### What the working slips hold now"]
        for kind in CHANNEL_KINDS:
            conn = daemon.connectors.connection(kind)
            said = (
                f"connected as {conn.get('account', 'an account')}"
                if conn["status"] == "connected"
                else "not connected"
            )
            lines.append(f"- {LABELS[kind]}: {said}")
        samples = twins.rows("samples", self.twin_id)
        sent = [s for s in samples if not s.get("pasted")]
        picked = sum(bool(s.get("picked")) for s in sent)
        lines.append(f"- Sent mail it learns its voice from: {picked} picked of {len(sent)} listed")
        pasted: dict[str, int] = {}
        for s in samples:
            if s.get("pasted"):
                where = CHANNEL_LABELS[s["channel"]].lower() if s.get("channel") else "the voice as a whole"
                pasted[where] = pasted.get(where, 0) + 1
        lines += [f"- Messages the person pasted for {where}: {n}" for where, n in pasted.items()]
        titles = [p["title"] for p in twins.rows("pages", self.twin_id) if p.get("picked")]
        lines.append("- Notion pages it may answer from:" + (" (none picked)" if not titles else ""))
        if titles:
            lines.append(wrap_untrusted("\n".join(titles), "notion"))
        chores = [r["id"] for r in twins.rows("chores", self.twin_id)]
        lines.append(f"- Ready-made chores picked: {', '.join(chores) or 'none'}")
        for ch in twins.rows("channels", self.twin_id):
            if ch["id"] in WEB_LABELS:
                lines.append(f"- {WEB_LABELS[ch['id']]}: every message waits for the person's signature")
            else:
                grant = ch.get("grant") if isinstance(ch.get("grant"), dict) else None
                limit = f", up to {grant['sends']} messages until {grant['until']}" if grant else ""
                lines.append(f"- {LABELS[ch['id']]} may send alone: {ch['autonomy']}, bar {ch['bar']}{limit}")
        kept = sum(r.get("keep") is True for r in twins.rows("memory", self.twin_id))
        lines.append(f"- Facts about the person it keeps: {kept}")
        return "\n".join(lines)


# --- the flow -------------------------------------------------------------------------------------


def not_busy(daemon: Daemon, space_id: str) -> None:
    if daemon.busy.running(space_id):
        raise ApiError("space_busy", "Athena is still working on this twin; try again when she is done")


def begun(why: str, channels: Sequence[ChannelKind]) -> Sketch:
    """Where the setup of a twin the person signed for begins: what it is for, in her words and agreed by
    their signature (ADR 0028), and each line as her proposal, which only connecting it makes theirs."""
    label = cut(why, LABEL_MAX)
    purpose = {"id": AGREED, "slot": "who", "kind": "purpose", "label": label}
    if label != why:
        purpose["detail"] = why
    lines = [{"id": f"p_{k}", "slot": "channels", "kind": k, "label": CHANNEL_LABELS[k]} for k in channels]
    ops: list[Any] = [{"op": "add", "node": node} for node in (purpose, *lines)]
    sketch, _ = sketches.apply(sketches.empty(), ops, TWIN_RUBRIC)
    sketch["nodes"][0]["confirmed"] = True
    return sketch


def create(daemon: Daemon, space_id: Any, sketch: Sketch | None = None) -> str:
    """A new twin at `setting_up` in a Project (never core): one that is kept, open and has no twin. With
    `space_id` "" the twin makes its own Project, named "New twin" until the setup names the twin."""
    if not isinstance(space_id, str):
        raise ApiError("bad_request", 'send the twin\'s project, or "" for a new one')
    if space_id != "":
        daemon.spaces.get(space_id)  # unknown_ref when absent
        if daemon.spaces.is_need(space_id):
            raise ApiError("bad_request", said("twins.unkept"), status=409)
        daemon.spaces.ensure_open(space_id, "nothing starts in it")
        return daemon.twins.create(space_id, sketch)
    made = daemon.spaces.create({"name": NEW_TWIN})["id"]
    try:
        twin_id = daemon.twins.create(made)
    except ApiError:
        daemon.spaces.erase(made)
        raise
    daemon.events.publish({"type": "space_changed", "space_id": made})
    return twin_id


def name_of(sketch: Sketch) -> str:
    """The twin's name: its latest `name` piece, or ""."""
    return next((n["label"] for n in reversed(sketch["nodes"]) if str(n["kind"]) == "name"), "")


def rename_project(daemon: Daemon, twin_id: str, before: str) -> None:
    """The setup's name renames the twin's Project while the Project still carries the twin's first
    name ("New twin") or its name before this change: a Project the person named stays theirs."""
    row = daemon.twins.row(twin_id)
    name = cut(name_of(daemon.twins.sketch(twin_id)), NAME_MAX)
    space = daemon.spaces.get(row["space_id"])
    if not name or name == space["name"] or space["name"] not in (NEW_TWIN, cut(before, NAME_MAX)):
        return
    daemon.spaces.update(row["space_id"], {"name": name})
    daemon.events.publish({"type": "space_changed", "space_id": row["space_id"]})


def say(
    daemon: Daemon, engine: Engine, twin_id: str, text: str, choice: str | None
) -> Iterator[dict[str, Any]]:
    """One setup turn: TurnEvents plus the twin's `sketch`, `ask` and `coverage`. Validates before
    returning. The first say carries what the twin is for, in the person's words; afterwards the person
    types or picks one of her suggestions (kept as picked: their agreement, not their words), not both."""
    row = daemon.twins.row(twin_id)
    text, picked = text.strip(), (choice or "").strip()
    if text and picked:
        raise ApiError("bad_request", "send what you typed or the answer you picked, not both")
    words = text or picked
    if not words:
        raise ApiError("bad_request", "say something, or pick one of her suggestions")
    if len(words) > TEXT_MAX:
        raise ApiError("bad_request", f"say it in at most {TEXT_MAX} characters")
    not_busy(daemon, row["space_id"])
    known = any(str(n["kind"]) == "purpose" for n in daemon.twins.sketch(twin_id)["nodes"])
    if not row["need"] and not known:
        if picked or len(words) > NEED_MAX:
            raise ApiError("bad_request", f"first say what the twin is for, in 1 to {NEED_MAX} characters")
        daemon.twins.put(twin_id, need=words)
    inked = sync(daemon, twin_id)
    design = TwinDesign(daemon, twin_id)
    turn = run_turn(daemon, engine, words, row["space_id"], design=design, picked=bool(picked))
    # ADR 0050: numbered again with the channels' line in it, so the stream counts every line it sends.
    return regions.stamp(_after_start(turn, inked))


def _after_start(events: Iterator[dict[str, Any]], inked: list[PieceOp]) -> Iterator[dict[str, Any]]:
    """The turn's `start`, then the channels the person connected since her last reply, then the turn."""
    for event in events:
        yield event
        if event["type"] == "start" and inked:
            yield {"type": "sketch", "ops": inked}


def confirm(daemon: Daemon, twin_id: str, piece_ids: list[str]) -> None:
    """The person inks her proposals. A connected account's channel is inked by connecting it, not
    here; a web channel has no account, so the person inks it here and its channel opens."""
    row = daemon.twins.row(twin_id)
    not_busy(daemon, row["space_id"])
    sync(daemon, twin_id)
    sketch = daemon.twins.sketch(twin_id)
    for node in sketch["nodes"]:
        if (
            node["id"] in piece_ids
            and str(node["slot"]) == "channels"
            and str(node["kind"]) not in WEB_LABELS
            and not node["confirmed"]
        ):
            raise ApiError("bad_request", f"{node['label']} is yours once you connect it")
    try:
        inked, _ = sketches.confirm(sketch, piece_ids)
    except SketchError as e:
        raise ApiError("bad_request", str(e)) from e
    daemon.twins.put(twin_id, sketch=inked)
    sync(daemon, twin_id)


def drop(daemon: Daemon, twin_id: str, piece_ids: list[str]) -> None:
    """The person rubs out her unconfirmed proposals."""
    row = daemon.twins.row(twin_id)
    not_busy(daemon, row["space_id"])
    try:
        kept, _ = sketches.drop(daemon.twins.sketch(twin_id), piece_ids)
    except SketchError as e:
        raise ApiError("bad_request", str(e)) from e
    daemon.twins.put(twin_id, sketch=kept)


# --- pieces a slip owns ------------------------------------------------------------------------------


def own_pieces(daemon: Daemon, twin_id: str, place: str, prefix: str, wanted: list[dict[str, Any]]) -> None:
    """The pieces in `place` whose id starts with `prefix` become `wanted` (each `{id, label, detail?,
    evidence?}`, the person's): a piece no longer wanted goes, a new one goes last, one kept stays
    where it is with its words brought up to date. A slip is the person's own act, so its pieces are ink."""
    sketch = daemon.twins.sketch(twin_id)
    want = {w["id"]: w for w in wanted}
    nodes: list[SketchNode] = []
    for node in sketch["nodes"]:
        if node["slot"] != place or not node["id"].startswith(prefix):
            nodes.append(node)
        elif node["id"] in want:
            nodes.append(_node(place, want[node["id"]]))
    have = {n["id"] for n in nodes}
    sketch = {"nodes": nodes, "edges": []}
    for w in wanted:
        if w["id"] in have:
            continue
        try:
            sketch, _ = sketches.apply(sketch, [{"op": "add", "node": _node(place, w)}], TWIN_RUBRIC)
        except SketchError as e:  # a bug in the slip's own words, not the person's
            raise ApiError("bad_request", str(e)) from e
        added = sketch["nodes"][-1]  # the sketch makes every added node pencil; the slip inks its own
        added["origin"], added["confirmed"] = "you", True
        if w.get("evidence"):
            cast("dict[str, Any]", sketch["nodes"][-1])["evidence"] = list(w["evidence"])
    daemon.twins.put(twin_id, sketch=sketch)


def _node(place: str, w: dict[str, Any]) -> SketchNode:
    node = cast(
        "SketchNode",
        {
            "id": w["id"],
            "kind": "line",
            "slot": place,
            "label": cut(w["label"], LABEL_MAX),
            "origin": "you",
            "confirmed": True,
        },
    )
    if w.get("detail"):
        node["detail"] = w["detail"]
    if w.get("evidence"):
        cast("dict[str, Any]", node)["evidence"] = list(w["evidence"])
    return copy.deepcopy(node)


def cut(text: str, n: int) -> str:
    flat = " ".join(text.split())
    return flat if len(flat) <= n else flat[: n - 1].rstrip(" ,;:.-") + "…"
