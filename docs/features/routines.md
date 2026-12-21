# Routines

What was added to a project's routines after business Phase 2.

## A routine says when it last worked

A routine on the wire (`Routine`) carries `last_success` beside `last_run`: the newest run whose outcome is `ran`. A partial run, a skip or a failure is not a success, and leaves it where it was. A routine that has failed quietly for a week therefore still shows when it last did all it set out to. It is omitted while no run has succeeded.

- **Kept however old.** Each routine keeps its newest `RUNS_KEPT` runs, and its newest success as well, even when that success is older than all of them. The history page (`/routines/{id}/runs`) stays `RUNS_KEPT` long.
- **Read, not stored.** It is computed on read from `routine_runs`, as `last_run` is, so routines from before it read their success from the runs they kept.
- **In the window.** "Run now" puts a `ran` run in as the routine's last success until the daemon sends the routine again; any other outcome leaves it as it was. No new view: the strip draws `last_run` as before.
- **Code.** `src/athena/routines/store.py` (`last_success`, `SUCCESS`, the pruning in `write_run`) and `apps/desktop/src/main/store.ts` (`runRoutine`).
- **Tests.**
  - `tests/test_routines_last_success.py`: outcomes, pruning, a hosted run and a skip, and the wire.
  - `apps/desktop/src/main/report/routines.test.tsx`: Run now with a ran run and with a failed one.

## Open

- No window shows `last_success` yet.
