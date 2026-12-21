# 0034 - Every engine declares a manifest, and calls only its hosts

Status: accepted; decision 3 amended by [0059](0059-engines-fail-closed.md) on 2026-12-21 (an address on this computer is called directly, never through an environment proxy, no redirect is followed, and the local engine checks its destination on every call)
Date: 2026-12-21

## Context

What an engine is was scattered: the provider was implied by its id, where the words go by reading
the adapter, who pays by ADR 0006's cost rule, and which address Muse called by whatever
`META_BASE_URL` said. Nothing stopped a stray `META_BASE_URL` from sending the person's key and words
to any host at all. The product direction ([the personal-agent
concept](../concepts/personal-agent/index.html), sections 04-05) asks for each provider to be
registered with a versioned manifest naming its allowed endpoint, authentication method and a
capability list (tools, structured output, streaming, cancellation, usage, data destination), and
for routing to filter on privacy and capability before anything is sent.

## Decision

1. **One frozen manifest per engine** (`src/athena/engine/manifest.py`): id, version, provider (in the
   words Settings shows), destination (`device` or `cloud`), billing (`own_key`, `plan`, `none`), auth
   (`api_key`, `cli_sign_in`, `none`), capabilities, and `hosts`, the only hosts Athena may call for
   it. A change to any of these is a new version, not an edit in place.
2. **Capabilities are what Athena's adapter does today**, not the provider's whole menu: Muse streams,
   calls tools and reports usage; the CLI wrappers call tools through op lines, report usage and can
   be stopped (their process tree is killed), but answer in one piece; the simulation is on the
   device. Nothing asks for structured output through the engine seam yet, so no engine lists it.
3. **The allow-list is enforced where an HTTP engine is built.** A cloud engine is called only on one
   of its hosts, over https, or on this computer (a local proxy or a recorded stand-in); a device
   engine only on this computer. Loopback is read from the address (`localhost`, 127.0.0.0/8, `::1`),
   never resolved. Off the list, building the engine raises an `EngineError` naming the setting, the
   host and the allowed ones, so every surface stops with `engine_unavailable` before the key or a
   word leaves. A CLI engine has no hosts: Athena calls a program, which dials its own provider.
   Since [ADR 0059](0059-engines-fail-closed.md) (2026-12-21) the check also holds on the wire: an
   address on this computer is called with no environment proxy, no engine follows a redirect, and
   the local engine checks its destination before every call and every request.
4. **Settings shows the declaration.** Each `EngineOption` carries `provider`, `version`,
   `destination`, `billing`, `auth`, `capabilities` (in the contract's fixed order) and `hosts`.

## Consequences

- `META_BASE_URL` can still point at a local proxy or a mock, but no longer at an arbitrary remote
  host. A real second Meta host would be a new manifest version.
- The senses reader for chores (`senses/readers.py`, `--reader meta`) builds its own client from
  `META_BASE_URL` outside the engine seam and is not yet held to the list.
- The contract grows by four unions (`EngineDestination`, `EngineBilling`, `EngineAuth`,
  `EngineCapability`) and seven keys on `EngineOption`; the desktop shows none of them yet.

## Amendment (2026-12-21): a local engine, and local-only

The manifests' first use as a filter, as the concept asks ("start with an on-device model in
local-only mode"):

- **`local`**, a model on this computer behind an OpenAI-compatible endpoint: Ollama's `/v1` at
  `http://127.0.0.1:11434/v1` unless `ATHENA_LOCAL_URL` says otherwise, the model from
  `ATHENA_LOCAL_MODEL` (default `llama3.2`; `ATHENA_MODEL` still overrides every real engine). It is
  Muse's Chat Completions client with its own words ("the local model", "pull it first", "is Ollama
  running?"), no key and no bill: its calls are unpriced. Its manifest's destination is `device`, so
  an address off this computer is refused like any other off-list host, and its option reads
  `refused` with the reason.
- **Local-only**, a Settings row (`POST /settings/local-only`, `SettingsView.local_only`). While on,
  any engine whose manifest destination is `cloud` is refused where it is built, on every surface,
  with one reason: local-only is on, which engine, where its words would go, and what to change. It
  never moves the choice: a chosen cloud engine stops (ADR 0032), and with nothing chosen and a key
  stored the default Muse stops too rather than handing the turn to the local model. Settings offers
  the cloud engines as `refused` and will not take one.
- **One door for the daemon's surfaces.** `engine.for_daemon(daemon, keys)` reads the choice and
  local-only from the daemon's rows; the turn, the probe, drafts, the report, routines (both hosts),
  twins and the peer and setup turns build through it, so the rule cannot be skipped by one of them.
- `EngineId` gains `local`; `EngineReadiness` gains `refused` (a rule says no, whatever is installed).
