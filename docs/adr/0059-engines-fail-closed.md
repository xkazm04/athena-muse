# 0059 - Engines fail closed

Status: accepted; amends [0032](0032-a-chosen-engine-that-cannot-run-stops-and-asks.md) (an unknown stored engine is no longer read as no choice) and [0034](0034-every-engine-declares-a-manifest-and-calls-only-its-hosts.md) (an engine on this computer is called directly, and the local engine checks its destination on every call) and [0033](0033-the-model-key-is-sealed-by-the-operating-system.md) (a seal that cannot be read is `locked`, not absent; the move from the plain file is monotonic)
Date: 2026-12-21

## Context

[ADR 0032](0032-a-chosen-engine-that-cannot-run-stops-and-asks.md) says a chosen engine that cannot
run stops the turn with the reason, and no other provider takes it. Two council reviews of the
overnight backend (21 Dec) found places where Athena still reads "I cannot tell" as "nothing there",
and then runs something the person did not choose:

- **An unknown stored engine id.** `Settings.engine_choice()` answered "" for any value not in the
  contract's `EngineId`, and `for_daemon` dropped a project's unknown engine to the Settings choice. A
  downgrade, a hand edit or a newer Athena's id therefore resolved to Muse when a Meta key was stored,
  or to the Settings choice for a project. Reproduced with a stored `gemini`: the turn answered on
  Muse.
- **A loopback address reached through a proxy.** The local engine is held to this computer where it
  is built, but its httpx client read proxy variables from the environment. With `HTTP_PROXY` set and
  no bypass, a call to `http://127.0.0.1:11434` went to the proxy, and so did a Muse call on a
  loopback stand-in, its key in a plain-http header. Reproduced with two loopback servers: the proxy
  received both. A redirect answer read as an empty reply, and an engine built around
  `build_engine`'s check called any address it was given.
- **A seal that cannot be read read as "no key".** `KeyStore` answered `None` when the keystore
  raised `SealUnavailable` (locked). With nothing chosen, the default then fell to `scripted`, so the
  person got simulated answers instead of their engine. Reproduced with a locked seal: `/run` answered
  200, simulated.
- **The move from the old plain file was not monotonic.** When `meta-key.json` could not be deleted
  after its move into the seal, the next start sealed it again, over any key saved since. A save and
  a delete swallowed a failed unlink and cleared the notice. Reproduced: a newer sealed key was
  overwritten by the old file, and in a keystore shared by two data folders one folder's file
  overwrote the other's key.
- **The Claude API engine read silence as success.** Reproduced against the engine as it was, with
  mock transports:
  - a reply without usage yielded `Usage(0, 0)`, so the spend hold (ADR 0043) was replaced by a
    zero-priced row instead of kept;
  - a 529 stopped the turn after one request;
  - a reply cut at `max_tokens` with a tool call in it ended as if finished, with no tool call and no
    word of the cut;
  - three calls and a probe built four HTTP clients;
  - a hundred one-call conversations on one engine kept a hundred replies for their thinking.

## Decision

1. **An unknown stored engine is kept, and stops the turn with the reason.** `engine.unknown_choice`
   reads a non-empty stored id that names no engine of this version. `decide` and `build_engine`
   raise `UnknownEngine` (an `EngineError`), quoting the value (printable, at most 40 characters) and
   where to choose again: "in Settings", or "for this project". The row is never rewritten.
   - Every surface turns it into `engine_unavailable` with the reason, as for any chosen engine that
     cannot run. Neither the default, the `ATHENA_ENGINE` pin, nor (for a project) the Settings
     choice takes the turn.
   - `Settings.engine_choice()` answers the stored value as it is. It is the one settings row that
     does not read an unknown value as its default.
   - `for_daemon` builds a project's own engine whenever the project stores one, known or not.
2. **Shown where the person fixes it.** `GET /settings` and `GET /engine` still answer, with the
   reason as `blocked`. The wire's required `engine` field has no honest id for a value the contract
   does not know, so it says `scripted` with `simulated: false`; `choice` is left out. Choosing a
   known engine in Settings (or for the project) moves on.
3. **An engine on this computer is called directly.** Every HTTP engine's client comes from
   `meta.http_client`:
   - it follows no redirect, and a redirect answer stops the call with where it pointed;
   - when the address is on this computer (read, never resolved, as in ADR 0034), it does not read
     proxy variables from the environment (`trust_env=False`). A cloud host keeps the environment's
     proxy, which tunnels https to the same host.

   The local engine checks its address against its manifest before every call and its probe, and a
   request hook refuses any request whose host is not this computer before it is sent.
4. **A seal that cannot be read is `locked`, not "no key".** `KeyStore.locked(provider)` says why a
   saved key cannot be read now (the seal raised `SealUnavailable`). Unless the environment's key
   wins:
   - `source()` answers `locked`, a new `KeySource` value on the wire (both contract files);
   - `get()` answers nothing, not the old plain file, since a newer key may rest in the seal;
   - a keyed engine (Muse, the Claude API) stops with the reason ("the Meta key's seal could not be
     read (...). Unlock it and try again, or set META_API_KEY"), and Settings offers it as `no_key`
     with that reason;
   - with nothing chosen, the default is Muse while the Meta key's seal is locked, so the turn stops
     with `engine_unavailable`. It never answers simulated in place of the person's engine.
5. **The move from the plain file is monotonic.** It seals the file's key only into an empty seal,
   and deletes the file only once the seal holds that key. Beside a different sealed key the file is
   kept and said in `notice`, and the sealed key is used; behind a locked seal nothing is touched.
   A save keeps the notice when the old file will not go, and a delete that cannot confirm the
   sealed copy is gone, or cannot delete the file, raises `engine_unavailable` saying what is left.
6. **The Claude API engine says what it does not know.**
   - Usage the API did not report is unknown: no `Usage` is yielded unless the input count (from
     `message_start`) and the final output count (from `message_delta`) both came. The start's
     output count is a placeholder and is not used. The turn's hold then stays as spent, per ADR 0043.
   - A call the API turned away before answering (429, 529, any 5xx) is tried again at most twice
     (`RETRIES`), with the same body on the same model. The wait is the one the API names
     (`retry-after-ms`, then `retry-after` in seconds or as a date), else 1 s and then 2 s. There is
     no retry when the API says `x-should-retry: false`, when it asks for more than 20 s
     (`WAIT_MAX`, and the reason names the seconds), after words have streamed, or on any other
     status. When the retries are spent, the reason says how many times it was tried and that
     Athena does not hand the turn to another model. The probe is not retried.
   - A reply cut at its length limit (`max_tokens`, or the context window) ends with one line saying
     so, and says when a tool call it had begun was not run.
   - The engine keeps one HTTP client, made on first use, and closes it with the engine.
   - The replies kept for their thinking are pruned to `SAID_MAX` (32), oldest first. A reply that
     the latest request sent back, or that the tool loop is about to send back, is never pruned.

## Consequences

- Downgrading Athena past an engine the person chose stops their turns, in plain words, until they
  choose again. It never moves their words to another provider.
- A local model behind a proxy that the person set up on purpose is not reached through it. Such a
  setup needs an address on this computer that serves the model itself.
- A person with a locked keystore and nothing chosen sees "unlock it" instead of simulated replies;
  choosing Simulated in Settings still runs simulated, labelled.
- An old `meta-key.json` beside a different sealed key stays on disk, in plain text, until the person
  deletes it; the notice in the daemon's log names the file. Losing a key is worse than keeping one.
- DPAPI and the file seal still read an undecryptable file as no value (`connectors/seal.py`, shared
  with the connectors); only a seal that raises reads as `locked`.
- A turn on the Claude API can wait up to 22 s (20 s, then 2 s, at most) before it stops on a busy
  API. Nothing has been shown by then, and nothing is shown twice.
- A retried 5xx is taken as not billed, as a 429 and a 529 are. The turn holds one estimate for the
  call, however many times it was tried.
- The daemon builds an engine for each turn, so "one client per engine" means one client per turn,
  reused across its tool rounds.
- The bar's lamp and the surface line name "Simulated" for an unknown Settings engine; Settings'
  Engine tile shows the reason. A window that shows `blocked` beside the lamp is open work.
- The switch hold of [ADR 0055](0055-a-projects-engine-switch-waits-for-a-passing-replay.md) read a
  project's unknown engine as following Settings when it compared engines. Closed on 2026-12-21 by
  [ADR 0063](0063-a-replay-is-a-release-gate.md) §9: the hold fails closed on an engine it cannot name.
