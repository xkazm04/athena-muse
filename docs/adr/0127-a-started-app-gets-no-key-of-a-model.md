# 0127 - A started app gets no key of a model

Status: accepted
Date: 2026-12-28

## Context

A tool she starts (ADR 0025) is a program of someone else's, run as a child of the daemon. It was started with
the daemon's whole environment. Engines, agent runs and voice each take keys out of theirs; an app did not, so a
model provider's key the person keeps in the environment went to every app they connected. Seen on 2026-12-28
with values set for the purpose.

## Decision

1. **An app starts with the computer's environment less three things:** the model providers' keys no child gets
   (`athena.engine.cli.STRIPPED_KEYS`), what signs a program in to a model plan, and every `ATHENA_*` name.
2. **The rest stays.** An app that reads a key of its own from the environment finds it: that is how a started
   app is given one ([apps](../features/apps.md)).

## Consequences

- An app that itself calls a model, and took the provider's key from the environment, does not find it any more.
  It has to be given the key in its own settings.
- This is no wall. The app runs with the person's rights and can read what they can, the daemon's own files
  included. Holding an app in would take a sandbox, which is not built.
