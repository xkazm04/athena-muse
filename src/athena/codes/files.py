"""What of a file could not be read, and why (ADR NEXT-in)."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    "files.unread.within": "In {name}: {what}",
    "files.unread.password": "It is locked with a password. Save it without one and bring it again.",
    "files.unread.damaged": "The file is damaged, so the rest of it could not be read.",
    "files.unread.kind": "She cannot read this kind of file. Save it as a PDF and bring that.",
    "files.unread.save_as": (
        "This is an older kind of file. Save it as Word, Excel, PowerPoint or PDF of today and bring that."
    ),
    "files.unread.outlook": (
        "This is a mail in Outlook's own form. Save it as a .eml file or a PDF and bring that."
    ),
    "files.unread.archive": "This is a packed folder. Unpack it and bring the files in it.",
    "files.unread.empty": "There are no words in it.",
    "files.unread.gone": "The file is no longer on this computer.",
    "files.unread.picture": "It is a picture, and she has not looked at it.",
    "files.unread.picture_kind": (
        "She cannot look at this kind of picture. Save it as a JPEG or a PNG and bring that."
    ),
    "files.unread.picture_large": "This picture is too large to look at. Save it smaller and bring that.",
    "files.unread.asks": (
        "{n} picture in it waits for your yes before {engine} looks at it.",
        "{n} pictures in it wait for your yes before {engine} looks at them.",
    ),
    "files.unread.no_eyes": (
        "{engine} cannot look at pictures here. Claude can: choose it and read the file again."
    ),
    "files.unread.look_failed": "Its pictures were not looked at: {why}",
    "files.unread.smudged": (
        "{n} line on its pictures has a word that could not be read.",
        "{n} lines on its pictures have a word that could not be read.",
    ),
    "files.unread.differs": (
        "She read {n} line twice and it came out differently: look at the paper.",
        "She read {n} lines twice and they came out differently: look at the paper.",
    ),
    "files.unread.pictures": (
        "{n} picture in it was not looked at.",
        "{n} pictures in it were not looked at.",
    ),
    "files.unread.scans": (
        "{n} page is a picture of a page and was not looked at: {pages}.",
        "{n} pages are pictures of pages and were not looked at: {pages}.",
    ),
    "files.unread.pages": (
        "{n} page is damaged and could not be read: {pages}.",
        "{n} pages are damaged and could not be read: {pages}.",
    ),
    "files.unread.pages_after": (
        "She read the first {read} pages; {n} page after them was not read.",
        "She read the first {read} pages; {n} pages after them were not read.",
    ),
    "files.unread.held": (
        "{n} file inside this PDF was not opened.",
        "{n} files inside this PDF were not opened.",
    ),
    "files.unread.sheet": "The sheet {sheet} holds no cells she can read.",
    "files.unread.slide": "Slide {slide} could not be read.",
    "files.unread.formulas": (
        "{n} formula has no saved value: {cells}. Open and save the file once, then bring it again.",
        "{n} formulas have no saved value: {cells}. Open and save the file once, then bring it again.",
    ),
    "files.unread.letters": (
        "The file does not say which alphabet it was written in, so some letters may be wrong."
    ),
    "files.unread.head": "The line {head} of the mail could not be read.",
    "files.unread.deep": "{name} lies too deep inside other mails and was not opened.",
    "files.unread.attached_after": "Only the first {read} attached files were read.",
    "files.unread.rest": "What comes after line {line} could not be read as a table.",
    "files.unread.too_much": (
        "It holds more than {chars} letters or a million lines; what comes after was not read."
    ),
    "files.unread.unpacks": (
        "It unpacks to more than {mb} MB, so reading it was stopped. What came before that is here."
    ),
    "files.unread.memory": "It needs more memory than one file may have, so reading it was stopped.",
    "files.unread.time": (
        "Reading it took longer than {seconds} seconds, so it was stopped. What came before is here."
    ),
    "files.unread.ended": "Reading it broke off, so the rest of it was not read.",
}
