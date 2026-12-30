"""The free trial's side of this computer (docs/features/trial.md): an invitation is exchanged for a pass, the
pass and the key pair it was given to rest sealed, every call is signed with that key pair, and what is left
is our service's own figure, read again after each answer that used it.

- `address.py`: where our service is. Empty until it exists, and then nothing of a trial shows anywhere.
- `wire.py`: what is said to it, held to `services/trial/athena_trial/contract.py` by a test.
- `custody.py`: the pass and its key pair at rest.
- `gateway.py`: the calls that carry no words. The one that does is the engine's (`engine/athena_trial.py`).
- `part.py`: the invitation, how the trial stands, and who hears of it.

The trial is chosen by the person and never by Athena (ADR 0205)."""
