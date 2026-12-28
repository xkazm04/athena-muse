"""A page for the person, in their own browser, which is not Athena's child.

Windows makes the program it opens a page with a child of the one that asked. Closing Athena, or installing a
newer one, ends the service with everything it started (`daemon.rs`, `windows/hooks.nsh`): a browser asked for
here would go with it, with all its tabs. So a program in between asks, and is gone a moment later: Windows
keeps no line from the browser to a program that is no more. The window does the same (`links.rs`)."""

from __future__ import annotations

import os
import subprocess
import sys
import webbrowser

#: It stays a moment, because Windows may still be handing the page over when the call is back.
_ASK = "import os, sys, time; os.startfile(sys.argv[1]); time.sleep(2)"


def show(url: str) -> bool:
    """Opens a web page, and nothing else: Windows would start a program of that name as gladly."""
    if not url.lower().startswith(("https://", "http://")):
        raise ValueError("only a web page is opened in the browser")
    if sys.platform != "win32":
        return webbrowser.open(url)
    subprocess.Popen(
        [sys.executable, "-I", "-B", "-c", _ASK, url],
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        creationflags=subprocess.CREATE_NO_WINDOW,
        # the browser stands where it was started from, and Windows removes no folder a program stands in
        cwd=os.environ.get("SYSTEMROOT"),
    )
    return True
