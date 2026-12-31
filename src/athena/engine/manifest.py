"""What each engine is, declared once (ADR 0034): who provides it, where the words go, who pays, how it
signs in, what Athena's adapter for it can do, and the only endpoints Athena may call for it.

A manifest is frozen data with a version. A change to what an engine sends where, or how it is paid
for, is a new version of its manifest, never a quiet edit: the version is on the wire, so a window or
a log can tell which declaration a turn ran under.

The capabilities are what Athena's adapter does today, not everything the provider offers: Muse's API
can answer to a JSON schema, but the engine seam never asks it to, so `structured_output` is not
listed. `cancellation` means a call can be stopped part-way (a CLI's process tree is killed on Stop);
an HTTP stream is not, yet.

`hosts` is the allow-list for an engine Athena calls over HTTP. A cloud engine may be called only on
one of its hosts, over https, or on this computer (a local proxy or a recorded stand-in); an engine
whose destination is the device may be called only on this computer. A CLI engine has no hosts:
Athena calls a program, and the program dials its own provider.
"""

from __future__ import annotations

import ipaddress
import typing
from dataclasses import dataclass
from urllib.parse import urlsplit

from athena.contracts import (
    EngineAuth,
    EngineBilling,
    EngineCapability,
    EngineDestination,
    EngineId,
)
from athena.trial.address import hosts as trial_hosts

CAPABILITIES: tuple[EngineCapability, ...] = typing.get_args(EngineCapability)


@dataclass(frozen=True)
class Manifest:
    id: EngineId
    version: int
    #: Who receives the words, in the words Settings shows ("Meta", "Anthropic, through Claude Code").
    provider: str
    destination: EngineDestination
    billing: EngineBilling
    auth: EngineAuth
    capabilities: frozenset[EngineCapability]
    #: The hosts Athena may call for this engine; empty when Athena calls none itself.
    hosts: tuple[str, ...] = ()

    def can(self, capability: EngineCapability) -> bool:
        return capability in self.capabilities


MANIFESTS: dict[EngineId, Manifest] = {
    m.id: m
    for m in (
        Manifest(
            id="muse",
            version=1,
            provider="Meta",
            destination="cloud",
            billing="own_key",
            auth="api_key",
            capabilities=frozenset({"tools", "streaming", "usage"}),
            hosts=("api.meta.ai",),
        ),
        Manifest(
            id="muse_code",
            version=1,
            provider="Meta, through Muse Code",
            destination="cloud",
            billing="plan",
            auth="cli_sign_in",
            capabilities=frozenset({"tools", "usage", "cancellation"}),
        ),
        Manifest(
            id="claude_code",
            version=1,
            provider="Anthropic, through Claude Code",
            destination="cloud",
            billing="plan",
            auth="cli_sign_in",
            capabilities=frozenset({"tools", "usage", "cancellation"}),
        ),
        Manifest(
            id="codex",
            version=1,
            provider="OpenAI, through Codex",
            destination="cloud",
            billing="plan",
            auth="cli_sign_in",
            capabilities=frozenset({"tools", "usage", "cancellation"}),
        ),
        Manifest(
            id="claude_api",
            version=1,
            provider="Anthropic",
            destination="cloud",
            billing="own_key",
            auth="api_key",
            capabilities=frozenset({"tools", "streaming", "usage"}),
            hosts=("api.anthropic.com",),
        ),
        # ADR 0095: Chat Completions on the person's key, the declaration of ADR 0083 unchanged but
        # for what the adapter now does.
        Manifest(
            id="openai_api",
            version=1,
            provider="OpenAI",
            destination="cloud",
            billing="own_key",
            auth="api_key",
            capabilities=frozenset({"tools", "streaming", "usage"}),
            hosts=("api.openai.com",),
        ),
        # The free trial (docs/features/trial.md): our key, so nothing of the person's is billed; our service
        # is in between, so it is named beside Anthropic. Its host is empty until there is one.
        Manifest(
            id="athena_trial",
            version=1,
            provider="Athena's trial, through our service to Anthropic",
            destination="cloud",
            billing="gift",
            auth="invitation",
            capabilities=frozenset({"tools", "streaming", "usage"}),
            hosts=trial_hosts(),
        ),
        # It draws and does nothing else (ADR 0229). Its answer names the picture's address on the second
        # host, which is asked without the key.
        Manifest(
            id="leonardo",
            version=1,
            provider="Leonardo",
            destination="cloud",
            billing="own_key",
            auth="api_key",
            capabilities=frozenset({"usage"}),
            hosts=("cloud.leonardo.ai", "cdn.leonardo.ai"),
        ),
        Manifest(
            id="local",
            version=1,
            provider="a model on this computer",
            destination="device",
            billing="none",
            auth="none",
            capabilities=frozenset({"tools", "streaming", "usage"}),
        ),
        Manifest(
            id="scripted",
            version=1,
            provider="Athena, simulated",
            destination="device",
            billing="none",
            auth="none",
            capabilities=frozenset({"tools", "streaming", "usage"}),
        ),
    )
}


def manifest(engine_id: EngineId) -> Manifest:
    return MANIFESTS[engine_id]


def is_loopback(host: str) -> bool:
    """`localhost` or a loopback address (127.0.0.0/8, ::1). A name that only resolves there is not
    trusted: it is read, never looked up."""
    host = host.strip("[]").lower()
    if host == "localhost":
        return True
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False


def endpoint_refusal(m: Manifest, url: str, setting: str) -> str | None:
    """Why Athena will not call `url` for engine `m`, in plain words; None when it may. `setting` names
    where the address came from (an environment variable, a Settings row), so the words say what to
    change. Rules in the module docstring."""
    try:
        parts = urlsplit(url.strip())
        host = (parts.hostname or "").lower()
    except ValueError:
        host, parts = "", None
    if parts is None or parts.scheme not in ("http", "https") or not host:
        return f"{setting} is not a web address Athena can call"
    if is_loopback(host):
        return None
    if m.destination == "device":
        return (
            f"{setting} points at {host}, which is not this computer; an engine that runs on this "
            "computer is only ever called here, so Athena will not send your words there"
        )
    if host not in m.hosts:
        allowed = ", ".join(m.hosts) or "no address"
        return (
            f"{setting} points at {host}, which is not where {m.provider} may be called ({allowed}, "
            "or this computer); Athena will not send your words there"
        )
    if parts.scheme != "https":
        return f"{setting} must use https to reach {host}; Athena will not send your words in the clear"
    return None
