# 0213 - Finished work goes in by the person's standing word, there first and then here

Status: accepted; an app the person signed for gives the word too ([0231](0231-an-app-looks-after-projects-on-one-signature.md)); what a later piece mended goes in with it ([0236](0236-what-a-later-piece-mended-goes-in-as-one.md))
Date: 2026-12-30

## Context

Every finished piece waits for a signature ([ADR 0102](0102-each-run-starts-from-the-finished-work-that-waits.md),
[0190](0190-work-is-read-before-it-is-signed.md)). A person who is away for weeks signs nothing, and one with the same
project on two computers ([ADR 0206](0206-one-project-on-both-computers.md)) has two lines that never meet. They asked that
Athena merge for them, and that work is always done on a branch of its own.

## Decision

1. **A standing word, for what was read**: one project, one branch and, when ticked, one address it is sent to. Only the
   window's own route gives it. It is of this computer alone, ends with one press or with the project, and does nothing
   while the branch or the address is another.
2. **Little goes in by it, the rest waits with its reason**: built in a sandbox, every check passed at once and one says
   that a test ran, read by another to nothing open, no test or line of the person's gone. What runs by itself (GitHub's
   and git's hooks, agents' settings, install scripts) is always the person's: it would run before anybody looked.
3. **The same merge as a signature's**, every check of it kept. Card, receipt, run and journal say that she did it, and on
   which word. The person's answer to the card comes before hers at any moment.
4. **There first, then here.** The folder follows the branch at the address; the merge is a commit on no branch, that one
   commit is sent without force, and the folder follows once it is there. Refused as late, she begins again on what is there.
   So two computers need not know of each other.
5. **What is sent is written down before.** A lost answer or a crash is looked up there, never guessed; until then nobody
   makes a second merge of the piece, a signature included.
6. **What is not there is the person's**: she never sends a version they made, nor anything in the commits, one taken out
   again included, that looks like a key or holds their home folder or e-mail address.
7. **Built again once** when it does not go together with what came since. After that, and at every no, the person decides.

## Consequences

- **What the person signs is sent too** while the word stands for sending, on a card that says so before the hold; else one
  signature would hold back all that follows. What is never sent no signature sends: it is left out, or the word is taken back.
- **What sending makes public** where the address is: the commits' author, which is git's configured name and e-mail address,
  each goal's title, the run's id and the agent's name.
- A line of code such as `token = read(x)` is no key here, though `redact` blacks it out. By `redact`'s rule 20 of this
  repository's last 300 commits would have waited, by this one 8 (30 Dec 2026), and one piece that waits holds all built on it.
- Hooks stay off, `pre-push` too, so a large file kept by git LFS would not arrive: a piece that brings one waits.
- An agent can weaken a check by the files it changes; the second reader is all that looks at that.
- Turned down: a merge made on GitHub (a token and a second truth); sending the run's branches (public, half done); going in
  here first (two computers would part); a word for all projects (nobody would have read what it covers).
