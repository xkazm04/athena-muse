# 0030 - One adaptive workspace for the current decision

Status: proposed
Date: 2026-12-20

## Context

The [five prototypes](../concepts/universal-ui/README.md) explore how a single request
can bring up an art comparison, release timeline, OCR evaluation, applicant comparison
or listing sheet. A project can have many tools and saved views. Requiring a person to
navigate those structures first would make each new project harder to use.

## Decision

Propose one foreground workspace. Keep the active project and twin, evidence, next
decision and request field in stable positions. Choose the middle of the page from
the current task. Preserve each project's draft, selection and preferred engine when
switching. Offer supporting detail on demand and a text fallback.

For a production version, narrow the search before asking a model to compose a view.

1. Resolve an explicitly named project or twin against a local index. Otherwise prefer
   the active context. Ask when multiple plausible contexts have different permissions.
2. Resolve the requested operation to allowed capabilities. Select a scoped API or
   MCP tool when available, then a permitted website reader. Normalize their outputs
   to typed records with revision, source and time.
3. Retrieve a validated component tree by task, input schema, device size, project
   scope and catalog version. Refresh data bindings independently. Compose only missing
   branches and keep the last valid layout. Project state stays out of reusable templates.
4. Propose a provider or effort change only after replaying representative cases within
   the project's approved data destinations and budget. Keep model choice separate
   from authority, as in [ADR 0029](0029-the-desktop-owns-delegation.md).

## Consequences

Measure time to the right decision, incorrect project switches and requests for a
missing control. A single viewport can hide needed context. Keep evidence and comparison
controls accessible, and allow scrolling with large text or a very small window.

The existing paired-device workflow stays intact. A future cloud transport could
carry encrypted revisions of project records, approved layouts and model preferences.
Conflicting edits would need explicit resolution. Keep keys, live tool grants and
pending execution local, and prevent a restored snapshot from replaying side effects.

The prototype has five prepared routes, local browser state and manual file transfer.
It does not change the running desktop, wire contract, device pairing or cloud access.
