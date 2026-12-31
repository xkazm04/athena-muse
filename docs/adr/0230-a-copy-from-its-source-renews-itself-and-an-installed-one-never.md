# 0230 - A copy that runs from its source renews itself, and an installed one never does

Status: accepted; replaces points 2 and 9's yes in [0212](0212-athena-brings-herself-up-to-date.md)
Date: 2026-12-31

## Context

[0212](0212-athena-brings-herself-up-to-date.md) let Athena renew herself on a yes given in Settings. The owner: there can
be no such setting. Either she was installed, and cannot, or she runs from code on this computer, and does.

## Decision

1. **What she is decides, and nobody is asked.** The first working copy of a checkout, on `main`, started by the shell on the
   person's own data, renews itself. An installed copy does not, and Settings shows it nothing about it.
2. **What holds her stays:** another branch, versions or files changed there, an address that is not protected, local-only.
3. **A version is started only from the address it was tried from.** When the address changes in between, she looks again.
4. **She comes back with Windows** wherever she renews herself. The entry is made once: a person who removes it in Windows
   does not find it again.
5. **Settings says how it stands** and has Look now. How often she looks, how seldom she starts again and how long she waits for
   work stay settings.

## Consequences

- Whoever can write to `main` at the address she was fetched from runs code on every computer that runs her from source. A
  yes said so before; now the choice is made with the clone.
- Whoever develops in her first working copy and does not want it works on another branch or in a linked working copy.
