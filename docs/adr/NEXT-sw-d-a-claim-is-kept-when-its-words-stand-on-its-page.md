# NEXT-sw-d - A claim is kept when its words stand on its page

Status: accepted
Date: 2026-12-28

## Context

A project without a folder has nothing to build in, but it has questions. Several agents can look things up at
once, as they can build at once. A program has tests that say whether it works. An answer has none: a model
invents a source as easily as a fact, and a second model that reads the answer believes a well written one.
The design is in `docs/concepts/swarms`, under Research.

## Decision

1. **The yardstick is a rule and no model.** An agent answers in claims, each with an address and the exact
   words on that page. Athena opens the address herself, through the same door as every page she reads (public
   addresses alone, robots.txt, the person's switch), and looks for the words. Spaces, quotation marks and
   dashes count as alike; a figure or a word that differs does not, and neither does half of one. A claim whose
   words are not there is not kept, whoever vouches for it, and the next agent is told which and why.
2. **Then another reader judges what the rule cannot.** It sees each claim, its quote and the page's words
   around it, fenced, with no tools: does the quote carry the claim, and do the claims answer the question? It
   names the claims it finds carried, and only those are kept. Accepting without naming any is no pass.
3. **The agent can only search.** It sits in the sandbox in an empty folder, without a repository, a shell or a
   setup, and its provider's own search is on. What a page tells it to run cannot be run.
4. **Findings are written once, at the end.** Claims that stood wait in the swarm's row. The transaction that
   ends the swarm writes them as `finding` records with their page, so no crash writes one twice and a swarm
   that is dropped leaves none. A record that is there already is named and not changed. Their origin is the
   site, so one is taken out, or a whole site forgotten, like any other record.
5. **A chapter's text rests on its findings.** Each sentence names the claims it is made of. One that names none
   is thrown away, and so is one with a figure that none of them has. Without a model, or with the signed
   tokens used, the claims stand for themselves.
6. **The two kinds of swarm differ in one place.** Signature, starts, rounds, limits, Stop, questions and
   restarts are the conductor's for both. What a kind does itself is a `Way` (`swarm/ways.py`): the conductor
   is the one that builds, `swarm/research.py` the one that looks up.

## Consequences

- A page behind a sign-in, a PDF, or a page made by scripts carries no claim, even when it is right.
- What a page says can be wrong. A finding says that it stands there, and where.
- The person signs the questions, because they go to the provider and into its search.
- A paired computer takes no question. It would send its owner's network to pages the asking person chose.
- A project with a folder takes a goal and no question, so what a swarm does follows from the project.
- **Open:** one look-up used about 82,000 tokens in both real tries (n=2, 2026-12-28), and 2 million are set
  aside for the first ones, as for a build.
