"""The plain view: the page before she has written one, and when hers cannot be shown."""

from __future__ import annotations

from athena.contracts import OwnSet, PagePromise


def promise(own: OwnSet) -> PagePromise:
    """What the plain view promises, made of the set alone: every kind with all its fields, every figure and
    list, and every change by hand, so that a press on it goes the same way as on a page of hers."""
    return {
        "bridge": 1,
        "question": "",
        "answer": "",
        "reads": {k["key"]: [f["key"] for f in k["fields"]] for k in own["kinds"]},
        "figures": [f["key"] for f in own["figures"]],
        "lists": [x["key"] for x in own["lists"]],
        "changes": {
            **{
                k["key"]: ["+", "-", *(f["key"] for f in k["fields"])]
                for k in own["kinds"]
                if "retired" not in k
            },
            "value": [v["key"] for v in own["values"]],
        },
        "leaves": [],
        "open": [],
    }
