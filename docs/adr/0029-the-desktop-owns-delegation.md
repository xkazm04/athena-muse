# 0029 - The desktop owns delegation across providers

Status: proposed
Date: 2026-12-20

## Context

The [personal agent study](../concepts/personal-agent/index.html) asks whether Athena should
live inside an existing assistant or work independently. A person should be able to change
the model drafting a reply and keep the same approved audience, evidence and view. A remote
host has its own identity, billing, permissions and availability.

## Decision

Propose keeping the local daemon as the authority for each delegated action. A provider,
coding worker or connected host can propose work within its scope. The daemon checks the
current account, recipient, content, evidence revision, allowance and expiry immediately
before execution. A change to the model or destination requires fresh checks. Saved layouts
and voice examples convey no permissions. Start external host access with a scoped read-only
report as in [ADR 0021](0021-the-project-report-is-also-a-view-inside-agent-hosts.md).

## Consequences

This keeps a usable desktop path if a host or provider changes. The cost is maintaining
adapters, isolating workers and pausing local work while the device sleeps. The proposal
needs a rehearsal across providers before real sends. It changes no running policy,
wire contract or existing lease.
