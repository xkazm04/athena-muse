"""Twelve invented folders made by hand to fool the reading of names (ADR 0191), and what a person who looks
at each would say. `now` is fixed, so that a month that is over stays over."""

from __future__ import annotations

import os
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

NOW = datetime(2026, 12, 29, 12, tzinfo=UTC).timestamp()


def on(day: str) -> float:
    return datetime.fromisoformat(f"{day}T12:00:00+00:00").timestamp()


def monthly(name: str, year: int, months: Any, day: int = 4) -> dict[str, str]:
    """`name` with {y} and {m}, each put there on a day of the month after its own."""
    return {name.format(y=year, m=f"{m:02}"): f"{year + m // 12}-{m % 12 + 1:02}-{day:02}" for m in months}


CZECH = [
    "Leden",
    "únor",
    "Březen",
    "duben",
    "Květen",
    "červen",
    "Červenec",
    "srpen",
    "zari",
    "Říjen",
    "listopad",
    "Prosinec",
]
ARABIC = [
    "يناير",
    "فبراير",
    "مارس",
    "أبريل",
    "مايو",
    "يونيو",
    "يوليو",
    "أغسطس",
    "سبتمبر",
    "أكتوبر",
    "نوفمبر",
    "ديسمبر",
]

FOLDERS: dict[str, dict[str, str]] = {
    "Report versions": {f"Annual report v{n}.docx": f"2026-0{n}-10" for n in range(1, 10)}
    | {"Annual report final.docx": "2026-10-01", "Annual report final (2).docx": "2026-10-02"},
    "Holiday": {f"IMG_{n:04}.jpg": "2026-08-10" for n in range(1, 40) if n % 7}
    | {f"DSC_{n:04}.jpg": "2026-08-12" for n in range(101, 120) if n != 108}
    | {f"Screenshot 2026-08-{n:02}.png": f"2026-08-{n:02}" for n in (3, 4, 9)},
    "Diary": {f"2026-{m:02}-{d:02}.md": f"2026-{m:02}-{d:02}" for m in (9, 10, 11) for d in (1, 8, 15, 22)},
    "Statistics course": {
        f"Week {n} {w}.pptx": f"2026-10-{n + 4:02}"
        for n, w in enumerate(["Averages", "Spread", "Chance", "Samples", "Tests", "Errors", "x", "Lines"], 1)
        if n != 7
    }
    | {f"Homework {n}.pdf": f"2026-10-{n * 6:02}" for n in (1, 2, 3)},
    "House bills": monthly("{y}-{m} electricity.pdf", 2026, range(1, 12))
    | monthly("{y}-{m} gas.pdf", 2026, [1, 2, 3, 4, 6, 7, 8, 9, 10, 11]),
    "Taxes": {f"Tax return {y}.pdf": f"{y + 1}-03-20" for y in (2019, 2020, 2022, 2023, 2024, 2025)},
    "Účetnictví": {f"2025/{w}.xlsx": f"2026-01-{n:02}" for n, w in enumerate(CZECH, 1)}
    | {f"2026/{w}.xlsx": f"2026-{n + 1:02}-06" for n, w in enumerate(CZECH, 1) if n <= 10 and n != 8},
    "Ski school": monthly("Lessons {y}-{m}.xlsx", 2024, [12])
    | monthly("Lessons {y}-{m}.xlsx", 2025, [1, 2, 3, 12])
    | monthly("Lessons {y}-{m}.xlsx", 2026, [1, 2, 3]),
    "Novel": {
        f"{n:02} {w}.docx": "2026-02-10" if n == 3 else f"2026-{9 + n // 5:02}-{n + 10:02}"
        for n, w in enumerate(
            ["Door", "River", "Mill", "Salt", "x", "Snow", "Letter", "x", "x", "Bridge", "Fire", "Home"], 1
        )
        if w != "x"
    }
    | {"08-09 Rain.docx": "2026-11-20", "Old/05 Night.docx": "2026-01-10"},
    "Print shop papers": {
        f"Faktura {n}.pdf": f"2026-{(n - 2026000) // 2 + 1:02}-15"
        for n in range(2026001, 2026015)
        if n != 2026009
    }
    | {f"Room {n}.pdf": "2026-05-01" for n in (101, 204, 305)}
    | {f"Flyer A{n}.pdf": "2026-05-02" for n in (3, 4, 5)},
    "محاضر الجمعية": {
        f"محضر {w} 2026.docx": f"2026-{n + 1:02}-05" for n, w in enumerate(ARABIC, 1) if n <= 11 and n != 6
    },
    "Cookbook": {
        f"Recipes/Part {r}.docx": f"2026-0{n}-02" for n, r in enumerate(["I", "II", "III", "IV", "VI"], 1)
    }
    | {
        "Recipes/Soups 10.docx": "2026-03-01",
        "Recipes/Soups 20.docx": "2026-03-01",
        "Recipes/Soups 30.docx": "2026-03-02",
    },
}

#: What is so in each: (name, unit, first, last), then what is not there, what was due and what lies still.
TRUE: dict[str, set[tuple[str, ...]]] = {
    "Report versions": set(),
    "Holiday": set(),
    "Diary": {("series", "Diary", "day", "2026-09-01", "2026-11-22")},
    "Statistics course": {
        ("series", "Week", "number", "1", "8"),
        ("gaps", "Week", "7"),
        ("series", "Homework", "number", "1", "3"),
    },
    "House bills": {
        ("series", "Electricity", "month", "2026-01", "2026-11"),
        ("series", "Gas", "month", "2026-01", "2026-11"),
        ("gaps", "Gas", "2026-05"),
    },
    "Taxes": {("series", "Tax return", "year", "2019", "2025"), ("gaps", "Tax return", "2021")},
    "Účetnictví": {
        ("series", "Účetnictví", "month", "2025-01", "2026-10"),
        ("gaps", "Účetnictví", "2026-08"),
        ("due", "Účetnictví", "2026-11"),
    },
    "Ski school": {("series", "Lessons", "month", "2024-12", "2026-03")},
    "Novel": {("series", "Novel", "number", "1", "12"), ("still", "Novel", "3")},
    "Print shop papers": {
        ("series", "Faktura", "number", "2026001", "2026014"),
        ("gaps", "Faktura", "2026009"),
    },
    "محاضر الجمعية": {
        ("series", "محضر", "month", "2026-01", "2026-11"),
        ("gaps", "محضر", "2026-06"),
    },
    "Cookbook": {
        ("series", "Part", "number", "1", "6"),
        ("gaps", "Part", "5"),
        ("series", "Soups", "number", "10", "30"),
    },
}


def build(root: Path, folders: dict[str, dict[str, str]] = FOLDERS) -> Path:
    top = root / "Fools"
    for name, files in folders.items():
        for file, day in files.items():
            at = top / name / file
            at.parent.mkdir(parents=True, exist_ok=True)
            at.write_text(f"{name}, invented\n", encoding="utf-8")
            os.utime(at, (on(day),) * 2)
    return top


def claims(name: str, series: list[dict[str, Any]]) -> set[tuple[str, ...]]:
    """What was said of a folder, one by one. A series without a name of its own goes by the folder's."""
    out: set[tuple[str, ...]] = set()
    for s in series:
        called = s["name"] or name
        out.add(("series", called, s["unit"], s["first"], s["last"]))
        out |= {(kind, called, v) for kind in ("gaps", "due", "still") for v in s.get(kind, ())}
    return out
