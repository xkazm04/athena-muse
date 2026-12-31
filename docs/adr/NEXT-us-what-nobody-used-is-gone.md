# ADR NEXT-us: What nobody used is gone

Status: accepted
Date: 2026-12-31

## Context

A list of what is built and used by nobody was made on 31 December 2026, and the owner decided each entry. Every one was
looked up again in the code before it went (window, daemon, scripts, tests, what outside programs are offered).

## Decision

1. **Three settings of a page** are gone: *Try a new page out before you get it*, *Say on a page what matters today* and
   *Read a page again after a day you wrote on it*. Nothing read them, and the steps they named were never written. The two
   limits of making an Athena of one's own were already in no list while `MAKING_OPEN` is off, and stay so.

## Consequences

- Nothing of a person's is deleted: a stored value, column or table that lost its reader stays where it is, unread.
