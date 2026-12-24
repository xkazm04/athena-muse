"""What a start of the daemon reads, and what waits for its first use (`athena.late`)."""

import json
import subprocess
import sys

from athena.late import LATE


def _in_a_fresh_python(code: str) -> dict:
    done = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, timeout=120)
    assert done.returncode == 0, done.stderr
    return json.loads(done.stdout)


def test_the_daemon_is_imported_without_reading_what_waits():
    """A name taken from one of them at the top of a module would read it at every start."""
    held = _in_a_fresh_python(
        "import json, sys, athena.server\n"
        "from athena.late import Held, LATE\n"
        "print(json.dumps({n: type(sys.modules[n]) is Held for n in LATE}))"
    )
    assert held == dict.fromkeys(LATE, True)


def test_the_first_use_reads_it_whole_from_any_thread():
    seen = _in_a_fresh_python(
        "import json, sys, threading, athena\n"
        "import httpx\n"
        "from athena.late import Held\n"
        "before = type(httpx) is Held\n"
        "gate, got = threading.Barrier(8), []\n"
        "def use():\n"
        "    gate.wait(); got.append(httpx.Client is not None and httpx.Timeout(1.0).read == 1.0)\n"
        "threads = [threading.Thread(target=use) for _ in range(8)]\n"
        "[t.start() for t in threads]; [t.join() for t in threads]\n"
        "from nacl.signing import SigningKey\n"
        "print(json.dumps({'before': before, 'got': got, 'after': type(httpx).__name__,\n"
        "  'missing': hasattr(httpx, 'no_such_name'), 'key': len(SigningKey.generate().encode())}))"
    )
    assert seen == {"before": True, "got": [True] * 8, "after": "module", "missing": False, "key": 32}
