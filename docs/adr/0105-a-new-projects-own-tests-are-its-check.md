# 0105 - A new project's own tests are its check

Status: accepted
Date: 2026-12-26

## Context

A run must pass the commands the person agreed to by name, and an agent without a sandbox may run only those
([open work](../features/open-work.md#containment-said-plainly)). A folder made for an idea (ADR 0104) has no
command to agree to yet. In the first real trial (Claude Code, Sonnet, 26 December 2026, one run of 48 seconds)
the first piece was therefore written without anything having been run. The agent said so itself: "none of it is
verified by execution". Every new app would be built like that, piece on piece.

No model writes a command that is run with the person's rights (ADR NEXT-b). That stands.

## Decision

1. **The yes is to the project's own tests, not to a command.** The signature of an idea says that they run
   after each piece. How she works shows it and takes it back, and a command given there by name stands in for
   it. A folder that was there before keeps the question about its checks.
2. **What is run is one of a fixed few**, named by rule from the files at the top of the folder: `npm test`,
   `node --test`, Python's `unittest` and `pytest`, `cargo test`, `go test`, `make test`. Never a line a document
   says, nor a name of the folder's own.
3. **The agent may run the same few by itself**, and is told to leave tests that one of them runs. It is not
   given `npm`, `node` or `python` as such, since each of those runs anything.
4. **A run passes what its files name at the end and what they named at its start**, so it does not pass by
   taking its tests away. A piece that brings none is reviewed as before, and its card says that none ran.
5. **A command that ran no test tested nothing, whatever it says at its end.** Several of these programs go
   through with nothing to run. So she reads how many tests a command that passed says it ran, does not count one
   that ran none, and says so on the card. A run that deleted test files, after which one command says that it
   ran no test and none says that it ran one, fails. That holds for every project, and the card of any run
   names the test files it deleted.
6. **The first merged run whose tests ran names the project's checks:** what it passed last (at the signature,
   where that ran them once more), as far as the branch's files name it now. From then on they are commands
   like any others: listed in How she works, run for each piece, changed by the person only. The yes to the
   project's own tests stays beside them while one of them runs tests, so that the next agent, too, is told to
   cover what it builds, and that nothing is installed.

## Consequences

- A first piece can be tried by the program that builds it, and is tested once more when it is done.
- One yes covers whatever the agent writes into its tests. That is so for every agreed check: without a sandbox
  the agent has the person's rights in any case, and the signature says that beside this.
- A copy has no packages installed, and she proposes no setup here. New work uses what its language brings with
  it, and says in its summary when it needs a package. The person can add a setup command then.
- **Open:** tests of any other kind are not found, and then the card says that none ran. When a later piece
  brings a second kind of test, its command is not added by itself.
- **Open:** what a program says of its tests is known for Node, Python's two, Rust, Go, Vitest, Jest, Mocha and
  Deno. Any other passes by its exit code, as before. A test changed so that it tests nothing is not noticed:
  the branch shows it, and so do the files on the card.
- Rejected: asking the person for a command (this road is for somebody who does not program); taking the
  command from the agent's words (point 2); allowing `npm` as a whole (its `exec` fetches and runs anything);
  letting the first piece pass without tests for good (the next ones build on it).
