"""The words of the Athenas beside the fourteen (`athena.athenas`, ADR 0192): why a file was not taken, why
one cannot be shown, and how the catalogue stands. Each says what is wrong in words anybody knows, and where
there is a way on, names it. An Athena out of a file may be a he, a she or a tree, so no sentence has a
pronoun for them (`tests/test_athenas_package.py`)."""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from athena.codes import Entry

CODES: dict[str, Entry] = {
    # A file that was not taken: the file itself.
    "athenas.refused.nothing": "This file is not an Athena.",
    "athenas.refused.damaged": "This file is damaged or cut short. Ask for it again.",
    "athenas.refused.hidden": "Something is hidden in this file beside the Athena, so it was not opened.",
    "athenas.refused.locked": "This file is locked with a password. Ask for one without.",
    "athenas.refused.packing": (
        "This file is packed in a way Athena does not open. Ask for the file as Athena saves it."
    ),
    "athenas.refused.stranger": "This file holds something that does not belong to an Athena.",
    "athenas.refused.twice": "This file holds the same thing twice.",
    "athenas.refused.link": "This file points to something outside itself, so it was not opened.",
    "athenas.refused.folder": "This file holds folders, and an Athena somebody shares has none.",
    "athenas.refused.many": "This file holds more parts than an Athena can have.",
    "athenas.refused.big": "This file is larger than the {most} MB an Athena may have.",
    "athenas.refused.swells": "This file would grow far too large when it is opened, so it was left closed.",
    "athenas.refused.two_tales": "This file says two different things about what is in it.",
    # What it says about her.
    "athenas.refused.no_card": "This file does not say who it is.",
    "athenas.refused.no_picture": "There is no picture in this file.",
    "athenas.refused.unread": "What this file says cannot be read.",
    "athenas.refused.newer": "This was made for another version of the app. Update it and try again.",
    "athenas.refused.unknown": "This file says something that this app does not know yet.",
    "athenas.refused.missing": "This file leaves out something that has to be said.",
    "athenas.refused.id": "The number that tells one from another is not one an Athena has.",
    "athenas.refused.text": "The name and the words have to be text, and here they are not.",
    "athenas.refused.nameless": "No name is set.",
    "athenas.refused.licence": "What is allowed to others is not said in a way the app can read.",
    "athenas.refused.number": "One of the numbers is not a number.",
    "athenas.refused.outside": "Something of the face or the heart lies outside the picture.",
    "athenas.refused.face": "The eyes, the mouth and the chin are not where a face has them.",
    "athenas.refused.hues": "The colours of the light are not three colours.",
    "athenas.refused.matter": "This is made of something the app does not have yet.",
    "athenas.refused.two_matters": "This file says two different things about the material.",
    "athenas.refused.made": "How this was made is not something the app knows yet.",
    # Her picture.
    "athenas.refused.picture": "The picture is not one the app can show.",
    "athenas.refused.picture_moves": "The picture moves, and it has to be still.",
    "athenas.refused.picture_more": "The picture carries more than a picture, so it was not taken.",
    "athenas.refused.picture_size": "The picture has to be {least} to {most} points on each side.",
    "athenas.refused.picture_wide": "The picture is wider than it is high.",
    "athenas.refused.picture_other": "The picture is not as large as this file says.",
    # Who may bring a program.
    "athenas.refused.code": "This file brings a program, and nobody who may do that has signed it.",
    "athenas.refused.code_name": "The parts of the program are not named as the app needs them.",
    "athenas.refused.code_parts": "The parts of the program are not the ones this file names.",
    "athenas.refused.signer": "This is signed, but not by the app's makers.",
    "athenas.refused.signature": "The signature does not fit what is in this file, so it was not taken.",
    # One that could be taken, but not now or not here.
    "athenas.yours": (
        "You made this Athena here, and this file holds another version. Take yours away first if you want "
        "this one."
    ),
    "athenas.signed_here": "The one here is signed and this one is not, so nothing changes.",
    "athenas.withdrawn": "This was taken out of the catalogue and can no longer be added.",
    "athenas.nowhere": "Athena keeps nothing on this computer right now, so there is no place for another.",
    "athenas.not_kept": "Saving did not work. Look whether the disk is full, then try again.",
    "athenas.offer_gone": "This was too long ago. Open it again.",
    # On this computer.
    "athenas.none": "This Athena is not on this computer.",
    "athenas.no_file": "Nothing here has that name.",
    "athenas.built_in": "This Athena comes with the app and stays with it.",
    "athenas.not_removed": "This could not be taken away now. Try again.",
    "athenas.not_back": "This could not be brought back now. Try again.",
    "athenas.not_restored": "This can no longer be brought back.",
    "athenas.film.picture": "This is not a moving picture as the row needs it.",
    "athenas.film.big": "The moving picture is larger than {most} MB.",
    "athenas.film.light": "The light is night, dusk or day.",
    # Why one cannot be shown.
    "athenas.broken.changed": "The files on this computer are not as they came. Get new ones.",
    "athenas.broken.unread": "The files cannot be read just now.",
    "athenas.broken.signer": "The signature is no longer one the app trusts.",
    "athenas.broken.withdrawn": "The program no longer runs: this was taken out of the catalogue.",
    # The catalogue.
    "athenas.catalogue.none": "It is not in the catalogue.",
    "athenas.catalogue.unreachable": "The catalogue cannot be reached just now.",
    "athenas.catalogue.damaged": "What the catalogue sent cannot be trusted, so it was not used.",
    "athenas.catalogue.older": "The catalogue sent an older list than the one here, so it was not used.",
    "athenas.catalogue.fetch": "Fetching did not work. Check the connection, then try again.",
    "athenas.catalogue.differs": "What came is not the one the catalogue promises, so it was not taken.",
}
