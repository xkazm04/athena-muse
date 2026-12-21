"""The daemon's connected accounts: the vault and its services, worded for the screen (ADR 0008).

This is the `connectors` part on `Daemon`. The routes call it for the contract shapes
(`ConnectionList`, `Connection`, `ConnectFlow`); the twins package calls it for the services (Gmail
reads and sends, Notion pages) and for the writes switch. Every sentence a surface can see is
written here in plain words, from the vault's record and never from a value: a `Connection` has no
field that could hold a credential.

The vault lives under `<data_dir>/connectors/`. A daemon with no data dir (tests) keeps nothing on
disk and reaches nothing: its vault holds records and credentials in memory, its transport refuses
every call and it opens no browser, so a test must hand in a fake provider to connect anything.
"""

from __future__ import annotations

from collections.abc import Mapping
from pathlib import Path
from typing import cast

from athena.connectors.oauth import OAuthFlow
from athena.connectors.service import Service, services_for
from athena.connectors.vault import (
    CodeRefused,
    ConnectionRecord,
    CredentialRefused,
    NoAnswer,
    NoSeal,
    Vault,
    VaultError,
)
from athena.contracts import (
    ChannelStatus,
    ConnectBody,
    ConnectFlow,
    Connection,
    ConnectionList,
    ConnectorKind,
    ConnectState,
)
from athena.errors import ApiError
from athena.receipts import Receipts

#: The kinds this version connects (ADR 0097: Outlook and Slack, on the person's own app). The others
#: the contract names answer 501 with the reason, and the list of connections leaves them out (ADR 0084).
KINDS: tuple[ConnectorKind, ...] = ("gmail", "notion", "outlook", "slack")
#: WhatsApp has no door for a personal account (ADR 0097): a twin learns its voice from a chat the person
#: exports and drops in (`POST /twins/{id}/import`), and the person sends its drafts themselves.
PLANNED_KINDS: dict[ConnectorKind, str] = {
    "whatsapp": (
        "Not built: WhatsApp offers no way in for a personal account, so there is nothing to connect. "
        "Drop in a chat you exported instead; the twin learns your voice from it, and you send its drafts "
        "yourself."
    ),
}
#: The kinds that connect with a pasted key, and the ones that sign in on the provider's own page.
KEY_KINDS: tuple[ConnectorKind, ...] = ("notion", "slack")
LABELS: dict[ConnectorKind, str] = {
    "gmail": "Gmail",
    "notion": "Notion",
    "outlook": "Outlook",
    "slack": "Slack",
}
#: Who the person signs in with, per kind that signs in.
SIGN_IN: dict[ConnectorKind, str] = {"gmail": "Google", "outlook": "Microsoft"}
SECRET_MAX = 512  # a pasted key, a client id or a client secret

PHASES: dict[str, ConnectState] = {
    "awaiting_consent": "waiting",
    "exchanging": "exchanging",
    "done": "done",
    "failed": "failed",
}

NO_SEAL = "This computer has no safe place to keep a sign-in, so nothing was connected."
NO_CLIENT = "Paste the client id and the client secret of your own Google client first."
NO_APP = "Paste the client id of your own Microsoft app registration first."


def _offline(
    method: str, url: str, headers: Mapping[str, str], body: bytes | None, timeout: float
) -> tuple[int, bytes]:
    raise VaultError("a daemon with no data dir reaches no service")


def _no_browser(url: str) -> bool:
    return False


class Connectors:
    def __init__(self, vault: Vault) -> None:
        self.vault = vault
        self.services: dict[str, Service] = services_for(vault)

    @classmethod
    def open(cls, data_dir: Path | None) -> Connectors:
        if data_dir is None:
            return cls(Vault(None, transport=_offline, open_browser=_no_browser))
        return cls(Vault(data_dir / "connectors"))

    def service(self, kind: ConnectorKind) -> Service:
        return self.services[kind]

    def keep_receipts(self, receipts: Receipts) -> None:
        """Every write through these services keeps its receipt here when no choke point said who is
        acting (ADR 0041)."""
        for service in self.services.values():
            service.witness = receipts

    def close(self) -> None:
        self.vault.close()

    # -- what a surface sees ------------------------------------------------------------------------

    def connections(self) -> ConnectionList:
        return {"connections": [self.connection(kind) for kind in KINDS]}

    def connection(self, kind: ConnectorKind) -> Connection:
        rec = self.vault.record(kind)
        out: Connection = {"kind": kind, "status": _status(rec), "writes": rec.writes_enabled}
        if rec.status != "disconnected":
            if rec.identity:
                out["account"] = rec.identity
            checked = max(rec.health_at, rec.attempt_at)
            if checked:
                out["last_checked"] = checked
        problem = self._problem(kind, rec)
        if problem:
            out["problem"] = problem
        guide = self.vault.spec(kind).auth.guide
        if rec.status != "connected" and guide:
            out["guide"] = guide
        return out

    def _problem(self, kind: ConnectorKind, rec: ConnectionRecord) -> str:
        label = self.vault.spec(kind).label
        if self.vault.records_notice:
            return self.vault.records_notice
        if not self.vault.seal_kind:
            return NO_SEAL
        if rec.status == "needs_reauth":
            if kind in SIGN_IN:
                return f"{SIGN_IN[kind]} asked you to sign in again."
            return f"{label} needs to be connected again."
        if rec.status != "connected":
            return ""
        if rec.health == "broken":
            if kind in KEY_KINDS:
                return f"{label} stopped accepting the key at the last check. Paste a new one."
            return f"{label} turned Athena away at the last check."
        if rec.attempt_detail:
            return f"The last check could not reach {label}. It is still connected."
        if rec.notice:
            return (
                f"Connected as {rec.identity or 'an account the service did not name'}. Writing was "
                "turned off, because it had been allowed for another account."
            )
        return ""

    # -- connecting ---------------------------------------------------------------------------------

    def connect(self, kind: ConnectorKind, body: ConnectBody) -> ConnectFlow:
        """Gmail and Outlook start the provider's sign-in in the browser and answer `waiting`; Notion
        and Slack check the key at once and answer `done` or `failed`. A body that cannot be used is a
        400."""
        pasted = (body.get("client_id", ""), body.get("client_secret", ""), body.get("key", ""))
        if any(len(value) > SECRET_MAX for value in pasted):
            raise ApiError("bad_request", "That is too long to be what was asked for; check what you pasted.")
        if kind in KEY_KINDS:
            return self._connect_key(kind, body)
        if kind == "outlook":
            return self._connect_microsoft(body)
        return self._connect_google(body)

    def _connect_key(self, kind: ConnectorKind, body: ConnectBody) -> ConnectFlow:
        label = LABELS[kind]
        if "client_id" in body or "client_secret" in body:
            raise ApiError("bad_request", f"{label} connects with a key: paste the key, not a client.")
        key = body.get("key", "").strip()
        if not key:
            raise ApiError("bad_request", f"Paste your {label} key.")
        try:
            record = self.vault.connect_token(kind, key)
        except CredentialRefused:
            return _failed(f"{label} did not accept that key. Check that you copied all of it.")
        except NoSeal:
            return _failed(NO_SEAL)
        except VaultError:
            return _failed(f"{label} could not be reached. Check the internet connection and try again.")
        return _done(record.identity)

    def _connect_google(self, body: ConnectBody) -> ConnectFlow:
        if "key" in body:
            raise ApiError("bad_request", "Gmail connects by signing in with Google, not with a key.")
        client_id, secret = body.get("client_id", "").strip(), body.get("client_secret", "").strip()
        if bool(client_id) != bool(secret):
            raise ApiError("bad_request", "Paste both the client id and the client secret.")
        if not client_id and not self.vault.client_kept("gmail"):
            raise ApiError("bad_request", NO_CLIENT)
        try:
            flow = self.vault.connect_oauth(
                "gmail", client_id=client_id, client_secret=secret, reuse_client=not client_id
            )
        except NoSeal:
            return _failed(NO_SEAL)
        except VaultError:
            raise ApiError("bad_request", NO_CLIENT) from None
        return self._flow_view(flow)

    def _connect_microsoft(self, body: ConnectBody) -> ConnectFlow:
        """Outlook signs in with the person's own Microsoft app registration: a public client, so the
        client id is enough; a secret pasted beside it is kept and sent, never asked for (ADR 0097)."""
        if "key" in body:
            raise ApiError("bad_request", "Outlook connects by signing in with Microsoft, not with a key.")
        client_id, secret = body.get("client_id", "").strip(), body.get("client_secret", "").strip()
        if secret and not client_id:
            raise ApiError("bad_request", "Paste the client id with the secret.")
        if not client_id and not self.vault.client_kept("outlook"):
            raise ApiError("bad_request", NO_APP)
        try:
            flow = self.vault.connect_oauth(
                "outlook", client_id=client_id, client_secret=secret, reuse_client=not client_id
            )
        except NoSeal:
            return _failed(NO_SEAL)
        except VaultError:
            raise ApiError("bad_request", NO_APP) from None
        return self._flow_view(flow)

    def flow(self, kind: ConnectorKind) -> ConnectFlow:
        """Where a sign-in stands. A pasted key is checked inside its connect, so it is idle."""
        flow = self.vault.flows.for_connector(kind)
        return self._flow_view(flow) if flow is not None else {"state": "idle"}

    def _flow_view(self, flow: OAuthFlow) -> ConnectFlow:
        state = PHASES.get(flow.phase, "failed")
        who = SIGN_IN.get(cast("ConnectorKind", flow.connector_id), "the provider")
        if state == "waiting":
            return {
                "state": state,
                "detail": f"Finish signing in with {who} in your browser.",
                "url": flow.authorize_url,
            }
        if state == "exchanging":
            return {"state": state, "detail": f"{who} said yes. Checking the account."}
        if state == "done":
            return _done(self.vault.record(flow.connector_id).identity)
        return _failed(_sign_in_failure(flow, who))

    # -- the acts on a connection -------------------------------------------------------------------

    def disconnect(self, kind: ConnectorKind) -> Connection:
        """Tells the service to forget the permission when it can, destroys every sealed value and
        forgets the sign-in in progress. The writes switch is the person's and is kept."""
        self.vault.flows.forget(kind, "disconnected")
        try:
            self.vault.disconnect(kind)
        except VaultError as exc:
            raise ApiError("bad_request", f"It could not be disconnected: {exc}.") from None
        return self.connection(kind)

    def probe(self, kind: ConnectorKind) -> Connection:
        try:
            self.vault.probe(kind)
        except VaultError:
            raise ApiError("bad_request", "The saved sign-in could not be read on this computer.") from None
        return self.connection(kind)

    def set_writes(self, kind: ConnectorKind, on: bool) -> Connection:
        """The writes switch. Off on every new connection; the twins package turns it on when a twin
        needs to send or write (ADR 0008)."""
        self.vault.set_writes(kind, on)
        return self.connection(kind)


def _status(rec: ConnectionRecord) -> ChannelStatus:
    if rec.status == "connected":
        return "connected"
    return "needs_sign_in" if rec.status == "needs_reauth" else "disconnected"


def _done(identity: str) -> ConnectFlow:
    return {"state": "done", "detail": f"Connected as {identity}." if identity else "Connected."}


def _failed(detail: str) -> ConnectFlow:
    return {"state": "failed", "detail": detail}


def _sign_in_failure(flow: OAuthFlow, who: str = "Google") -> str:
    """A failed sign-in in plain words, by what failed: the exchange's own error when it raised one,
    else the flow's own word (a refusal on the provider's page, a page left unanswered, a newer
    sign-in)."""
    error = flow.error
    if isinstance(error, CodeRefused):
        if who == "Microsoft":
            return (
                "Microsoft did not accept the sign-in. Check the client id, and that the app's redirect "
                "is http://localhost/callback for a public client, then try again."
            )
        return "Google did not accept the sign-in. Check the client id and secret, then try again."
    if isinstance(error, CredentialRefused):
        if who == "Microsoft":
            return "Microsoft signed you in, but Outlook would not let Athena read your mail."
        return (
            "Google signed you in, but Gmail would not let Athena in. Check that Gmail is on in your project."
        )
    if isinstance(error, NoSeal):
        return NO_SEAL
    if isinstance(error, NoAnswer):
        return f"{who} did not answer in time. Try again."
    if isinstance(error, VaultError):
        return f"{who} could not be reached. Check the internet connection and try again."
    detail = flow.detail
    if "access_denied" in detail:
        return f"You said no on {who}'s page, so nothing was connected."
    if "not answered in time" in detail:
        return f"{who}'s page was not answered in time. Try again."
    if "newer flow" in detail:
        return "A newer sign-in took this one's place."
    if detail == "disconnected":
        return "The sign-in was stopped."
    return f"Signing in with {who} did not finish. Try again."
