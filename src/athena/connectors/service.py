"""One connector's tools over its spec and the vault (ADR 0008; ported from athena-portable).

Every rule a connector tool obeys is decided here, before a provider runs, from the record read live
on each call:

1. **The parameters fit the tool.** A call whose parameters do not fit the spec's schema is refused
   before anything is dialled (athena-portable's gate did this; here there is no gate in front).
2. **The writes switch.** A write (any tool not declared reversible, or that leaves the machine)
   runs only while the connector's writes switch is on. It is off until a twin needs it.
3. **The egress check.** A write's named parameters are checked against the allow-list, values
   normalised, the offending address named; an empty allow-list refuses every write. Reads are
   never egress-checked. ADR 0008 makes one exception, and it is a separate door:
   `Service.send_for_twin` sends a twin's message (Gmail, Outlook or Slack, ADR 0097) to any
   recipient. Only the twins package calls it, and the send rule (ADR 0009) is its guard. Every other
   write keeps the allow-list. A twin's send carries an idempotency key, and `Service.find_sent` looks
   it up (Sent mail, Sent Items, the conversation) before a retry (ADR 0035).
4. **Reads are fenced and capped.** A read's text is cut to `READ_CAP` with the cut announced, then
   wrapped in the nonce fence, so a model never reads a mailbox as instructions.
5. **Three error channels.** A provider's refusal is `ok=False` with a sanitised reason; a grant
   that is gone is the sentence that asks the person to sign in again; a write whose answer never
   came (a timeout, a dropped connection after it was sent, a 5xx) is `outcome_unknown`, not a
   failure: it may have run, and a record that said "failed" would invite a second send.
6. **No secret surface.** Nothing here lists, shows or rotates a credential.
7. **Every write keeps a receipt** (ADR 0041), refused or sent: its recipients or pages, a short
   summary (never the body), its outcome and the caller's idempotency key (`params["idempotency_key"]`,
   taken off the params before the rules see them) or a minted one. Whoever is acting is read from
   the call's context; the door's own actor is `twin` for a twin's send and `athena` otherwise.
"""

from __future__ import annotations

from collections.abc import Callable, Mapping, Sequence
from typing import Any, TypeVar

from athena.connectors._fence import cut_text, wrap_untrusted
from athena.connectors._manifest import ExecResult, check_params
from athena.connectors.addresses import one_address, refusal_reason
from athena.connectors.providers import gmail, notion, outlook, slack
from athena.connectors.providers.thread import Request, SubjectRefused, ThreadMessage
from athena.connectors.spec import ConnectorSpec, ToolSpec
from athena.connectors.vault import NeedsReauth, NoAnswer, Vault, VaultError
from athena.contracts import ReceiptOutcome
from athena.receipts import Receipts, outbound

__all__ = [
    "READ_CAP",
    "THREAD_CAP",
    "Service",
    "ServiceError",
    "check_egress",
    "fenced",
    "services_for",
]

#: What one tool read gives a model, as athena-portable held every READ.
READ_CAP = 1600
#: A whole conversation for a twin to answer: longer than one read, still bounded.
THREAD_CAP = 12_000
#: The parameter a caller may send to name one action across retries (ADR 0041). It is the receipt's;
#: the provider gets it only when the tool declares it (Gmail's `send_mail` carries it in the message,
#: so a send whose answer never came can be found in Sent mail, ADR 0035).
IDEMPOTENCY_KEY = "idempotency_key"

Provider = Callable[[Any, str, Mapping[str, Any]], tuple[bool, str]]
PROVIDERS: dict[str, Provider] = {
    "gmail": gmail.execute,
    "notion": notion.execute,
    "outlook": outlook.execute,
    "slack": slack.execute,
}
#: The tool a twin's message leaves by, per service it speaks on (ADR 0097), and what a send made.
TWIN_SEND: dict[str, str] = {"gmail": "send_mail", "outlook": "send_mail", "slack": "send_message"}
SENT_REF: dict[str, Callable[[Any], dict[str, str]]] = {
    "gmail": gmail.sent_ref,
    "outlook": outlook.sent_ref,
    "slack": slack.sent_ref,
}
#: Where each service keeps what was sent, in the person's words.
SENT_PLACE: dict[str, str] = {"gmail": "Sent mail", "outlook": "Sent Items", "slack": "the conversation"}
T = TypeVar("T")


class ServiceError(RuntimeError):
    """A structured read that could not be made. `error` is the word, the message plain words."""

    def __init__(self, error: str, reason: str) -> None:
        super().__init__(reason)
        self.error = error


def _values(params: Mapping[str, Any], names: Sequence[str]) -> list[str]:
    out: list[str] = []
    for name in names:
        value = params.get(name)
        if isinstance(value, str):
            out.append(value)
        elif isinstance(value, list):
            out.extend(str(v) for v in value)
    return out


def _normal(value: str, kind: str) -> str:
    text = value.strip().lower()
    if kind == "resources":
        return text.replace("-", "")
    return one_address(text) or text  # "Name <a@b>" is the address inside


def check_egress(
    spec: ConnectorSpec, tool: ToolSpec, params: Mapping[str, Any], allowlist: Sequence[str]
) -> str | None:
    """The reason a write must not leave, or None when every address is allowed."""
    if not tool.egress_params:
        return None
    allowed = {_normal(v, spec.egress) for v in allowlist}
    if not allowed:
        noun = "recipients" if spec.egress == "recipients" else "pages"
        return f"{spec.label} has no allowed {noun}; nothing is written until some are allowed"
    for value in _values(params, tool.egress_params):
        if spec.egress == "recipients" and one_address(value) is None:
            return refusal_reason(value)
        if _normal(value, spec.egress) not in allowed:
            return f"{value!r} is not on {spec.label}'s allow-list"
    return None


def _one_address_each(spec: ConnectorSpec, tool: ToolSpec, params: Mapping[str, Any]) -> str | None:
    """With no allow-list in play, every recipient must still be exactly one address."""
    for value in _values(params, tool.egress_params):
        if spec.egress == "recipients" and one_address(value) is None:
            return refusal_reason(value)
    return None


def fenced(text: str, label: str, cap: int = READ_CAP) -> str:
    """Capped inside the fence, so the cut is announced and nothing outside the fence is cut.
    `label` is the connector id, the fence's own slug rule."""
    return wrap_untrusted(cut_text(text, cap), label=label)


class Service:
    """One connector's door: the rules above, then the provider, which dials through the vault."""

    def __init__(self, spec: ConnectorSpec, vault: Vault, provider: Provider | None = None) -> None:
        self.spec = spec
        self.vault = vault
        provider = provider or PROVIDERS.get(spec.id)
        if provider is None:
            raise VaultError(f"no provider is built for connector {spec.id!r}")
        self._provider = provider
        #: Where a write's receipt is kept when no choke point said who is acting (set by the daemon).
        self.witness: Receipts | None = None

    def call(self, name: str, params: Mapping[str, Any]) -> ExecResult:
        """Run one tool under every rule, the allow-list included."""
        return self._run(name, params, any_recipient=False)

    def send_for_twin(self, params: Mapping[str, Any]) -> ExecResult:
        """ADR 0008, ADR 0097: a twin's message may go to any recipient. The writes switch, the
        one-address rule and everything else still hold; only the allow-list is not consulted. The twins
        package is the one caller, after the send rule (ADR 0009) let the draft go or the person signed
        it. `data` carries the service's message `id` and its `thread_id` when the service names them."""
        tool = TWIN_SEND.get(self.spec.id)
        if tool is None:
            return ExecResult.failure("validator_failed", f"{self.spec.label} does not send messages")
        return self._run(tool, params, any_recipient=True)

    def _twin_read(self, what: str, read: Callable[[Request], tuple[int, T]]) -> T:
        """One structured read for a twin: the service's answer, or ServiceError in plain words."""
        if self.spec.id not in TWIN_SEND:
            raise ServiceError("unknown_ref", f"{self.spec.label} has no {what}")
        try:
            status, found = read(self._request())
        except NeedsReauth as exc:
            raise ServiceError("validator_failed", str(exc)) from None
        except VaultError as exc:  # no answer included: what is there is not known
            raise ServiceError("engine_error", str(exc)) from None
        except ValueError as exc:
            raise ServiceError("validator_failed", str(exc)) from None
        if status >= 300:
            raise ServiceError("engine_error", f"{self.spec.label} answered {status} to the {what}")
        return found

    def read_thread(self, thread_id: str) -> list[ThreadMessage]:
        """A conversation, oldest first, for a twin. The texts are untrusted: a model reads them
        through `fenced(render(messages), kind, THREAD_CAP)`, never bare."""
        fetch = {"gmail": gmail.fetch_thread, "outlook": outlook.fetch_thread}.get(self.spec.id)
        if self.spec.id == "slack":
            return self._twin_read("conversation read", lambda r: slack.fetch_thread(r, thread_id))
        if fetch is None:
            raise ServiceError("unknown_ref", f"{self.spec.label} has no threads")
        return self._twin_read("thread read", lambda r: fetch(r, thread_id))

    def find_sent(
        self, key: str, to: str, *, thread: str = "", text: str = "", since: str = ""
    ) -> dict[str, str] | None:
        """The twin's send that carries this idempotency key (`{id, thread_id}`), or None when it is
        not there (ADR 0035): Gmail's Sent mail by the key, Outlook's Sent Items by the key, Slack's
        conversation (`thread`) by the key or by the person's exact words (`text`) since `since`.
        Raises ServiceError when the service could not be asked: then nothing is known, and the caller
        must not send again."""
        if self.spec.id == "gmail":
            return self._twin_read("Sent mail search", lambda r: gmail.find_sent(r, key, to))
        if self.spec.id == "outlook":
            return self._twin_read("Sent Items search", lambda r: outlook.find_sent(r, key))
        if self.spec.id == "slack":
            me = self.vault.record("slack").account
            return self._twin_read(
                "conversation read",
                lambda r: slack.find_sent(r, thread, key, me=me, text=text, since=since),
            )
        raise ServiceError("unknown_ref", f"{self.spec.label} has no Sent mail")

    def recent_threads(self, limit: int) -> list[tuple[str, list[ThreadMessage]]]:
        """The newest conversations, newest first, each with its messages' headers and the service's
        snippet of each (untrusted: a model reads them fenced, never bare)."""
        fetch = {
            "gmail": gmail.fetch_threads,
            "outlook": outlook.fetch_threads,
            "slack": slack.fetch_threads,
        }.get(self.spec.id)
        if fetch is None:
            raise ServiceError("unknown_ref", f"{self.spec.label} has no threads")
        return self._twin_read("conversation list", lambda r: fetch(r, limit))

    def open_direct(self, address: str) -> tuple[str, str, str]:
        """Slack: (conversation id, member id, name) of a direct conversation with the member who has
        this address, opened if it was not. ServiceError when no member has it or Slack refused."""
        if self.spec.id != "slack":
            raise ServiceError("unknown_ref", f"{self.spec.label} has no direct conversations")

        def read(r: Request) -> tuple[int, tuple[str, str, str]]:
            status, conversation, member, name = slack.open_direct(r, address)
            if status == 404:
                raise ServiceError("unknown_ref", f"no one in this Slack workspace has the address {address}")
            return status, (conversation, member, name)

        return self._twin_read("direct conversation", read)

    def _request(self, answers: list[tuple[int, Any]] | None = None) -> Request:
        def request(method: str, url: str, json_body: Any) -> tuple[int, Any]:
            status, body = self.vault.request(self.spec.id, method, url, json_body)
            if answers is not None:
                answers.append((status, body))
            return status, body

        return request

    def _run(self, name: str, given: Mapping[str, Any], *, any_recipient: bool) -> ExecResult:
        tool = self.spec.tool(name)
        if tool is None:
            return ExecResult.failure("unknown_ref", f"{self.spec.label} has no tool {name!r}")
        params = dict(given)
        declared = IDEMPOTENCY_KEY in tool.tool.params_schema.get("properties", {})
        raw_key = params.get(IDEMPOTENCY_KEY) if declared else params.pop(IDEMPOTENCY_KEY, None)
        key = raw_key.strip() if isinstance(raw_key, str) and raw_key.strip() else None
        result = self._attempt(tool, name, params, any_recipient=any_recipient)
        if tool.tool.is_write():
            self._receipt(tool, name, params, result, key, any_recipient=any_recipient)
        return result

    def _receipt(
        self,
        tool: ToolSpec,
        name: str,
        params: Mapping[str, Any],
        result: ExecResult,
        key: str | None,
        *,
        any_recipient: bool,
    ) -> None:
        """The write's one receipt: where it went, a short summary (its subject or title, never its
        body) and what came of it."""
        outcome: ReceiptOutcome = "ok"
        if not result.ok:
            outcome = "unknown" if result.error == "outcome_unknown" else "failed"
        summary = f"{self.spec.label}: {name.replace('_', ' ')}"
        headline = params.get("subject") or params.get("title")
        if isinstance(headline, str) and headline.strip():
            summary += f" ({headline.strip()})"
        outbound(
            self.witness,
            actor="twin" if any_recipient else "athena",
            action=f"{self.spec.id}.{name}",
            target=", ".join(_values(params, tool.egress_params)),
            summary=summary,
            outcome=outcome,
            reason="" if result.ok else result.output,
            key=key,
        )

    def _attempt(
        self, tool: ToolSpec, name: str, params: Mapping[str, Any], *, any_recipient: bool
    ) -> ExecResult:
        misfit = check_params(tool.tool.params_schema, params)
        if misfit is not None:
            return ExecResult.failure("validator_failed", misfit)
        record = self.vault.record(self.spec.id)
        write = tool.tool.is_write()
        if write:
            if not record.writes_enabled:
                return ExecResult.failure(
                    "validator_failed", f"writing is switched off for {self.spec.label}"
                )
            refusal = (
                _one_address_each(self.spec, tool, params)
                if any_recipient
                else check_egress(self.spec, tool, params, record.allowlist)
            )
            if refusal is not None:
                return ExecResult.failure("validator_failed", refusal)

        answers: list[tuple[int, Any]] = []
        try:
            ok, text = self._provider(self._request(answers), name, params)
        except NeedsReauth as exc:
            return ExecResult.failure("validator_failed", str(exc))
        except NoAnswer as exc:
            if write:
                return self._unknown(f"{self.spec.label}: {exc}")
            return ExecResult.failure("engine_error", str(exc))
        except VaultError as exc:
            return ExecResult.failure("engine_error", str(exc))
        except SubjectRefused as exc:
            return ExecResult.failure("validator_failed", str(exc))
        except ValueError as exc:  # a provider's own refusal never ends the turn
            return ExecResult.failure("engine_error", f"{self.spec.label} could not build the request: {exc}")
        if not ok:
            if write and answers and answers[-1][0] >= 500:
                return self._unknown(text)
            return ExecResult.failure("engine_error", text)
        if write:
            made = SENT_REF.get(self.spec.id) if name == TWIN_SEND.get(self.spec.id) else None
            data = made(answers[-1][1]) if made is not None and answers else {}
            return ExecResult(ok=True, output=text, data=data)
        return ExecResult(ok=True, output=fenced(text, self.spec.id))

    @staticmethod
    def _unknown(said: str) -> ExecResult:
        """A write that was sent and whose outcome nobody heard."""
        return ExecResult.failure(
            "outcome_unknown", f"{said}; the write may have gone through, so check before trying it again"
        )


def services_for(vault: Vault) -> dict[str, Service]:
    """One service per spec that has a provider. A spec without one is left out, not broken."""
    return {cid: Service(spec, vault) for cid, spec in vault.specs.items() if cid in PROVIDERS}
