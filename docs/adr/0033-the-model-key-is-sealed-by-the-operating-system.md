# 0033 - The model key is sealed by the operating system

Status: accepted; decisions 2 and 3 amended by [0059](0059-engines-fail-closed.md) on 2026-12-21 (a seal that cannot be read is `locked`, not absent, and the move from the plain file is monotonic)
Date: 2026-12-21

## Context

ADR 0004 kept the Meta key the person pastes into Athena as plain JSON, `meta-key.json`, in the data
dir (owner-only mode on POSIX, nothing more on Windows). Connected-account tokens (ADR 0008) already
rest in a seal chosen by the platform: DPAPI on Windows, the keystore elsewhere when the `connectors`
extra is installed, else an owner-only file labelled as the weakest rung, and memory when the daemon
has no data dir. The model key is the credential that spends the person's money, and it sat in the
weakest place of all. The product direction ([the personal-agent
concept](../concepts/personal-agent/index.html), section 05) asks for user-managed credentials in
the operating system vault, out of logs and exports.

## Decision

1. **The key rests in the same seal as the account tokens.** `KeyStore` seals it under the name
   `model-key.meta` with `select_seal(<data_dir>/keys)`; a store with no data dir uses `MemorySeal`.
   `META_API_KEY` in the environment still wins over everything. The key leaves `KeyStore` only
   through `get()`; its `repr` masks it, and no route or log carries it.
2. **The old file is moved in once.** Opening a store with a `meta-key.json` seals its key, reads the
   sealed value back, and only when it is equal deletes the file. Every later open finds nothing to
   move. When the seal is missing or refuses, the file stays where it was, the key keeps working,
   and the store's `notice` (logged as words, never the key) says why. Since
   [ADR 0059](0059-engines-fail-closed.md) (2026-12-21) the move is monotonic: the file is sealed
   only into an empty seal, deleted only once the seal holds its key, kept beside a different sealed
   key, and left alone behind a seal that cannot be read.
3. **Where it rests is said honestly.** `KeySource` grows from `env | file | absent` to
   `env | sealed | file | memory | absent` (and `locked`, a seal that cannot be read now, since
   [ADR 0059](0059-engines-fail-closed.md)): `sealed` is DPAPI or the keystore; `file` is anything not
   encrypted (the owner-only file seal, or a plain file the seal could not take); `memory` is a daemon
   with no data dir. `GET /engine` answers it as `EngineStatus.key`.
4. **No new plaintext.** With no seal at all, or a seal that refuses, `POST /engine/key` is refused
   with `engine_unavailable` in plain words (set `META_API_KEY` instead); nothing is written. A save
   that succeeds also deletes a plain file a failed move left behind.

## Consequences

- On Windows the key is DPAPI ciphertext bound to the person's logon: another user or another machine
  cannot read a copied data folder's key. Off Windows without the `connectors` extra it is the same
  owner-only file as before, now labelled `file` on the wire.
- The keystore entry (off Windows, with the extra) lives under the user's keystore service shared with
  the connectors, so two data folders of one user share one stored model key there, as they share
  account tokens.
- The desktop treats `sealed`, `file` and `memory` alike as "saved in Athena"; its fixtures say
  `sealed`.

## Amendment: one sealed key per provider

The Claude API engine (`claude_api`) runs on the person's own Anthropic key, so `KeyStore` keeps one
key per provider (`KeyProvider`: `meta`, `anthropic`), each under its own seal name
(`model-key.meta`, `model-key.anthropic`) in the same seal, each with its own environment variable
that wins (`META_API_KEY`, `ANTHROPIC_API_KEY`). Everything above holds for each key: sealed, never
logged or sent back, refused rather than written in plain text with no seal. The legacy
`meta-key.json` move is Meta's alone; there never was an Anthropic file.

On the wire, `POST /engine/key` takes an optional `provider` (Meta's when omitted, so the existing
desktop call is unchanged) and `DELETE /engine/key?provider=` removes one. `EngineStatus.key` stays
Meta's source; `SettingsView.keys` (`KeySources`) says where each provider's key rests.

An Anthropic key never makes the Claude API the engine by itself, even one exported in the shell for
other tools: the default stays Muse with a Meta key, else simulated, and Claude runs only when chosen
in Settings or pinned by `ATHENA_ENGINE` (ADR 0032). The Claude Code child still gets neither key in
its environment.
