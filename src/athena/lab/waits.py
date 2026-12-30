"""What waits for the person: the open points of a design and how much hangs on each. Pure, and counted anew
at every read, so it is never older than the design."""

from __future__ import annotations

from athena.contracts import LAB_NEXT_MAX, LabWait
from athena.lab.changes import Design, alive, under


def waiting(design: Design, most: int = LAB_NEXT_MAX) -> list[LabWait]:
    """The one most waits for first; of two alike the older one."""
    points = design["points"]
    open_ = [k for k, p in points.items() if alive(p) and p.get("open")]
    if not open_:
        return []
    kids, rests = under(points), dict[str, list[str]]()
    for x in design["links"].values():
        if alive(x) and alive(points.get(x["point"])) and alive(points.get(x["on"])):
            rests.setdefault(x["on"], []).append(x["point"])

    def after(key: str) -> list[str]:
        met = {key: None}
        row = [key]
        for at in row:  # grows while it is read
            for k in (*kids.get(at, ()), *rests.get(at, ())):
                if k not in met:
                    met[k] = None
                    row.append(k)
        return row[1:]

    rows: list[LabWait] = [{"id": k, "waits": after(k)} for k in open_]
    return sorted(rows, key=lambda r: -len(r["waits"]))[:most]
