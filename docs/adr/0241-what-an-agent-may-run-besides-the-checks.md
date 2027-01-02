# 0241 - What an agent may run besides the checks is a short list the person approves

Status: accepted; amends [0215](0215-several-projects-at-once.md) (what an agent without a sandbox may run)
Date: 2027-01-02

## Context

Claude Code has no sandbox on Windows. Without one it gets a list of allowed commands and nobody to ask: the project's checks, `git status` and
`git diff`. One project's own instructions tell every agent to run `npm run brief -- <paths>` first, and 11 of 17 runs reported that it
was refused; running a single test file was refused too. The owner said yes to a short list for each project that they approve.

How Claude Code reads such a rule was tried on 2.1.358 (2 January 2027, harmless commands) and agrees with its documentation:

| Written | With `Bash(npm run brief -- *)` |
| --- | --- |
| `npm run brief -- a`, two spaces, a line continued with `\`, `2>&1`, `timeout 20` before it | runs |
| `npm run brief` | refused: what stands before the star has to be there, and a trailing ` *` alone matches the bare command too |
| `… && x`, `; x`, `\| x`, `& x`, a second line | each part needs a rule of its own, or is one that Claude Code takes for reading |
| `$(x)`, `` `x` ``, `<(x)`, `${X}`, `( … )`, `FOO=1 …` | refused |
| `> file`, `< file` | inside the folder by the rules for files, outside refused |
| `npm run brief --script-shell=x` | refused; with `Bash(npm run brief *)` it ran `x` |

So the star is held by Claude Code. What is not held is what the named program makes of its arguments. npm takes an option before `--` for itself. pnpm
9.15 on Windows hands arguments to a shell as they come, and one with a quotation mark in it ran a command of its own.

## Decision

1. **`Roadmap.may_run`:** at most 12 commands, each with whether further arguments may follow (else exactly as written) and, if wanted, when to run it.
   Empty for every project until somebody says so. Nothing is proposed and nothing is taken from a folder by itself.
2. **It is the person's:** changed in How she works, or by an app they signed for setting projects up (`may_run` of `project_add` and `project_configure`,
   [0231](0231-an-app-looks-after-projects-on-one-signature.md)), whose receipt names the whole list.
3. **Only a known form may stand there** (`openwork/allowed.py`): a script or target of the project's, a test or build tool, a file of its own, in plain words.
   Refused, each in words that say why: shells and whatever starts another program, `node -e`, `npx`, `npm exec` and what else fetches a
   package, git, a chain, a pipe, a file, a wildcard, a substitution, quotation marks, a setting before it, characters that hide, a path
   outside the project, options that name a program, and every program not known there. One bad command keeps the whole change out.
4. **Further arguments follow only where they reach the project's own script as they stand:** `npm run` and `npm test`, after `--`, and a file given to `node`,
   `python` and their like. Everything else is allowed exactly as written.
5. **Athena runs none of them.** They become Claude Code's rules for a run, and the brief of every agent, Codex in its sandbox and a swarm's too, names them with when
   to run them. The list is judged again each time a rule is made of it.
6. **It goes to the person's other computer as the checks do:** read there command by command in the offer, and taken over only with the same yes. A later
   change does not follow. What does not pass that computer's own judgement is left out of the offer.

## Consequences

- It is no wall. Behind `npm run brief` stands a script of the project's, and an agent may edit it, as it may a test that a check runs. The list
  keeps an agent from running anything at all in one step, and keeps what it may run short enough to read. The window says so beside it.
- The checks keep the rule they had: a star after any of more than one word, pnpm's among them. By the same measure that is wider than this list. It was not changed here.
- A tool that Athena does not know needs a script of the project's that starts it.
- yarn, bun, deno, poetry and the others were not tried with hostile arguments, so nothing may follow them.
- Turned down: a list proposed from the folder's instructions (a file anybody can commit would ask for its own permission), and a switch that allows
  every script of `package.json`.
