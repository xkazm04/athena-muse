"""Why Athena does not renew herself, or how the last try ended (`athena.renewal`)."""

from __future__ import annotations

CODES: dict[str, str | tuple[str, str]] = {
    # she cannot, as she is
    "renewal.packaged": (
        "This Athena was installed. She says when a newer one is out, and you install it yourself."
    ),
    "renewal.no_checkout": "This Athena was not started from a folder she can renew.",
    "renewal.linked": "She runs from a second working copy of her folder. Only the first one renews itself.",
    "renewal.no_shell": (
        "She can do this once she was started again as an app from her own folder, on your own data."
    ),
    "renewal.no_origin": "The folder she runs from names no address that new versions come from.",
    "renewal.origin_unsafe": (
        "The address new versions come from is not a protected one, so what comes from there could be "
        "changed "
        "on the way."
    ),
    "renewal.not_main": "The folder she runs from does not have its branch main open.",
    "renewal.local_only": "Local-only is on, so she does not look for newer versions.",
    # the yes
    "renewal.other_address": (
        "New versions would come from another address than the one you said yes to. Say yes again if that "
        "is right."
    ),
    "renewal.read_again": (
        "The address has changed since it was shown to you. Read it again before you say yes."
    ),
    "renewal.say_what": "Say whether she may renew herself, or that she looks now.",
    "renewal.off_now": "She renews herself only once you have said yes.",
    # held
    "renewal.not_reached": "The address new versions come from did not answer. She tries again.",
    "renewal.own_versions": (
        "Her folder has {n} version that is not at the address new ones come from. She does not mix them.",
        "Her folder has {n} versions that are not at the address new ones come from. She does not mix them.",
    ),
    "renewal.own_changes": "The newer version changes files that were changed here too: {files}.",
    "renewal.under_way": "Something is being merged or moved in her folder. She waits until that is done.",
    "renewal.lately": (
        "She renewed herself less than {n} hour ago. She does it again after that.",
        "She renewed herself less than {n} hours ago. She does it again after that.",
    ),
    "renewal.no_packages": "The programs the newer version needs could not be fetched. She tries again.",
    "renewal.no_tools": "She needs git, node, uv and pnpm for this, and {name} was not found.",
    "renewal.no_room": (
        "There is too little room on this computer to try the newer version: {need} GB are needed."
    ),
    "renewal.no_helper": "The program that starts her again could not be started. She tries again.",
    "renewal.refused": (
        "Her folder could not be moved to the newer version, because something in it had changed. She "
        "tries again."
    ),
    "renewal.closed": "Athena was closed before the newer version was started. She tries again.",
    # failed
    "renewal.try_folder": "The newer version could not be put into a folder to try it.",
    "renewal.try_packages": "The programs the newer version needs could not be installed.",
    "renewal.try_window": "The window of the newer version could not be built.",
    "renewal.try_app": "The app of the newer version could not be built.",
    "renewal.try_data": "The newer version did not open a copy of your data.",
    "renewal.try_answer": "The newer version did not start.",
    "renewal.try_cut_off": "The try of the newer version was cut off several times.",
    "renewal.back_packages": (
        "The programs the newer version needs could not be installed in her folder. She went back."
    ),
    "renewal.back_start": "The newer version did not start, or did not keep running. She went back.",
    "renewal.back_data": (
        "The newer version did not start, or did not keep running. She went back, and your data went back "
        "to how it "
        "was when the newer one opened it. What was added after that is kept in {file}."
    ),
    "renewal.back_no_data": (
        "The newer version did not keep running, and your data could not be put back to how it was before "
        "it. "
        "What she wrote down about it is in the file renew.log, in her data."
    ),
    "renewal.stuck": (
        "The newer version did not start, and her folder could not be moved back, because something in it "
        "had "
        "changed. It is left as it is."
    ),
    "renewal.stuck_there": (
        "Her folder refused to move to the newer version several times. The one from before runs; the "
        "next one is tried."
    ),
    # she does not come back by herself
    "renewal.no_start": (
        "Windows did not take the entry that starts her after you sign in ({why}). She renews herself all "
        "the "
        "same, but after a restart of Windows you start her yourself."
    ),
    "renewal.no_start_here": (
        "She starts by herself after a sign-in only on Windows. After a restart of this computer you "
        "start her "
        "yourself."
    ),
    # after it
    "renewal.run_waits": "The work she had stopped waits in the queue, because it could not go on: {why}",
}
