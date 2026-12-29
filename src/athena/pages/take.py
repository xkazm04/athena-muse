"""What a page gives to take away: a text, a table, a calendar or a paper, as a file in the project's `taken`
folder under its own name. Whatever is still a draft of hers says so in the file too. A paper is a sheet that
opens and prints by itself: it holds no code and calls for nothing."""

from __future__ import annotations

import csv
import html
import io
import re
from collections.abc import Iterable
from datetime import UTC, datetime
from hashlib import sha256
from html.parser import HTMLParser
from pathlib import Path
from typing import TYPE_CHECKING

from athena import clock
from athena.browser.files import _clean_name
from athena.codes import said
from athena.contracts import FileItem, PageTakeBody
from athena.errors import ApiError
from athena.fill import shape
from athena.own import kinds
from athena.pages import compose, store

if TYPE_CHECKING:
    from athena.app import Daemon

ENDS = {
    "text": (".txt", "text/plain"),
    "table": (".csv", "text/csv"),
    "calendar": (".ics", "text/calendar"),
    "print": (".html", "text/html"),
}
#: The names Windows keeps for itself, whatever stands after the dot.
_KEPT = re.compile(r"(?i)(con|prn|aux|nul|com\d|lpt\d)(\.|$)")
#: How long a name of a draft is at least, to be looked for in what leaves.
NAME_MIN = 3
#: What stands on a draft, in the languages the window speaks; a page in another one has it in English.
_MARK = {
    "en": ("Draft", "Drafted by Athena, not confirmed yet"),
    "ar": ("مسودة", "مسودة من Athena، لم تُؤكَّد بعد"),
}


def take(daemon: Daemon, space_id: str, body: PageTakeBody) -> FileItem:
    """Writes the file into the project's `taken` folder, with the marks the page shows, and answers it. The
    same words under the same name are one file; other words under that name get a number."""
    folder = _folder(daemon, space_id)
    if folder is None:
        raise ApiError("bad_request", "files need a data folder")
    own, end = kinds.of(daemon, space_id), ENDS[body["kind"]][0]
    drafts = _drafts(daemon, space_id, body)
    words = _MARK.get(own["language"], _MARK["en"])
    data = _WRITES[body["kind"]](body["body"], drafts, words).encode()
    name = _clean_name(body["name"]).rstrip(". ") or "file"
    name = f"_{name}" if _KEPT.match(name) else name
    name = name[: -len(end)] if name.lower().endswith(end) else name
    folder.mkdir(parents=True, exist_ok=True)
    n = 1
    while True:
        path = folder / f"{name}{f' ({n})' if n > 1 else ''}{end}"
        try:
            with path.open("xb") as f:
                f.write(data)
        except FileExistsError:
            if path.read_bytes() != data:
                n += 1
                continue
        return _item(space_id, path)


def every(daemon: Daemon, space_id: str) -> list[FileItem]:
    """What was taken away so far, the newest first."""
    return [_item(space_id, p) for p in _paths(daemon, space_id)]


def bytes_of(daemon: Daemon, space_id: str, file_id: str) -> tuple[FileItem, bytes]:
    path = _path(daemon, space_id, file_id)
    return _item(space_id, path), path.read_bytes()


def leave(daemon: Daemon, space_id: str, file_id: str) -> list[FileItem]:
    """The person wants this file no more. Answers the others."""
    _path(daemon, space_id, file_id).unlink()
    return every(daemon, space_id)


# --- where they lie --------------------------------------------------------------------------------------


def _folder(daemon: Daemon, space_id: str) -> Path | None:
    return daemon.data_dir / "spaces" / space_id / "taken" if daemon.data_dir else None


def _paths(daemon: Daemon, space_id: str) -> list[Path]:
    folder = _folder(daemon, space_id)
    if folder is None or not folder.is_dir():
        return []
    files = [p for p in folder.iterdir() if p.is_file() and not p.is_symlink()]
    return sorted(files, key=lambda p: (-p.stat().st_mtime_ns, p.name))


def _path(daemon: Daemon, space_id: str, file_id: str) -> Path:
    for path in _paths(daemon, space_id):
        if _id(path) == file_id:
            return path
    raise ApiError("unknown_ref", said("own.take.gone"))


def _id(path: Path) -> str:
    return f"tak_{sha256(path.name.encode()).hexdigest()[:16]}"


def _item(space_id: str, path: Path) -> FileItem:
    data, end = path.read_bytes(), path.suffix.lower()
    return {
        "id": _id(path),
        "space_id": space_id,
        "name": path.name,
        "mime": next((mime for e, mime in ENDS.values() if e == end), "application/octet-stream"),
        "size": len(data),
        "sha256": sha256(data).hexdigest(),
        "origin": "page",
        "created": clock.iso(datetime.fromtimestamp(path.stat().st_mtime, UTC)),
    }


# --- the marks -------------------------------------------------------------------------------------------


def _drafts(daemon: Daemon, space_id: str, body: PageTakeBody) -> list[str]:
    """What the records are called that stand in it and hold something she drafted: those of the signed
    list it carries, and any whose name is in the words."""
    own, records = kinds.of(daemon, space_id), kinds.records(daemon, space_id)
    there = {f"{r['kind']}:{r['key']}": r for r in records if r.get("guessed") and r["kind"] != "value"}
    now = store.counted(own, records)
    listed = {
        ref for x in now.lists if x["key"] == body.get("list", "").partition(":")[0] for ref in x["records"]
    }
    plain = _plain(body["body"]) if body["kind"] == "print" else body["body"]
    out = []
    for ref, r in there.items():
        name = shape.named(own, r["kind"], r["key"], r["fields"])
        if ref in listed or (len(name) >= NAME_MIN and _in(name, plain)):
            out.append(name)
    return list(dict.fromkeys(out))


def _in(name: str, text: str) -> bool:
    return re.search(rf"(?<!\w){re.escape(name)}(?!\w)", text, re.IGNORECASE) is not None


def _note(drafts: Iterable[str], words: tuple[str, str]) -> str:
    return f"{words[1]}: {', '.join(drafts)}"


def _text(body: str, drafts: list[str], words: tuple[str, str]) -> str:
    return f"{body.rstrip()}\n\n{_note(drafts, words)}\n" if drafts else body


def _table(body: str, drafts: list[str], words: tuple[str, str]) -> str:
    """One more column says which rows are drafts; the rest is as the window wrote it."""
    lead, text = ("\ufeff", body[1:]) if body.startswith("\ufeff") else ("", body)
    first = text.partition("\n")[0]
    between = ";" if first.count(";") > first.count(",") else ","
    rows = list(csv.reader(io.StringIO(text, newline=""), delimiter=between))
    marked = [any(_in(d, cell) for cell in row for d in drafts) for row in rows]
    if len(rows) < 2 or not any(marked[1:]):
        return body
    out = io.StringIO(newline="")
    to = csv.writer(out, delimiter=between, lineterminator="\r\n")
    width = max(len(r) for r in rows)
    for i, row in enumerate(rows):
        last = words[0] if not i else words[1] if marked[i] else ""
        to.writerow([*row, *[""] * (width - len(row)), last])
    return lead + out.getvalue()


def _calendar(body: str, drafts: list[str], words: tuple[str, str]) -> str:
    """A day that is a draft says so under its name."""
    if not drafts:
        return body
    out: list[str] = []
    for line in re.sub(r"\r\n[ \t]", "", body).split("\r\n"):
        out.append(line)
        if line.startswith("SUMMARY:"):
            name = re.sub(r"\\([\\;,])", r"\1", line[8:]).replace("\\n", " ")
            if any(_in(d, name) for d in drafts):
                note = words[1].replace("\\", "\\\\").replace(",", "\\,").replace(";", "\\;")
                out.append(f"DESCRIPTION:{note}")
    return "\r\n".join(_folded(line) for line in out)


def _folded(line: str) -> str:
    """No line longer than 75 bytes, and no letter cut in two (RFC 5545, 3.1)."""
    parts, now = list[bytes](), b""
    for ch in line:
        raw = ch.encode()
        if len(now) + len(raw) > (74 if parts else 75):
            parts.append(now)
            now = b""
        now += raw
    return b"\r\n ".join([*parts, now]).decode()


# --- a paper ---------------------------------------------------------------------------------------------

#: What draws, as the window lays it on the paper (`lumen/pages/frame/paper.ts`): nothing else is kept.
_DRAWN = (
    "div p span h1 h2 h3 h4 h5 h6 ul ol li dl dt dd table caption colgroup col thead tbody tfoot tr th td b i"
    " em strong small s u sup sub mark br hr wbr time bdi bdo q section article header footer main aside nav"
    " figure figcaption blockquote pre code svg g path line rect circle ellipse polyline polygon text tspan"
)
_SAID = (
    "class lang dir colspan rowspan scope start value datetime viewbox d x y x1 y1 x2 y2 cx cy r rx ry dx dy"
    " width height points transform fill stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray"
    " fill-rule clip-rule opacity text-anchor preserveaspectratio style"
)
_DRAWS, _SAYS = frozenset(_DRAWN.split()), frozenset(_SAID.split())
_EMPTY = frozenset(("br", "hr", "wbr", "col"))
_FETCHES = re.compile(r"url\s*\(|image\s*\(|image-set|src\s*\(|@import|\\|</", re.IGNORECASE)
_SILENT = frozenset(("script", "style", "template", "title", "noscript", "iframe", "textarea"))


class _Sheet(HTMLParser):
    """Builds the sheet anew from what draws. `plain`: its words alone."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.out: list[str] = []
        self.styles: list[str] = []
        self.plain: list[str] = []
        self.open: list[str] = []
        self.silent: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in _SILENT:
            self.silent.append(tag)
        if self.silent or tag not in _DRAWS:
            return
        kept = "".join(
            f' {"viewBox" if a == "viewbox" else a}="{html.escape(v or "")}"'
            for a, v in attrs
            if a in _SAYS and not _FETCHES.search(v or "")
        )
        self.out.append(f"<{tag}{kept}>")
        self.plain.append(" ")
        if tag not in _EMPTY:
            self.open.append(tag)

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.handle_starttag(tag, attrs)
        self.handle_endtag(tag)

    def handle_endtag(self, tag: str) -> None:
        if self.silent:
            if tag == self.silent[-1]:
                self.silent.pop()
            return
        if tag not in self.open:
            return
        while self.open:
            last = self.open.pop()
            self.out.append(f"</{last}>")
            if last == tag:
                return

    def handle_data(self, data: str) -> None:
        if self.silent:
            if self.silent == ["style"] and not _FETCHES.search(data):
                self.styles.append(data)
            return
        self.out.append(html.escape(data, quote=False))
        self.plain.append(data)

    def close(self) -> None:
        super().close()
        self.out += [f"</{t}>" for t in reversed(self.open)]
        self.open = []


def _read(sheet: str) -> _Sheet:
    out = _Sheet()
    out.feed(sheet)
    out.close()
    return out


def _plain(sheet: str) -> str:
    return " ".join("".join(_read(sheet).plain).split())


def _paper(body: str, drafts: list[str], words: tuple[str, str]) -> str:
    sheet = _read(body)
    drawn = "".join(sheet.out)
    if "<" not in body:  # words alone
        drawn = f'<div class="sheet"><div style="white-space:pre-wrap">{drawn}</div></div>'
    note = f'<p class="taken-note" dir="auto">{html.escape(_note(drafts, words))}</p>' if drafts else ""
    dress = compose._part("paper.css").replace(":host { all: initial; display: block; }", "")
    return (
        '<!doctype html><html><head><meta charset="utf-8">'
        '<meta http-equiv="Content-Security-Policy" '
        "content=\"default-src 'none'; style-src 'unsafe-inline'\">"
        f"<style>{dress}\nbody {{ margin: 0; }}\n.sheet {{ margin: 0 auto; }}\n.taken-note {{ font: 14px "
        f"system-ui, sans-serif; max-width: 670px; margin: 12px auto; }}\n{''.join(sheet.styles)}</style>"
        f"</head><body>{drawn}{note}</body></html>\n"
    )


_WRITES = {"text": _text, "table": _table, "calendar": _calendar, "print": _paper}
