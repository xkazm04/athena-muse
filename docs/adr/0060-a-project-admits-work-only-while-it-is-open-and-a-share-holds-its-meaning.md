# 0060 - A project admits work only while it is open, and a share holds its meaning

Status: accepted; superseded in part by ADR NEXT-us (item 4: no share is chosen any more)
Date: 2026-12-21

## Context

The council review of 21 Dec found that a closed or erased project left some doors open:

- **Erase.** Erasing a project ended its agents' leases but not the plain leases an outside host
  held (ADR 0015). A token issued before the erase still worked. A `remember` through it wrote a
  fact for a project that was no longer there, and the export then carried that fact.
- **Doors a close left open.** Closing refused a turn, a signed card, a twin's mission, a routine
  run, an agent and a new lease (ADR 0049), but each door checked the phase on its own and some had
  no check. After a close, a rehearsal still played on the Notion practice page (one page and six
  appends, simulated), going live switched the account writes back on, and a report was still
  composed. An MCP tool call was checked against its lease before its body was read and never
  again, and a project that was not there read as open.
- **A cleanup that could be lost.** The cleanup on close (ADR 0049) ran after the phase was
  committed, as a separate step. If it was cut off, nothing finished it: closing again changed
  nothing, and a restart did not look.
- **A share that changed its meaning.** The person's choice of what an outside host sees of the
  report kept block ids and field names. A count shared under one id and recomposed as a list of
  record titles under the same id reached the host as the list, with no new decision. A plain lease
  whose share was empty still read raw records through `record_list`: the share narrows only
  `show_report`, and a plain lease has every tool the project offers.
- **The wrong unit.** A figure in the report an outside host read carried the part's own unit word,
  so a USD reading showed as EUR when the part's settings said EUR.

## Decision

1. **Erasing a project ends every lease on it**: an agent's lease, an outside host's plain lease and
   a turn's lease. The next call with any of them is refused as a missing lease (401).
2. **One admission check** (`admission.admit`): a project that is not there is refused
   `unknown_ref`, a closed one `space_closed` with what was refused. Core is always open. The doors
   that start work use it:
   - every MCP tool call, at dispatch: the lease must still be held (not revoked, ended or dropped
     since the door checked it) and its project there and open. `POST /mcp` checks the lease again
     once the body is read;
   - a twin's rehearsal (again once the project is held busy), its going live (under the same hold,
     so a close waits for it), and every model call its routes make (setup, samples, goals, the
     preview);
   - a report's composition, asked for or triggered by a change in its records;
   - an outside host's lease and an agent connecting.

   Reading what a project keeps, exporting it, correcting it, pausing its twin and erasing it never
   pass this check: they stay open on a closed project.
3. **The closed phase is the cleanup's record.** The cleanup stops only what still runs, so it can
   run any number of times. It runs on every close, the first or a repeated one, and at startup for
   every closed project (`retention.finish_closes`). A close cut off before its cleanup finished is
   therefore finished by the next close or the next start. A repeated close that stopped something
   answers `retention` with what it stopped; one that found nothing left answers the summary alone,
   as before. A project whose cleanup fails at startup is logged and tried again at the next start;
   it never keeps the daemon from starting.
4. **A share holds its meaning.**
   - Each chosen part is kept with what it meant when it was chosen (`report_shares.meaning`): its
     kind, its binding and its settings (the fields its rows show, its stages and sides, its limit,
     bins and unit). Its title and width are words and layout, not meaning.
   - The comparison is made at every read, so a recompose, an edit, a rollback or a reused layout
     is covered. A part whose meaning changed under its id is withheld from the host, and from the
     app's page about it, until the person chooses it again. `HostShare.changed` lists such parts.
   - A share kept before meanings were kept withholds every part until it is chosen again.
5. **A report-only lease.** `POST /mcp/lease` takes `scope`: `project` (the default, as before) or
   `report`. A `report` lease is offered `show_report` alone, narrowed by the share, and is refused
   in a project that keeps no report. `McpLease` and `PlainLease` carry the scope. An agent's lease
   is unchanged.
6. **A figure carries the unit its records hold.** The part's own unit word stands in only where the
   records hold none, as on a count. This holds for `show_report`, the app's page about it and the
   report parts in her replies, which read figures the same way.

## Consequences

- An outside host that held a plain lease on an erased project gets 401 and must be given a new
  lease on another project.
- A tool call refused at dispatch answers an error result in plain words ("Refused: ..."), as any
  refusal does (ADR 0023), never a JSON-RPC error.
- A call already past the check when an erase commits can still finish its own write: the check
  narrows that window to the dispatch itself, and it does not close it.
- No new column records a pending cleanup: a cut-off cleanup is found by running it again. Startup
  reads one row per closed project, plus its routines and its twin.
- A recompose that changes a shared part's settings (a longer list, another unit word) withholds it
  until the person chooses again. This fails closed: the host sees less, never more.
- A `project` lease still reaches the project's records through its other tools. A host meant to
  see only the report is given a `report` lease.
- Wire: `LeaseScope`, `McpLeaseAsk.scope?`, `McpLease.scope`, `PlainLease.scope`,
  `HostShare.changed`. Store: one added column, `report_shares.meaning`.
