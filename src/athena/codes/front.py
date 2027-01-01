"""The page of a project added from a folder, in words: why one is not taken, and why a file is not in it."""

from __future__ import annotations

from collections.abc import Mapping

CODES: Mapping[str, str | tuple[str, str]] = {
    "front.no_folder": "Only a project added from a folder has a page of this kind.",
    "front.none": "This project has no page of its own.",
    "front.no_before": "There is no page before this one.",
    "front.gone": "That page is not kept any more.",
    "front.leads.none": "The page asked for something that is not part of this project, so nothing opened.",
    "front.page.empty": "The page is empty. Send a whole HTML document.",
    "front.page.large": "The page is larger than {n} KB.",
    "front.page.markup": "The page is no HTML document.",
    "front.page.scripts": "The page holds more than {n} scripts.",
    "front.files.shape": 'files.json holds one list named "files". Each entry has a "path" and at most '
    '"from": "folder" beside it.',
    "front.files.many": "files.json names more than {n} paths.",
    "front.files.path": "{path} is no path inside the project's folder. Write it from there, with forward "
    "slashes and without .. or a drive.",
    "front.files.star": "{path}: * stands for a part of one name, never for several folders.",
    "front.files.hidden": "{path} is hidden, and a page is given nothing hidden.",
    "front.files.secret": "{path} may hold secrets by its name, so no page is given it.",
    "front.files.kind": "{path} is no .json, .jsonl, .csv, .md or .txt file.",
    "front.left.missing": "It is not there.",
    "front.left.nothing": "No file fits it.",
    "front.left.link": "It is a link or a second name of another file.",
    "front.left.hidden": "It is hidden.",
    "front.left.secret": "It may hold secrets by its name.",
    "front.left.large": "It is too large: a page is given {n} MB at most.",
    "front.left.many": "A page is given {n} files at most.",
    "front.left.away": "It lies in a cloud folder and not on this computer.",
    "front.left.unreadable": "It could not be opened.",
    "front.left.text": "It is no plain text.",
    "front.left.json": "It is no valid JSON.",
    "front.left.jsonl": "Line {line} is no valid JSON.",
    "front.left.csv": "It is no valid CSV.",
    "front.left.slow": "It could not be looked through for keys and passwords in time.",
}
