# Golden walks - the 50 golden paths walked through the app

Built 2026-12-22 (the port's golden track). Design: `docs/concepts/next-gen-ui/FRAMEWORK.md` (§10, the
measures), the golden paths in `docs/concepts/next-gen-ui/golden/`.

## What it does

- **The runner** (`scripts/golden/`, see its README). It walks each golden path through the real app in
  Chromium, on a fresh daemon and data folder:
  1. the sentence on `#start`;
  2. the build-up, answering each card one of the five ways out;
  3. the one signature, held;
  4. the workspace in Use, at L0 and L1;
  5. a turn;
  6. "It's delivered. What next?";
  7. Develop, with its suggested path signed.

  Each path gets `run.json` and a screenshot per stage. The run gets `report.md` and `report.json`.
- **What each walk records.**
  - The §10 measures: questions asked against the budget, Decide for me, answers changed, the time to
    the first sketch and to the first useful overview (both measured), and signatures held, declined
    or edited.
  - Against the path: whether the intake, the archetype, Use's panels and Develop's suggestion are the
    path's.
  - From the screens: console errors, requests beyond loopback, text under 12 px, cut text, text
    outside the window, and whether Use scrolls at 1280 × 720. Use is also checked at 1920 × 1080.
- **Scripted, and labelled so.** Everything runs on the scripted engine, which replays each path, and
  a scripted persona whose policy presses every way out (`cases.py way`). The persona's numbers measure
  that policy. "Did Athena understand what you need?" is left `null` for a persona model.
- **A real engine later.** `--real ENGINE` switches the daemon's engine and the persona at once. The
  persona model then answers, may decline the signature, and reviews the workspace.

## How it works

| File | What it holds |
|---|---|
| `cases.py` | The cases and the scripted policy. |
| `persona.py` | The scripted and model personas, with strict parsing of a model's replies. |
| `walk.py` | One walk. It waits for the page's finite animations before each screenshot and check. |
| `checks.py` | The screen checks, run in the page. |
| `report.py` | The report. |
| `run.py` | The command line. |

## Verified

`tests/test_golden_runner.py` checks the following:
- the case list is the 50 paths, with their budget, intake, archetype, develop and tiles;
- a selection reads ranges, numbers and ids;
- the scripted policy presses every way;
- a model's answer and review are read strictly;
- the report sums the measures and names what failed per path.

## The first walk (22 Dec 2026, before any fix)

All 50 paths ran on the scripted engine with the scripted persona. These are the measures, taken on
this computer's clock:

- **The walk.** 50 of 50 walked to the end.
- **Questions.** 228 asked, against a combined budget of 318. None went over its budget.
- **Matched to the path.**
  - The intake, the archetype and Develop's suggestion were the path's in all 50.
  - **Use's panels were the blueprint's in none.** Use drew the daemon's default layout: generic counts
    of requests, promises and files.
- **Clean.** 0 console errors and 0 requests beyond loopback.
- **Times.** The first sketch came in 0.28 s (median) and 0.44 s (max). The overview came in 11.3 s
  (median) and 14.5 s (max). The overview time includes the walk's own pace: about five answers, each
  waited for, and a 1.5 s hold.
- **Use at 1280 × 720.** It scrolled in 18 paths.
- **Text cut in the build-up.**

  | Where | Paths |
  |---|---|
  | The signature card's title | 47 |
  | Answer values | 27 |
  | The person's sentence in the card's head | 17 |
  | Blueprint names | 17 |

- **Text cut on the Develop sheet.** The sheet's title was cut in 23 paths.
- **The Ready card's own action.** It was pushed out of view in 20 paths. The walker could reach it only
  by scrolling the card in code.
- **Reopening an answer.** The walker could not reopen an answer before signing in 8 of the 16 paths
  that try. A wide intake folds the earlier answers away. The walker now unfolds them first, as a
  person would.
