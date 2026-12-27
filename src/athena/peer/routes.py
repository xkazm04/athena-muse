"""The routes another device calls on the peer listener (ADR 0017, "Data & API").

``GET /peer/hello`` (token)
    ``{device_id, name, beacon, window_open, vitals, look}`` - who this is and what it is doing.
    ``vitals`` is this PC's snapshot (``VitalsView``) or ``null`` before its first reading; ``look``
    is Settings' look (nothing else of Settings) or ``null``, which the
    phone page paints on itself.

``POST /peer/pair/request`` (open, address-gated)
    ``{pairing_id, nonce}`` from a phone's QR, or ``{code}`` typed on a PC, plus ``name``,
    ``kind``, ``device_id`` (a PC's own ``dev_`` id; ``null`` for a phone) and
    ``requested_grants``. Files the window's one pending record and publishes ``pair.requested``.
    Answers ``{pairing_id, claim_secret, state: "pending", expires_at, device_id, name}`` - the
    last two this device's, so the requester can say whom it is waiting on.

``POST /peer/pair/claim`` (open, address-gated)
    ``{pairing_id, nonce}`` or ``{code, claim_secret}``. ``202 {"state": "pending"}`` until a person
    answers; once approved, ``{token, peer_id, device_id, name, pair_back}`` exactly once; then
    ``410 claim_spent``, which is logged by pairing id and nothing else. ``pair_back`` is
    ``{device_id, name, requested_grants}`` when the claimer is a PC - this device asking to be let
    in there in return, with the grants its person just gave - and ``null`` for a phone.

``POST /peer/pair/back`` (token)
    ``{token, port}`` - the token the other PC's person minted for this device, delivered by that
    PC after its own approval. Sealed as this device's key for that peer (:class:`PeerKeys`), with
    the reach address taken from the connection itself, never from the body.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from athena.peer.listener import PeerRequest, PeerRoute, log, peer_error, peer_of
from athena.peer.pairing import PairingRefused

if TYPE_CHECKING:
    from athena.peer.listener import PeerHost, Reply

__all__ = ["peer_routes"]

#: The longest token ``/peer/pair/back`` accepts. A minted one is 43 characters.
MAX_TOKEN_CHARS = 256


def hello(host: PeerHost, request: PeerRequest) -> Reply:
    me = host.identity.identity
    more: dict[str, Any] = {}
    asks = request.peer
    for part in host.hello_to_pc if asks is not None and asks.kind == "pc" else ():
        try:
            more |= part()
        except Exception as exc:  # one part's trouble never makes this computer look asleep
            log(f"a part of the hello raised {type(exc).__name__}")
    return 200, {
        **more,
        "ok": True,
        "device_id": me.device_id,
        "name": me.name,
        "beacon": host.beacon,
        "window_open": host.pairings.window_open(),
        "vitals": host.presence.own(),
        "setup_phase": host.setup_phase(),
        "look": host.look(),
    }


def _text(body: Any, key: str) -> str:
    value = body.get(key)
    return value if isinstance(value, str) else ""


#: The refusals that say someone without the means is trying the pairing doors (audited).
PRE_TRUST_REFUSALS = frozenset({"wrong_code", "wrong_nonce", "wrong_secret", "window_taken"})


def _refused(host: PeerHost, request: PeerRequest, refusal: PairingRefused) -> Reply:
    if refusal.status == 202:
        return 202, {"ok": True, "state": "pending"}
    address = request.client
    if refusal.error in PRE_TRUST_REFUSALS:
        host.audit.refusal(refusal.error, address=address, pairing_id=_text(request.body, "pairing_id"))
    return peer_error(refusal.status, refusal.error, refusal.detail, state=refusal.state)


def pair_request(host: PeerHost, request: PeerRequest) -> Reply:
    body = request.body
    grants = body.get("requested_grants")
    device_id = body.get("device_id")
    if grants is not None and not isinstance(grants, list):
        return peer_error(400, "bad_request", "requested_grants must be a list")
    if device_id is not None and not isinstance(device_id, str):
        return peer_error(400, "bad_request", "device_id must be a string or null")
    try:
        record, secret = host.pairings.request(
            pairing_id=_text(body, "pairing_id"),
            nonce=_text(body, "nonce"),
            code=_text(body, "code"),
            claim_secret=_text(body, "claim_secret"),
            name=body.get("name"),
            kind=_text(body, "kind"),
            device_id=device_id,
            requested_grants=list(grants or []),
            address=request.client,
        )
    except PairingRefused as refusal:
        return _refused(host, request, refusal)
    except ValueError as exc:
        return peer_error(400, "bad_request", str(exc))
    view = host.pending_view(record)
    host.publish("pair.requested", pending=view)
    me = host.identity.identity
    return 200, {
        "ok": True,
        "pairing_id": record.pairing_id,
        "claim_secret": secret,
        "state": record.state,
        "expires_at": view["expires_at"],
        "device_id": me.device_id,
        "name": me.name,
    }


def pair_claim(host: PeerHost, request: PeerRequest) -> Reply:
    body = request.body
    try:
        record = host.pairings.claim(
            pairing_id=_text(body, "pairing_id"),
            nonce=_text(body, "nonce"),
            code=_text(body, "code"),
            claim_secret=_text(body, "claim_secret"),
        )
    except PairingRefused as refusal:
        if refusal.error == "claim_spent":
            pairing = _text(body, "pairing_id") or "(by code)"
            log(f"claim_spent: a second claim of {pairing} was refused")
            host.audit.record(
                "claim_spent",
                pairing_id=_text(body, "pairing_id") or None,
                address=request.client,
            )
        return _refused(host, request, refusal)
    row = host.registry.get(record.peer_id or "")
    if row is None:
        # Revoked between the approval and the claim: the token admits nobody, so it is not given.
        return peer_error(410, "pairing_expired", "the approval was withdrawn", state="expired")
    me = host.identity.identity
    pair_back = None
    if record.kind == "pc" and record.device_id is not None:
        pair_back = {
            "device_id": me.device_id,
            "name": me.name,
            "requested_grants": list(record.granted),
        }
    host.audit.record(
        "claim",
        pairing_id=record.pairing_id,
        peer_id=row.peer_id,
        kind=record.kind,
        address=request.client,
    )
    host.publish("peer.changed", peer_id=row.peer_id)
    return 200, {
        "ok": True,
        "token": record.token,
        "peer_id": row.peer_id,
        "device_id": me.device_id,
        "name": me.name,
        "pair_back": pair_back,
    }


def pair_back(host: PeerHost, request: PeerRequest) -> Reply:
    row = peer_of(request)
    if row.kind != "pc":
        return peer_error(403, "bad_request", "only a computer pairs back")
    token = request.body.get("token")
    port = request.body.get("port")
    if not isinstance(token, str) or not 20 <= len(token) <= MAX_TOKEN_CHARS:
        return peer_error(400, "bad_request", "token must be a minted peer token")
    if isinstance(port, bool) or not isinstance(port, int) or not 1 <= port <= 65535:
        return peer_error(400, "bad_request", "port must be a port number")
    client = request.client
    url = f"http://{f'[{client}]' if ':' in client else client}:{port}"
    host.keys.keep(row.peer_id, url, token)
    host.publish("peer.changed", peer_id=row.peer_id)
    return 200, {"ok": True}


def peer_routes(host: PeerHost) -> list[PeerRoute]:
    return [
        PeerRoute("GET", "/peer/hello", lambda request: hello(host, request)),
        PeerRoute("POST", "/peer/pair/request", lambda request: pair_request(host, request), open=True),
        PeerRoute("POST", "/peer/pair/claim", lambda request: pair_claim(host, request), open=True),
        PeerRoute("POST", "/peer/pair/back", lambda request: pair_back(host, request)),
    ]
