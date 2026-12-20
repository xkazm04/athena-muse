# 0031 - Keep evidence in reach as decisions grow

Status: proposed
Date: 2026-12-20

## Context

The [first workspace](0030-one-adaptive-workspace.md) fits five short examples in a single
viewport. A real release has dependent workstreams, a document batch has many disagreements,
and new questions arrive while tools are still returning data. Rebuilding the whole view can
displace the evidence the user intended to compare.

## Decision

Test two distinct ways to spend the same screen space in the
[interactive studies](../concepts/workspace-studies/README.md). Hold the records and
decision rules constant. Keep the current selection when switching designs.

In Flow, reserve room for expected results and an answer. Fill the space as groups arrive.
Let a follow-up reuse the previous visual or compress a comparison into a selector.
Keep a pinned finding and a return path to older selections. In Depth, start with the whole
comparison. Open the selected record and its evidence in context. Keep drafts and decisions
independent of which layer is visible.

For a future renderer, give every request a project, revision, region and available bounds.
Let the model propose a component and priority for each region. Have the desktop validate
those choices and reject late results whose target was superseded. Preserve focused inputs
and data bindings outside the affected region. Tool authorization remains independent of
the view, as described in [ADR 0029](0029-the-desktop-owns-delegation.md).

## Consequences

Flow reserves space that may go unused. Depth can hide a useful comparison while inspecting
a record. Test both with the same tasks and measure the time to find the original evidence,
the number of repeated selections and any incorrect decisions after switching context.
Try combining the two only if the comparison supports that choice.

These are scripted prototypes. The work changes no desktop runtime, model access, wire
contract, sync behavior or delegation policy.
