# Plans and budgets - how much is left, and until when

Built 2026-12-22; over all of the person's computers since 2026-12-27. Decisions: [ADR 0071](../adr/0071-what-is-left-of-a-plan-is-asked-of-its-own-program.md) (reading, pace, budgets), [ADR 0072](../adr/0072-routines-wait-and-accounts-change-only-as-the-person-set.md) (holding, accounts, chat, notices), [ADR 0118](../adr/0118-the-bar-at-home-says-what-is-left-which-computers-are-on-and-which-friends-are-there.md) (one list over the computers, and the bar at home). A project's own limits, which refuse a call, are another thing: [Spend limits](spend.md).

## What it does

- Says how much of the Claude and the ChatGPT plan is used, when each limit starts again, and whether it lasts until then at the present pace (est.).
- Says what each provider's key cost this month in Athena's own calls (est.), against a budget.
- Holds the routines the person marked as able to wait, near a plan's end or at a budget.
- Keeps more than one Claude account, and moves between them by hand or, when switched on, by itself.
- Tells the person once, and lets them read and change every threshold in a chat with Athena.
- Lists every way she can think on this computer and on those paired with it, and how much room each has.

## How it works

- **Routes** (behind the daemon's token). The `usage` event says something changed, with a `notice` when there is something to tell.

  | Route | What it does |
  | --- | --- |
  | `GET /usage` | the plans, the keys and what is held; reads rows only |
  | `GET /usage/across` | every way on this computer and on the paired ones; reads rows and what the others said |
  | `POST /usage/refresh` | reads everything watched now |
  | `GET /usage/history?source=&window=&days=` | the kept readings of one limit |
  | `GET /ledger/activities?month=&space=` | who does what: a row for each activity and model of a month, or of the last 30 days ([ADR 0226](../adr/0226-who-does-what-is-told-by-activity-and-model.md)) |
  | `GET /ledger?called=<hours>` | when each engine was called in that time, over every project; calls in the same 400th of it are told once, and none is left out |
  | `GET`, `POST /usage/settings` | every setting with its range and default; change one with `{key, value}`, null for the default |
  | `GET`, `POST /usage/accounts`, `DELETE /usage/accounts/{id}` | the Claude accounts |
  | `POST /usage/accounts/{id}/use`, `/sign_in` | make it the account of the next call; open Claude Code's own sign-in |
  | `POST /engines/{id}/sign_in` | the same for this computer's own Claude Code or Codex, from the first meeting |
  | `/usage/admin-keys/{provider}` | save or remove an organisation's admin key without trying it; the person's way in is [`/key-add`](keys.md) |

- **Reading a plan.** Claude Code answers `/usage` with no model call; Codex answers `account/rateLimits/read`. Each watched plan is read every `poll_min` (15 minutes), while Settings or an open project runs on its engine, or as the person set. Under local-only nothing is started.
- **States.** `ok`, `stale`, `unread`, `signed_out`, `unreadable`, `not_installed`, `off`, `local_only`, each but `ok` with its reason in plain words. A failed read keeps the last figures and their time. A limit past its reset is `rolled` and has no figure.
- **Pace and forecast** (est.). Use is compared with the time gone when it was read. The forecast is from the last `pace_recent_h` (24 hours) of readings once they span an hour, else from the whole limit so far. Before `pace_after_pct` (5%) of the time is gone nothing is said.
- **A key's month.** The ledger's metered rows and running holds, across all projects and the core, in UTC. A call whose price is not known is counted beside the sum, not hidden in it. With an admin key, what the provider says the whole organisation spent is shown apart.
- **Holding.** `can_wait` on a routine (`POST /routines/{id}`). The run is skipped with `plan_low` or `budget_reached` and stays due. Nothing is held for a plan whose use is not known now, or while another account is about to take over.
- **Accounts.** At most 10, the computer's own among them. A folder Athena made is signed out and deleted when its account is removed; one the person named is left alone. On Monitoring, an account of this computer opened whole lists them all: **Add an account** takes a name and opens Claude Code's own sign-in, and the one in use stays in use. `signing_in` says that its window is open; the page then says it waits, that the window was closed before anybody signed in, or, where no window opens, the line to run. Removing one is asked again in its place.
- **Across computers.** A way is a provider's plan, a key, the [free trial](trial.md), or a model that runs on one of the computers. It is listed while it is watched or in use. The hello between paired computers carries them every half a minute (`usage` in `GET /peer/hello`, never to a phone), at most 20 of a computer and 12 limits of a plan, and each value is typed again where it arrives.
  - A plan that several computers are signed in to is one way with its newest reading, told by a mark of its account. The account never leaves its computer; the name the person gave it does. A computer whose program is signed out has a way of its own that says so. A key is a way on each computer, because each counts its own calls.
  - **Room**, by this computer's settings: `out` from `hold_at_pct` (until the last of the full limits starts again) or when a key's budget is spent; `low` when a limit runs out `notify_early_h` or more before it starts again, that is hours of a week and a share of them of a shorter limit, or from `notify_budget_pct` of a budget; `unknown` when no reading stands. One model's own week counts only where that model is in use.
  - A computer that is off keeps what it said last, with the time. One that has told nothing since the start, or whose Athena is older, is in `silent`. One that took this computer out is forgotten, and one that is taken out here takes its ways along.
- **In a chat.** `usage_status`, `usage_settings` and `usage_set`. A change asked for in a turn that read a page, an app or the records waits for a signature. Its card names what it signs as changing one of your settings.
- **Notices.** `plan_low`, `runs_out_early`, `unused_near_reset`, `budget_near`, `budget_reached`, `switched`, `trial_low`, `trial_used_up`. A system notification, in front of the window too: only [Home's bar](home.md#what-the-bar-says) shows how the plans stand.
- **Code.** `src/athena/usage/`: `params.py` (the settings), `readers.py`, `pace.py`, `plans.py`, `accounts.py`, `money.py`, `costs.py`, `admin_keys.py`, `acting.py` (holds, the switch, notices), `across.py` (every computer), `tools.py` (chat), `part.py` (the round, every minute), `routes.py`.

## Verified by

- `tests/test_usage_readers.py`, `test_usage_pace.py`, `test_usage_plans.py`, `test_usage_accounts.py`: real answers of both programs captured on 2026-12-21, pinned times, no provider's program started.
- `tests/test_usage_money.py`, `test_usage_costs.py`, `test_usage_admin_keys.py`: the ledger's month, and the reports in the form the providers' documents give.
- `tests/test_usage_holds.py`, `test_usage_switch.py`, `test_usage_notices.py`, `test_usage_tools.py`; `apps/desktop/src/lib/notify.test.ts`.
- `tests/test_usage_across.py`: one plan on two computers and two that only look alike, the newest reading, a computer that is off, silent, removed or taken out, room by each rule, hostile answers typed again; and two whole daemons over loopback that tell each other with their hello.
- `scripts/usage_seam.py` (live; not in the gates): 8 of 8 on one computer (Windows on ARM64), 2026-12-22. The real daemon read both plans in 3.8 s, told a reached limit once, read an empty Claude folder as signed out, changed a setting in a chat on Claude Code, and read nothing under local-only.

## Open

- **Not tried for real:** two Claude accounts, the sign-in window and the sign-out, Claude's 5-hour line, both cost reports (no admin key here), and macOS.
- **Not tried between two real computers.** Outside Windows the sign-in is a command the person runs.
