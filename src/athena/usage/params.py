"""Every value of the usage service that may be changed, in one catalogue (ADR 0072): its key, plain
words, range and default. What stays fixed in code only matches or thins readings (`pace.SAME_RESET`,
`pace.RECENT_MIN`, `plans.KEEP_EVERY`). The person changes one on `/usage/settings`,
Athena with `usage_set`; both go through `Params.set`, which refuses what is out of range.

A stored value that no longer fits its range reads as the default, never as a guess."""

from __future__ import annotations

import json
import math
from dataclasses import dataclass
from typing import TYPE_CHECKING

from athena import contracts
from athena.contracts import (
    ASKS_CEILING,
    OPTIONS_CEILING,
    USAGE_BUDGET_MAX,
    UsageProvider,
    UsageSetting,
    UsageSettingKind,
)
from athena.errors import ApiError
from athena.trial import address
from athena.usage.pace import EARLY, RECENT

if TYPE_CHECKING:
    from athena.settings import Settings

Value = float | bool | str
PREFIX = "usage."


@dataclass(frozen=True)
class Param:
    key: str
    label: str
    kind: UsageSettingKind
    default: Value | None = None  # None: nothing is set until the person sets it (a budget)
    low: float | None = None
    high: float | None = None
    unit: str | None = None
    choices: tuple[str, ...] = ()


_WATCH = ("auto", "on", "off")
CATALOGUE: tuple[Param, ...] = (
    Param(
        "hold_at_pct",
        "Hold routines that can wait once this much of a plan is used",
        "number",
        95.0,
        50,
        100,
        "percent",
    ),
    Param(
        "auto_switch", "Move to another Claude account by herself when one is nearly used up", "flag", False
    ),
    Param(
        "switch_at_pct",
        "Move to another Claude account once this much is used",
        "number",
        95.0,
        50,
        100,
        "percent",
    ),
    Param(
        "switch_every_min",
        "Leave at least this long between two moves to another Claude account",
        "number",
        5.0,
        5,
        1440,
        "minutes",
    ),
    Param(
        "projects_max",
        "Projects open at once, at most; closed ones do not count",
        "number",
        500.0,
        10,
        2000,
        "projects",
    ),
    Param("need_keep_days", "Keep a need you left this many days", "number", 7.0, 1, 90, "days"),
    Param(
        "adopt_read_kb", "Read at most this much of a folder you point her at", "number", 96.0, 8, 512, "KB"
    ),
    Param("adopt_file_kb", "Read at most this much of one file in that folder", "number", 24.0, 4, 128, "KB"),
    Param("adopt_commits", "Read this many of that folder's last commits", "number", 30.0, 5, 200, "commits"),
    Param(
        "roadmap_draft_priorities",
        "Priorities she drafts for a need kept as open-ended, at most",
        "number",
        4.0,
        1,
        8,
        "priorities",
    ),
    Param(
        "roadmap_draft_goals", "Goals under each priority she drafts, at most", "number", 3.0, 1, 6, "goals"
    ),
    Param(
        "roadmap_draft_kb",
        "Read at most this much of a kept need's conversation to draft its roadmap",
        "number",
        24.0,
        4,
        96,
        "KB",
    ),
    Param("night_from_hour", "Night work starts at this hour", "number", 22.0, 0, 23, "hour"),
    Param("night_until_hour", "Night work ends at this hour", "number", 7.0, 0, 23, "hour"),
    Param("night_max_runs", "Agent runs in one night, at most", "number", 3.0, 1, 300, "runs"),
    # Several projects at once (ADR NEXT-fa), and how hard this computer may work (ADR NEXT-fc).
    Param(
        "runs_at_once", "Projects Athena works on at the same time, at most", "number", 1.0, 1, 8, "projects"
    ),
    Param("runs_by_day", "Start goals by day too, and not only at night", "flag", False),
    Param("agents_even", "Use the agent whose plan has more left first", "flag", False),
    Param("room_ram_pct", "Begin nothing new while memory is this full", "number", 92.0, 40, 97, "%"),
    Param(
        "room_cpu_pct", "Begin nothing new while the processors are this busy", "number", 90.0, 20, 99, "%"
    ),
    Param(
        "work_cpu_pct",
        "Give agents and their tests at most this much of the processors, all together",
        "number",
        100.0,
        10,
        100,
        "%",
    ),
    # Goals she writes herself (ADR NEXT-fb)
    Param("refill_below", "Write further goals when fewer than this are left", "number", 3.0, 1, 20, "goals"),
    Param(
        "refill_day_max",
        "Goals she writes herself in one project in a day, at most",
        "number",
        12.0,
        1,
        100,
        "goals",
    ),
    # The computer kept awake for them (ADR 0103): nothing is held while the person has not said.
    Param(
        "keep_awake",
        "Keep the computer awake while she works on a project, only while it is plugged in",
        "choice",
        "ask",
        choices=("ask", "yes", "no"),
    ),
    Param(
        "awake_before_h",
        "Keep it awake from this long before the night's work starts",
        "number",
        4.0,
        0,
        12,
        "hours",
    ),
    Param("run_max_minutes", "One agent run lasts at most", "number", 30.0, 5, 180, "minutes"),
    # 1: one agent does a goal. More stand in one copy at once, contained ones only (ADR 0198).
    Param(
        "run_hands",
        "Agents that work at once on one goal, at most",
        "number",
        1.0,
        1,
        6,
        "agents",
    ),
    # 0: nobody reads it. Measured on 29 December 2026 (docs/concepts/swarms/EXERCISES.md).
    Param("run_sent_back", "Another reader sends an agent's work back at most", "number", 1.0, 0, 3, "times"),
    # Swarms (docs/concepts/swarms). The defaults are guesses until a real swarm was measured.
    Param("swarm_workers", "Agents of a swarm at once on this computer", "number", 3.0, 1, 8, "agents"),
    Param("swarm_tests_apart", "Another agent writes a swarm's tests before the work", "flag", False),
    Param("swarm_tidy", "One agent tidies up after a swarm's parts are in", "flag", True),
    Param("swarm_tries", "Try one piece of a swarm this often, at most", "number", 3.0, 1, 8, "tries"),
    Param("swarm_attempts_max", "Agents that may try one piece at once", "number", 3.0, 1, 4, "agents"),
    Param("swarm_tokens_max", "One swarm may use at most", "number", 20.0, 1, 500, "million tokens"),
    Param(
        "swarm_try_tokens",
        "Set aside for one agent of a swarm before any of them has ended",
        "number",
        2.0,
        0.1,
        50,
        "million tokens",
    ),
    Param("swarm_minutes_max", "One swarm works at most", "number", 480.0, 15, 2880, "minutes"),
    Param(
        "swarm_lost_minutes",
        "Give a piece to someone else when its computer is silent for",
        "number",
        10.0,
        2,
        120,
        "minutes",
    ),
    Param(
        "swarm_bundle_mb",
        "Take at most this much code from a paired computer",
        "number",
        512.0,
        8,
        4096,
        "MB",
    ),
    Param(
        "run_tail_lines",
        "Keep this many of the last lines a failed check or setup command printed",
        "number",
        40.0,
        5,
        200,
        "lines",
    ),
    Param(
        "limit_stop_pct", "Start no agent run past this share of a plan", "number", 80.0, 50, 97, "percent"
    ),
    Param(
        "limit_near",
        "When a plan is nearly used up, agent work",
        "choice",
        "pause",
        choices=("pause", "switch", "essential"),
    ),
    Param("schedules_max", "Schedules one project may hold, at most", "number", 10.0, 1, 40, "schedules"),
    Param(
        "fetch_max_items", "Keep at most this many new finds from one fetch", "number", 30.0, 1, 200, "finds"
    ),
    # What a schedule tells of itself (standing.md): declared here, read by the fetch and its host.
    Param("notify_finds", "Tell you when a schedule finds something new", "flag", True),
    Param(
        "blind_after_runs",
        "Say a schedule may have stopped working after this many runs in a row that saw nothing",
        "number",
        3.0,
        2,
        30,
        "runs",
    ),
    Param(
        "fetch_retry_minutes",
        "Try a page that could not be read once more after",
        "number",
        30.0,
        5,
        360,
        "minutes",
    ),
    Param("since_lines", "Changes shown above a project before the rest fold", "number", 3.0, 1, 12, "lines"),
    Param(
        "page_read_chars",
        "Characters of one page a routine reads, its links apart",
        "number",
        20_000.0,
        5_000,
        60_000,
        "characters",
    ),
    Param(
        "memory_frame_chars",
        "Characters of memory one turn is given beside what always holds, at most",
        "number",
        6_000.0,
        2_000,
        24_000,
        "characters",
    ),
    # Her memory gone over by herself (ADR 0180, memory.md): read by athena/tidy/.
    Param("memory_tidy", "Go over what was said once a day, and tidy what she remembers", "flag", True),
    # One model call from its first byte to its last (ADR NEXT-p, settings.md): read by the turn.
    Param("answer_max_s", "End an answer that takes longer than this", "number", 600.0, 60, 3600, "seconds"),
    # A reply in three threads (ADR NEXT-e, needs.md): declared here, read by the threads.
    Param("reply_threads", "Answer in three threads: words, the page's outline, its parts", "flag", True),
    Param("reply_talk_waits", "Start her words after the outline, so they can name its parts", "flag", False),
    Param("reply_parts_at_once", "Parts built at the same time, at most", "number", 3.0, 1, 3, "parts"),
    Param("reply_outline_model", "Model that plans the page", "choice", "same", choices=("same", "small")),
    Param("reply_build_model", "Model that builds the parts", "choice", "same", choices=("same", "small")),
    Param(
        "reply_repeat_share",
        "Her words after setting the asks are not shown when this share of them repeats her answer",
        "number",
        0.6,
        0.3,
        1,
        "of words",
    ),
    # How a page comes together (COMPOSITION.md): declared here, read by the panel, detail and overview.
    Param("questions_first", "Start a project-like need with the questions that set its scope", "flag", True),
    Param(
        "asks_max",
        "Questions in the decision panel at once, at most",
        "number",
        5.0,
        1,
        ASKS_CEILING,
        "questions",
    ),
    Param(
        "options_max", "Options one question offers, at most", "number", 6.0, 2, OPTIONS_CEILING, "options"
    ),
    # A newer version of Athena herself (updates.py): one question, only from an installed copy.
    Param("update_check", "Look for a newer version of Athena", "flag", True),
    Param("update_check_hours", "Hours between looks for a newer version", "number", 24.0, 6, 720, "hours"),
    Param("read_sites", "Read public pages of real sites, never signed in", "flag", True),
    Param("pages_read_max", "Pages read for one turn, at most", "number", 6.0, 1, 20, "pages"),
    Param(
        "page_text_max",
        "Characters of one page's words read, at most",
        "number",
        16000.0,
        2000,
        50000,
        "characters",
    ),
    Param(
        "search_with",
        "Who searches the web (engine: the one the project runs on)",
        "choice",
        "engine",
        choices=("engine", "claude_code", "codex"),
    ),
    Param("pictures_site", "Show a supplier's own pictures from its website", "flag", True),
    Param("pictures_generate", "Show generated pictures for a general choice", "flag", True),
    Param(
        "pictures_generator", "Generate pictures with", "choice", "none", choices=("none", "codex", "openai")
    ),
    Param("pictures_generated_bytes_max", "Keep a generated picture of at most", "number", 6.0, 1, 20, "MB"),
    Param(
        "pictures_generated_max", "Generated pictures for one item, at most", "number", 4.0, 0, 8, "pictures"
    ),
    # Drawing for a person's own Athena, and on their own OpenAI key (ADR 0192): read by pictures/.
    Param("pictures_at_once", "Pictures drawn at the same time, at most", "number", 4.0, 1, 6, "pictures"),
    Param(
        "pictures_openai_month_max",
        "Spend on pictures on your OpenAI key in a month, at most; 0 for never",
        "number",
        5.0,
        0,
        100,
        "USD",
    ),
    Param(
        "pictures_openai_quality",
        "How finely a picture is drawn on your OpenAI key; finer costs more",
        "choice",
        "high",
        choices=("low", "medium", "high", "xhigh", "max"),
    ),
    Param("overview_thread", "Draw the page's overview beside its parts", "flag", True),
    Param("listings_max", "Similar listings an overview shows, at most", "number", 12.0, 1, 30, "listings"),
    # Think lab (ADR 0101, think-lab.md): read by lab/think.py, lab/lookup.py and lab/drawing.py.
    Param("lab_ahead", "Draft ahead in a design while you think", "flag", True),
    Param(
        "lab_drafts_max",
        "Draft nothing more while this many drafts wait for you; 0 for no limit",
        "number",
        0.0,
        0,
        200,
        "drafts",
    ),
    Param(
        "lab_drafts_step",
        "While she talks: drafts she adds after one step of yours, at most",
        "number",
        2.0,
        0,
        8,
        "drafts",
    ),
    Param(
        "lab_asks_ready",
        "Questions a design keeps ready behind the one you read; 0: she talks, and asks when it is ripe",
        "number",
        2.0,
        0,
        4,
        "questions",
    ),
    Param(
        "lab_lookups_max",
        "Things she looks up on the web each time she drafts in a design, at most; 0 for never",
        "number",
        2.0,
        0,
        6,
        "searches",
    ),
    Param("lab_pictures", "Draw a picture for each area of a design", "flag", True),
    Param("lab_pictures_max", "Pictures drawn for one design, at most", "number", 40.0, 0, 200, "pictures"),
    # A question put to other makers' models (ADR 0135, consult.md): read by consult/seats.py and run.py.
    Param("consult_seats", "Makers asked about one question, at most", "number", 3.0, 1, 5, "makers"),
    Param("consult_wait_s", "Wait for another maker's answer this long", "number", 90.0, 20, 600, "seconds"),
    # Setting up the person's devices (ADR 0017): read by peer/setup.py.
    Param(
        "setup_wait_min",
        "Say that installing or signing in to the private network failed when it is not done after",
        "number",
        10.0,
        2,
        60,
        "minutes",
    ),
    # How the projects stand in her reading (ADR 0197): read by athena/portfolio/.
    Param("portfolio_on", "Read your projects by herself, to say how each one stands", "flag", True),
    Param(
        "portfolio_quiet_min",
        "Read a project once it has been quiet for",
        "number",
        30.0,
        5,
        1440,
        "minutes",
    ),
    Param("portfolio_per_day", "Read this many projects a day, at most", "number", 40.0, 1, 500, "projects"),
    Param(
        "portfolio_categories_max",
        "Sort the projects into this many kinds, at most",
        "number",
        8.0,
        2,
        20,
        "kinds",
    ),
    Param("journal_on", "Write a page about each day, out of what was done and said on it", "flag", True),
    Param("journal_hour", "Write the day's page from this hour", "number", 21.0, 0, 23, "o'clock"),
    # An Athena of one's own (ADR 0192, athenas.md): read by makings/rounds.py.
    Param(
        "making_pictures_round",
        "Pictures drawn at a time for an Athena of your own",
        "number",
        4.0,
        1,
        6,
        "pictures",
    ),
    Param(
        "making_pictures_max",
        "Pictures drawn for one Athena of your own, at most",
        "number",
        24.0,
        4,
        100,
        "pictures",
    ),
    # The conversation outside any project (ADR 0119, partner.md): read by athena/partner/.
    Param(
        "partner_focus_minutes",
        "Take a talk to be about the same thing for this long after the last word",
        "number",
        240.0,
        15,
        1440,
        "minutes",
    ),
    Param(
        "partner_projects_shown",
        "Projects she keeps in mind while you talk, the last used first",
        "number",
        12.0,
        3,
        40,
        "projects",
    ),
    Param(
        "partner_look_chars",
        "Characters she reads each time she looks into a project, at most",
        "number",
        6000.0,
        1000,
        24000,
        "characters",
    ),
    Param(
        "partner_history_turns",
        "Messages of your talk she keeps in full, at most",
        "number",
        40.0,
        10,
        120,
        "messages",
    ),
    Param(
        "partner_history_chars",
        "Characters of your talk she keeps in full, at most",
        "number",
        16000.0,
        4000,
        60000,
        "characters",
    ),
    Param(
        "partner_silent_days",
        "Mention a project nobody touched for this long",
        "number",
        5.0,
        1,
        60,
        "days",
    ),
    Param(
        "partner_waiting_hours",
        "Mention a card that has waited for your signature this long",
        "number",
        4.0,
        1,
        72,
        "hours",
    ),
    Param(
        "partner_nudges_a_day",
        "Times a day she may speak first after the opening, with check-ins on often",
        "number",
        3.0,
        0,
        10,
        "times",
    ),
    Param(
        "partner_nudge_gap_minutes",
        "Leave at least this long between two times she speaks first",
        "number",
        120.0,
        30,
        720,
        "minutes",
    ),
    Param("partner_quiet_from", "Never speak first from this hour", "number", 21.0, 0, 23, "o'clock"),
    Param("partner_quiet_to", "Speak first again from this hour", "number", 8.0, 0, 23, "o'clock"),
    Param(
        "partner_balance_hours",
        "Say once how long the day has been after this many hours; 0 for never",
        "number",
        8.0,
        0,
        16,
        "hours",
    ),
    Param(
        "friends_ask_min",
        "While you look at Home, ask your friends' Athenas this often whether they are there",
        "number",
        1.0,
        1,
        30,
        "minutes",
    ),
    Param("devices_findable", "Let your own other computers find Athena on this one", "flag", True),
    Param(
        "puts_in_day_max",
        "Finished pieces Athena puts into a project herself in one day, at most",
        "number",
        12.0,
        1,
        100,
        "pieces",
    ),
    Param("update_look_min", "Look for a newer Athena every", "number", 30.0, 5, 1440, "minutes"),
    Param("update_every_h", "Renew herself at most once in", "number", 6.0, 0, 168, "hours"),
    Param(
        "update_wait_min",
        "Let work end before she starts again, for up to",
        "number",
        45.0,
        0,
        240,
        "minutes",
    ),
    Param(
        "both_look_s",
        "Look at your other computers for news of the projects you have on both",
        "number",
        30.0,
        5,
        600,
        "seconds",
    ),
    Param(
        "knock_wait_min",
        "Keep asking another computer of yours to connect for",
        "number",
        30.0,
        5,
        120,
        "minutes",
    ),
    Param(
        "knock_again_min",
        "After you decline a computer, do not show its request again for",
        "number",
        10.0,
        1,
        1440,
        "minutes",
    ),
    Param("notices", "Tell you about limits, budgets and computers that ask to connect", "flag", True),
    Param(
        "notify_budget_pct",
        "Tell you once this much of a budget is spent",
        "number",
        80.0,
        10,
        100,
        "percent",
    ),
    Param(
        "notify_early_h",
        "Tell you when a plan would run out this long before its reset",
        "number",
        12.0,
        1,
        168,
        "hours",
    ),
    Param(
        "notify_unused_pct",
        "Tell you when at least this much of a week would go unused",
        "number",
        30.0,
        5,
        100,
        "percent",
    ),
    Param(
        "notify_unused_within_h",
        "Tell you about unused plan only this close to the reset",
        "number",
        24.0,
        1,
        96,
        "hours",
    ),
    Param(
        "pace_band_pct", "How far from an even pace still counts as on pace", "number", 10.0, 1, 50, "percent"
    ),
    Param(
        "pace_after_pct",
        "Say a pace only once this much of a limit's time is gone",
        "number",
        EARLY * 100,
        1,
        50,
        "percent",
    ),
    Param(
        "pace_recent_h",
        "Forecast a plan from the use of the last hours, this many",
        "number",
        RECENT.total_seconds() / 3600,
        2,
        168,
        "hours",
    ),
    Param("poll_min", "Look at the plans this often", "number", 15.0, 5, 240, "minutes"),
    Param(
        "stale_rounds",
        "Call a plan's figures out of date after this many missed looks",
        "number",
        3.0,
        1,
        24,
        "looks",
    ),
    Param("cost_min", "Ask a provider what was spent this often", "number", 60.0, 15, 1440, "minutes"),
    Param(
        "forecast_after_days",
        "Forecast a month's spend only after this many days of it",
        "number",
        3.0,
        1,
        14,
        "days",
    ),
    Param("history_days", "Keep the readings this long", "number", 90.0, 7, 730, "days"),
    Param(
        "watch.claude_code",
        "Watch the Claude plan (auto: while an engine in use runs on it)",
        "choice",
        "auto",
        choices=_WATCH,
    ),
    Param(
        "watch.codex",
        "Watch the ChatGPT plan (auto: while an engine in use runs on it)",
        "choice",
        "auto",
        choices=_WATCH,
    ),
    Param(
        "budget_usd.meta", "Monthly budget for the Meta key", "number", None, 0.01, USAGE_BUDGET_MAX, "USD"
    ),
    Param(
        "budget_usd.anthropic",
        "Monthly budget for the Anthropic key",
        "number",
        None,
        0.01,
        USAGE_BUDGET_MAX,
        "USD",
    ),
    Param(
        "budget_usd.openai",
        "Monthly budget for the OpenAI key",
        "number",
        None,
        0.01,
        USAGE_BUDGET_MAX,
        "USD",
    ),
    Param(
        "trial_low_pct",
        "Tell you once this much or less of your free trial is left",
        "number",
        20.0,
        5,
        90,
        "percent",
    ),
    # A page of her own (wave 1). The parts that read these come with the packages after this one.
    Param(
        "page_call_s",
        "Wait at most this long for one call that writes a page",
        "number",
        900.0,
        60,
        1800,
        "seconds",
    ),
    Param("page_mends", "Mend a new page at most this many times", "number", 2.0, 0, 4, "times"),
    Param(
        "page_letters_goal",
        "Aim for a page of about this many letters",
        "number",
        32000.0,
        8000,
        60000,
        "letters",
    ),
    Param(
        "page_model",
        "Who writes a page (same: the project's own model)",
        "choice",
        "reader",
        choices=("writer", "reader", "same"),
    ),
    Param(
        "page_mender",
        "Who mends a page (same: the project's own model)",
        "choice",
        "reader",
        choices=("reader", "writer", "same"),
    ),
    Param("page_read", "Live two weeks with a new page and read it before you get it", "flag", True),
    Param("page_says", "Say on a page what matters today", "flag", True),
    Param("page_own_look", "Give a project's page a look of its own", "flag", True),
    Param(
        "page_reread",
        "Read a page once more before you come, on a day after you entered something",
        "flag",
        True,
    ),
    Param("page_carry", "Carry an entry on to what else it changes", "flag", True),
    Param(
        "page_carry_quiet_ms",
        "Carry it on once you have entered nothing for this long",
        "number",
        2500.0,
        1000,
        10000,
        "milliseconds",
    ),
    Param("fill_read", "Read a second time what she put into a page", "flag", True),
    Param(
        "trade_asks",
        "Questions she adds that people of the trade would ask, at most",
        "number",
        2.0,
        0,
        4,
        "questions",
    ),
    Param(
        "fill_asks_at_once", "Missing values a page asks for at once, at most", "number", 2.0, 0, 5, "values"
    ),
)
BY_KEY = {p.key: p for p in CATALOGUE}


def fault(param: Param, value: object) -> str | None:
    """Why `value` does not fit, in plain words, or None when it does. Pure."""
    if param.kind == "flag":
        return None if isinstance(value, bool) else "send true or false"
    if param.kind == "choice":
        return None if value in param.choices else f"choose one of {', '.join(param.choices)}"
    if isinstance(value, bool) or not isinstance(value, int | float) or not math.isfinite(value):
        return "send a number"
    assert param.low is not None and param.high is not None
    if not param.low <= value <= param.high:
        return f"{param.low:g} to {param.high:g} {param.unit}"
    return None


class Params:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    def get(self, key: str) -> Value | None:
        param = BY_KEY[key]
        raw = self._settings.get(PREFIX + key)
        if not raw:
            return param.default
        try:
            value = json.loads(raw)
        except ValueError:
            return param.default
        if fault(param, value) is not None:
            return param.default
        return float(value) if param.kind == "number" else value

    def number(self, key: str) -> float:
        """A number that always has a value (not a budget)."""
        value = self.get(key)
        assert isinstance(value, float)
        return value

    def on(self, key: str) -> bool:
        return self.get(key) is True

    def budget(self, provider: UsageProvider) -> float | None:
        value = self.get(f"budget_usd.{provider}")
        return value if isinstance(value, float) else None

    def list(self) -> list[UsageSetting]:
        out: list[UsageSetting] = []
        for p in CATALOGUE:
            if p.key.startswith("making_") and not contracts.MAKING_OPEN:
                continue
            if p.key.startswith("trial_") and not address.offered():
                continue
            row: UsageSetting = {"key": p.key, "label": p.label, "kind": p.kind}
            value = self.get(p.key)
            if value is not None:
                row["value"] = value
            if p.default is not None:
                row["default"] = p.default
            if p.low is not None:
                row["min"] = p.low
            if p.high is not None:
                row["max"] = p.high
            if p.unit is not None:
                row["unit"] = p.unit
            if p.choices:
                row["choices"] = list(p.choices)
            out.append(row)
        return out

    def check(self, key: object, value: object) -> Param:
        """The setting `key` names, once `value` fits it (None always does: back to the default)."""
        param = BY_KEY.get(key) if isinstance(key, str) else None
        if param is None:
            raise ApiError("bad_request", f"there is no usage setting {str(key)[:60]!r}")
        why = fault(param, value) if value is not None else None
        if why is not None:
            raise ApiError("bad_request", f"{param.label}: {why}")
        return param

    def set(self, key: object, value: object) -> None:
        param = self.check(key, value)
        self._settings.set(PREFIX + param.key, "" if value is None else json.dumps(value))
