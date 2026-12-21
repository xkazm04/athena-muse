# 0060 - A project admits work only while it is open, and a share holds its meaning

Status: accepted
Date: 2026-12-21

## Context

The council review of 21 Dec found that a closed or erased project left some doors open:

- **Erase.** Erasing a project ended its agents' leases but not the plain leases an outside host
  held (ADR 0015). A token issued before the erase still worked. A `remember` through it wrote a
  fact for a project that was no longer there, and the export then carried that fact.

## Decision

1. **Erasing a project ends every lease on it**: an agent's lease, an outside host's plain lease and
   a turn's lease. The next call with any of them is refused as a missing lease (401).

## Consequences

- An outside host that held a plain lease on an erased project gets 401 and must be given a new
  lease on another project.
