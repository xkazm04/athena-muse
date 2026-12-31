# 0235 - A project names who reads its finished work, apart from who builds it

Status: accepted; amends [0190](0190-work-is-read-before-it-is-signed.md)
Date: 2026-12-31

## Context

Finished work is read by a model of another maker when the project's agents name one ([0190](0190-work-is-read-before-it-is-signed.md)). So whoever
was to read could build too. The owner wants Claude alone to build and GPT's strongest model to read.

## Decision

1. **`second_reader` of a project's plan** names an agent and, if wanted, its model. It is asked first, whatever the project's agents are, gets no
   tools as every reader, and builds nothing.
2. **When it cannot answer,** the project's own model reads, as before. Nobody reading at all still leaves the piece to the person.
3. **It is of this computer,** and does not cross with a project that is on two: it names an account that is signed in here.
4. An app the person signed for sets it (`second_reader`, `second_reader_model` of `project_configure`, [0231](0231-an-app-looks-after-projects-on-one-signature.md));
   the window shows it.

## Consequences

- What was changed in the project goes to that maker too: the answer to [0135](0135-a-consult-asks-once-on-the-persons-press-and-applies-nothing.md)'s rule is the person's naming.
