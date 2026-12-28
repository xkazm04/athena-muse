# Static projects

A project that waits ([need lifecycle](../concepts/next-gen-ui/LIFECYCLE.md), section 5). Three things wake it: the person, a schedule, a date that comes due.

## What it does

- **A schedule** reads one page on a site the project trusts, keeps what the person asked for as notes, only what is new, and sends nothing. It is set on the project's page (the Schedules panel) or by asking Athena.
- **A site not yet trusted.** A schedule may name one, as a project kept from a need must: it is there, reads nothing, and says it waits on your signature. The card trusts that site for that project; her browser may then open and read it, and clicking or sending there still files its own card.
- **Since you last looked.** Above the project's overview, and above an open-ended project's own work: new finds, what routine runs came to and the dates that came due, newest first. A check that found nothing new is not a change. It is absent when there is nothing. A schedule or routine that has been failing since, or is skipped for something only the person can end (a sign-in, her browser closed, no engine, the monthly budget), is said, beside what it found while it worked. It is seen up to when it was read: by Mark as seen, which counts the whole list; or by leaving the project, hiding or putting the window away, only when every change was on screen (those folded behind "more" stay new until opened). The project's other pages are not leaving it. A later read that fails is said over the older answer and marks nothing.
- **What the schedules found.** On a static project's own report too, not only on its page: each schedule with when it runs, how its last run went and when the next is, then the notes it found on its site, newest first (`standing/Finds.tsx`). It stands beside the answer a project was kept with. Absent while the project has no schedule.
- **She tells you what she found.** A run that found something new, or saw a figure change, is counted on the project: Home says "N new" beside what waits, until you have looked (the strip's own rule). With the window away, one notification names the schedule and the number, never a page's words; `notify_finds` turns it off and the count stays. A schedule's first look is a starting point: its finds are kept, the strip says "A starting point: N already there", and they are neither new nor told.
- **A change is noticed.** Where what you keep asks about a figure (a price, a rent, a count, a date), a find carries it. When the page later shows another value, the note gets a new revision with the new figure and the old, and the strip says "was X, now Y". If you edited the note, your words stay. A reworded listing is still not news, and a find you removed does not come back because its price moved.
- **A schedule that stopped working says so.** A page that could not be read at all (down, timed out, no answer) is a failed run with its reason, and it is tried once more after `fetch_retry_minutes`, then waits for its usual time. A schedule that used to list items and whose last `blind_after_runs` runs listed none says it may have stopped working, on its row and in the strip, until a run lists something again. A page that answers with an empty list is a quiet day.
- **A site that moved** (to `www.`, to https, to another host) is said, with where to. One card asks you to trust the new site, showing the old address and the new; nothing is read there before you sign, and once signed the schedule reads the new address. While the card waits it is the one thing that waits: the failed run is not counted beside it. A page that answers with a sign-in is still said as signed out.
- **With the window closed.** While a schedule is on, or an open-ended project has night work, closing the window hides Athena to a tray icon (Open Athena, Quit Athena, in the person's language) and her background service keeps running. The first time the window asks: it says what still runs and that it goes on, and the person closes it with her going on, or stops her, or keeps it open. The choice is kept on this computer (`standing/leaving.ts`), silent from then on, and "Ask me again" stands beside the schedules. A page that does not answer within 1.5 s is put away without the question. Quit ends both. With neither, closing quits as before.
- **After she was quit.** With the first schedule, or the first night work, she offers a Windows Task Scheduler entry, `Athena\Schedules`, that starts her hidden as a schedule comes due or at the night's start hour. It is made only on a yes.
- **The computer awake.** Before the first night's work she asks, once, whether she may keep the computer awake while she works. With a yes it stays awake while a run works, and for a night from four hours before it begins until nothing more can start; only while it is plugged in, and the screen may go dark. Closing the lid, the power button and Sleep in the menu still put it to sleep. Tonight says before bed when it runs on battery, and how it stands is beside the night's hours, with a way to change it.

## How it works

- **The routine** is kind `fetch` (`routines/fetch.py`): every 15 minutes or more, or daily at HH:MM on this computer's clock. A run reads the page in her browser (a trusted site, ADR 0014), lists the matching items with one model call that has no tools, and keeps each new one as a `note` tagged `found`, keyed by its address, else its title (entries that share a title and have no address are told apart by their text), with the site as its origin. It runs under a routine's spending ceiling, and Pause, Resume and Run now are a routine's.
- **A long page** is read up to `page_read_chars` of text, and its links have that much room of their own, cut by whole lines. Where text or links were left out (her browser also lists only 200 links), the fence says how much of the text was given, the run says part of the page was not read, and the schedule's line says it. Every routine that reads a page reads it this way (`routines/context.py`).
- **On the simulated engine** no model judges what matches what you asked to keep: every link of the page is an item, its text marked `(Simulated)`.
- **Only new.** A digest of each key is kept (`standing_found`), so a find the person removed does not come back. A run keeps at most `fetch_max_items`; the rest come with the next one.
- **Another's words.** The page reaches the model only inside its fence. A turn that later reads the notes is tainted like any turn that reads records (ADR 0064): what it wants remembered or scheduled waits on a signature.
- **By asking.** `schedule_fetch` is offered in the person's own chat turns, in an open project, never to a connected app. In a turn that read outside words it files a card and sets nothing until signed; where the site is not trusted, that one card says it trusts the site and signing it does both.
- **The signature for a site** (`standing/trust.py`): action `site_trust`, one waiting card per project and site, filed by the daemon and offered to no model or outside client. The routine says where it stands (`trust`: `waiting` or `missing`, and `trust_card`), is never due, and is counted neither for the tray nor for the task entry. Declined, it stays and reads nothing; adding it again asks again. Removing the last schedule that wanted the site takes the waiting card with it, or the trust the signature gave (`sites.for_schedule`). A site trusted in another way, by an earlier version's sign-in step, is never touched. The sheet names the card's site, page and schedule in words (`standing/card.ts`).
- **What counts as new.** Each run keeps how many of its finds are news and how many figures changed (off the wire). `finds` on a project's summary is their sum over the runs since the last look, in one read for every project; the `routine` event of a run with news carries the same number as `finds` when `notify_finds` is on, and the project's `space_changed` follows either way. A schedule's first look is the first run that listed its page, so a failed or unreadable first run is not one, and what `fetch_max_items` left for later was there already. A schedule that ran before this is past its start. The find's row in the report shows a changed figure as was and now, named for a screen reader.
- **Figures** (`routines/figures.py`). The extraction call also returns `figure`. Two readings are compared by value when both are one number with at most a currency and a scale (9.4M against CZK 9,400,000, Arabic digits), else by their cleaned text (a date, a price per month). A currency named on one side only is no difference; a figure missing this time is no change; the first figure read for an older note is recorded without a word.
- **One item, several addresses** (`routines/address.py`). Session and tracking parts (`sid`, `sessionid`, `phpsessid`, `jsessionid`, `fbclid`, `gclid`, `utm_*` and a few like them) do not make a new find, nor does a move between http and https or `www.` and without. Any other parameter keeps addresses apart. A find kept under its longer address is not found again. After a move to another host the items have other addresses, so what is listed there is kept again, as a starting point: neither counted as new nor told.
- **One more try.** A run that read nothing of its page is marked in its row (kept off the wire), and the next run is due `fetch_retry_minutes` after it, or at the usual time when that is sooner. The retry is marked too, so a second miss in a row waits for the usual time. Both are read from the runs table, so a restart neither loses nor doubles it.
- **May have stopped working.** Counted are items *listed*, not items kept, so a week with nothing new is healthy. A run that could not read its page, or got no usable answer, is not counted: it is already said as failed or stopped.
- **What tells a move from a sign-in.** The page ended on another origin that shows no password field, has no sign-in path and whose host does not begin like a sign-in one (`login.`, `accounts.`, `sso.`, `id.`…). That cannot tell apart a consent or interstitial page on another host, which is asked for as a move and named on the card, nor a site whose every page carries a password field, which reads as signed out. A move to a site the project already trusts is followed without a card. A declined move is not asked again, and the run keeps saying where the page went.
- **What keeps running** is `GET /standing`: `active`, the schedules that may run; `night`, the open-ended projects with a run going or one a night run could start (`standing/night.py`: an adopted folder, an agent chosen that can work contained as asked, and a goal the night host itself would take, `runs/night.pick`: a queued one, or under `picks` a proposed one of the first priority that no run has worked; none while engines are local only or the night hours are equal). The shell asks it when the window is closed (`apps/desktop/src-tauri/src/tray.rs`). A second launch reaches the running Athena; `--background` starts hidden and ends again if nothing keeps her.
- **The task entry** (`standing/backstop.py`) has a daily trigger per time of day, one at `night_from_hour` while a project can run at night, and one repeating at the shortest interval. It starts the program the shell names (`ATHENA_SHELL_EXE`), which it does only on the person's own data folder, so a daemon run by hand, a test or an `ATHENA_DATA_DIR` run never touches the computer's tasks. It is made again when the times change and at each start, and removed when no schedule is on and no project can run at night (read on each tick of the routine host). A yes lasts while there is a schedule or an open-ended project; a no is kept.
- **Keeping it awake** (`standing/awake.py`, `power.py`; [ADR 0103](../adr/0103-a-nights-work-keeps-the-computer-awake-on-a-yes.md)) is one request to Windows for the system and her own execution, which `powercfg /requests` lists as "Athena is working on a project". The night host looks once a minute, after it has looked for a goal to start, and at once when a setting changes: held when the answer is yes, the computer is on mains, and a run or a signed merge's checks work or a night is under way or near (`awake_before_h`) in which a goal can still start as this computer stands (`standing/night.startable`: the host's own rule, and what Tonight would say stands in the way). Windows drops a request when somebody puts the computer to sleep, so a held one is taken anew at the first look after any sleep and every three minutes. The windows hear of each change (`standing_changed`). It drops it too when a program switches the screen off, as some screen savers do ([ADR 0107](../adr/0107-a-screen-a-program-switches-off-ends-no-night.md)): a held one is taken anew the moment the screen goes dark, and then she reads in Windows' own log what the dark meant. With Sleep in a menu, or with a lid or a button that is set to it, somebody wants the computer to sleep: she lets go, and holds nothing until the screen has stayed lit for 28 seconds. Only the service that runs hears of the screen (`server.py`'s lifespan), not a daemon that a script or a chore's test run opens. A plan past its limit keeps the night open only when its window is known to start again before the night ends.

## Routes

| Route | What |
| --- | --- |
| `POST /spaces/{id}/schedules` | a new `fetch` routine |
| `DELETE /routines/{id}` | removes a schedule (only a `fetch`); what it found stays |
| `POST /spaces/{id}/seen`, `GET /spaces/{id}/since` | looking (at what was read at `until`; omitted, now), and what changed since |
| `GET /standing`, `POST /standing/backstop`, `POST /standing/awake` | what keeps running; the yes or no to the task entry, and to keeping the computer awake |

## Settings

`schedules_max` (10 per project), `fetch_max_items` (30 per run), `page_read_chars` (20,000 per page), `since_lines` (3 rows before the strip folds), `fetch_retry_minutes` (30), `blind_after_runs` (3), `notify_finds` (on), `keep_awake` (ask, yes or no; ask), `awake_before_h` (4 hours, 0 to 12). They change in a chat like every other usage setting.

## Verified by

- `tests/test_standing_*.py`: the rules of a schedule; two runs over a page really served on loopback that keep only new finds and only read it; the taint of what was fetched; the strip's answers; the chat tool, clean and tainted; the signature for a site, signed, declined and withdrawn; what counts as night work, with `openwork`'s two calls faked; the task entry against a fake runner (never `schtasks`).
- `tests/test_awake.py`: when the computer is held and let go, also when its screen goes dark or its lid is shut, with a request, a screen, a lid and a log of the test's own (two tests ask the real Windows: one makes a request and ends it at once, one hears of the screen and reads the log).
- `apps/desktop/src/lumen/standing/standing.test.tsx`; `tray.rs`'s unit tests.
- By hand on Windows 11, the built shell on a scratch data folder: with a schedule on, closing the window left the service answering and a tray window up, and the tray's Quit ended both; with none, closing quit; `--background` started with no window. A second launch was tried with a build that forced one instance on: `--background` left the window hidden, a plain launch showed it, and the same service kept answering. The task XML was parsed by Windows' Task Scheduler without being registered.

## On a real model

Played on Claude Code with Sonnet, 22 Dec 2026, on a flat sale kept from a need: a daily schedule on a
simulated listings page served on loopback, its site signed, run twice (3 kept, then 5 found and 2 kept).

- `schedule_fetch` was never offered to a real model: Claude Code reaches Athena's tools through the MCP
  server, whose list for a chat turn left it out. It is offered there now, in the person's own turns only.
- Asked in the kept project how the price compared with "the listings you found", she said she had found
  none, and read nothing. A turn of the person's in a project with schedules is now told them, and how
  many notes they kept, with `record_list` named. Asked again: she read the five finds and set them side
  by side with a price per m², and narrowed her own estimate. A project with no schedule is told nothing.

## Open

- Not tried: a schedule reading a real site with a real model; the task entry registered for real.
- The computer is kept awake for agent runs only, and on Windows only; a schedule missed in sleep is caught up once (ADR 0051).
- Not tried: a whole night with the computer held awake and nobody at it.

## Decisions

### ADR NEXT-ba: a moved page moves only with a signature

A redirect is another's word, so it widens nothing: the daemon files a `site_trust` card for the address the page ended on, and only the signature trusts it and moves the schedule. Considered: following a move to `www.` or https by itself, as the same company's; which site is the same company is not something an address says.

### ADR NEXT-a: a schedule's site is trusted by the person's signature (amends ADR 0014)

ADR 0014 let only a chore's onboarding trust a site (chores have since been taken out, ADR NEXT-ch). A project kept from a need has had none, so a schedule there files a card that trusts its site for that project ([LIFECYCLE.md](../concepts/next-gen-ui/LIFECYCLE.md), section 2: a signature is asked when she would read something that needs a grant). Nothing but the signature grants it: an address typed, asked for in a chat or suggested by a page only names the card. The grant lasts as long as something needs it: with the last schedule on that site it is taken back. Considered: refusing the schedule until a chore signs in, which leaves a kept need with no schedules; and trusting the named site at once, which lets a suggested address widen what she opens.

### ADR NEXT-F: entries with one title and no address are counted, then told apart by text

There is a new one only when the page lists more of that title than were found before, and it is one whose text was not seen. So when an entry's text changes it is not found again, and the note keeps the first text. The cost: an entry that replaces another of the same title between two runs is not found. Considered: keying by the text, which finds the same entry again whenever the page or the model words it differently.

### ADR NEXT-F: seen means shown

The mark moves to the second before the shown answer's `at` (stamps are whole seconds, so a change made in the second of the read comes back, sometimes once more than needed), never back and never past now. Leaving marks only when the whole list was on screen; otherwise folded changes would be cleared unread. Considered: marking only the rows on screen, which needs a mark per change.

### ADR NEXT-b: she stays on only while there is something to run

The tray follows the schedules that may run and the night work waiting, not a setting: nothing to run, closing quits. The task entry is the person's yes and follows the same two, so it never starts her for nothing. Considered: a Windows service, or starting at sign-in. Both run whether or not anything waits.
