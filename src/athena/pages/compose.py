"""A page put into its frame: the look, the rules, the bridge, its set and records, then her code, behind
headers that let nothing out (ADR 0170). Every byte of her code counts as a stranger's."""

from __future__ import annotations

import base64
import json
import re
from collections.abc import Iterable, Mapping
from functools import cache
from hashlib import sha256
from importlib import resources
from typing import Any

from athena.contracts import OwnSet, PagePromise, PageRecord, PageTheme
from athena.own import uses
from athena.pages import theme as themes

#: Sent with every page, whatever is in it. The connection list closes what a content policy does not see: a
#: name looked up, an early connection, a video call, the frame itself going elsewhere.
SHUT = {
    "Connection-Allowlist": "()",
    "Permissions-Policy": ", ".join(
        f"{power}=()"
        for power in (
            *("accelerometer", "autoplay", "bluetooth", "browsing-topics", "camera", "clipboard-read"),
            *(
                "clipboard-write",
                "display-capture",
                "encrypted-media",
                "fullscreen",
                "gamepad",
                "geolocation",
            ),
            *("gyroscope", "hid", "idle-detection", "keyboard-map", "local-fonts", "magnetometer"),
            *("microphone", "midi", "payment", "picture-in-picture", "publickey-credentials-get"),
            *("screen-wake-lock", "serial", "storage-access", "usb", "web-share", "window-management"),
            "xr-spatial-tracking",
        )
    ),
    "Content-Type": "text/html; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
    "X-DNS-Prefetch-Control": "off",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-store",
}
_SCRIPT = re.compile(r"<script\b([^>]*)>(.*?)</script[\s/>]", re.IGNORECASE | re.DOTALL)
#: A script of another type is a list of addresses for the browser (speculation rules, an import map).
_OTHER = re.compile(r"\bsrc\s*=|\btype\s*=\s*(?![\"']?(text/javascript|module)\b)", re.IGNORECASE)
#: A colour, a length or a shadow, and nothing that ends the line it stands in or fetches anything.
_WORN = re.compile(r"[-\w#.,%()/ ]{1,300}")
_FACES = {
    "Geist": ("geist", "100 900"),
    "Geist Mono": ("geist-mono", "100 900"),
    "Instrument Serif": ("instrument-serif", "400"),
}
_LATIN = (
    "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,"
    "U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD"
)
_LATIN_EXT = (
    "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,"
    "U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF"
)
_ARABIC = "U+0600-06FF,U+0750-077F,U+08A0-08FF,U+FB50-FDFF,U+FE70-FEFF,U+200C-200F"


@cache
def _part(name: str) -> str:
    text = resources.files("athena").joinpath("pages", "frame", name).read_text(encoding="utf-8")
    return text.replace("\r\n", "\n")


@cache
def _face(family: str, file: str, weight: str, reach: str) -> str:
    data = resources.files("athena").joinpath("pages", "frame", "fonts", f"{file}.woff2").read_bytes()
    url = f"data:font/woff2;base64,{base64.b64encode(data).decode()}"
    return (
        f'@font-face{{font-family:"{family}";font-weight:{weight};font-display:block;'
        f'src:url({url}) format("woff2");unicode-range:{reach}}}'
    )


def _faces(language: str, more: Mapping[str, tuple[str, tuple[str, ...]]] | None = None) -> str:
    out = []
    every = {family: (file, (weight,)) for family, (file, weight) in _FACES.items()} | dict(more or {})
    for family, (file, weights) in every.items():
        for weight in weights:
            kind = "wght" if " " in weight else weight
            out.append(_face(family, f"{file}-latin-{kind}-normal", weight, _LATIN))
            out.append(_face(family, f"{file}-latin-ext-{kind}-normal", weight, _LATIN_EXT))
    if language == "ar":
        out.append(_face("Noto Kufi Arabic", "noto-kufi-arabic-arabic-wght-normal", "100 900", _ARABIC))
    return "\n".join(out)


@cache
def _sheet(look: str) -> str:
    """The sheet of one look (`pages/looks/<look>/look.css`), and nothing for a page that names none."""
    if not re.fullmatch(r"[a-z][a-z0-9-]{0,30}", look):
        return ""
    at = resources.files("athena").joinpath("pages", "looks", look, "look.css")
    if not at.is_file():
        return ""
    return f"<style>{at.read_text(encoding='utf-8')}</style>"


def _data(value: Any) -> str:
    """JSON that can stand inside a script element whatever words are in it."""
    return json.dumps(value, ensure_ascii=False, allow_nan=False).replace("<", "\\u003c")


def _hash(script: str) -> str:
    return f"'sha256-{base64.b64encode(sha256(script.encode()).digest()).decode()}'"


def scripts_of(code: str) -> list[str]:
    """The scripts of her code that may run, as the browser reads them."""
    return [m[2] for m in _SCRIPT.finditer(code) if not _OTHER.search(m[1])]


#: The scene and four small ones.
DRAWINGS_MAX = 5
_DRAWING = re.compile(r"[a-z][a-z0-9-]{0,30}")


def drawing_scripts(drawings: Mapping[str, str]) -> list[str]:
    """Each drawing in a script of its own, so that one that cannot be read takes no other with it, and a last
    one that takes the way in away again before her code comes. What could end its script is left out."""
    out = []
    for name, code in list(drawings.items())[:DRAWINGS_MAX]:
        code = code.replace("\r\n", "\n").replace("\r", "\n").strip().rstrip(";")
        if _DRAWING.fullmatch(name) and code and not re.search(r"</script|<!--", code, re.IGNORECASE):
            out.append(f"athenaDrawing({json.dumps(name)}, {code}\n);")
    return [*out, "delete window.athenaDrawing;"]


def policy(scripts: Iterable[str]) -> str:
    """Runs these scripts, word for word, and nothing else; loads nothing from anywhere."""
    return "; ".join(
        (
            "default-src 'none'",
            f"script-src {' '.join(dict.fromkeys(map(_hash, scripts)))}",
            "style-src 'unsafe-inline'",
            "img-src data: blob:",
            "font-src data:",
            *("base-uri 'none'", "form-action 'none'", "frame-src 'none'", "worker-src 'none'"),
            *("object-src 'none'", "sandbox allow-scripts"),
        )
    )


def _named(rule: Any) -> set[str]:
    """Every word of a rule that may name a kind or a field, paths taken apart."""
    if isinstance(rule, str):
        return set(rule.split("."))
    if isinstance(rule, Mapping):
        return set().union(*map(_named, rule.values()), set())
    if isinstance(rule, list | tuple):
        return set().union(*map(_named, rule), set())
    return set()


def _worked_from(own: OwnSet, promise: PagePromise) -> dict[str, set[str]]:
    """The fields the promised figures and lists are worked out from: the rules run in the page, which asks
    for any day at once, so they are given these too. `athena.list` and `get` show only what it `reads`."""
    rules: dict[str, Any] = {f["key"]: f["rule"] for f in own["figures"]}
    for listed in own["lists"]:
        rules[listed["key"]] = {k: v for k, v in listed.items() if k not in ("key", "label", "states")}
    words: set[str] = set()
    waiting = [*promise["figures"], *promise["lists"], promise["answer"]]
    seen: set[str] = set()
    while waiting:
        key = waiting.pop()
        if key in rules and key not in seen:
            seen.add(key)
            found = _named(rules[key])
            words |= found
            waiting += found  # a rule may name another figure
    out: dict[str, set[str]] = {}
    for kind in own["kinds"]:
        fields = {f["key"] for f in kind["fields"] if f["key"] in words}
        if fields or kind["key"] in words:
            out[kind["key"]] = fields
    return out


def given(own: OwnSet, promise: PagePromise, records: list[PageRecord]) -> list[PageRecord]:
    """The records as this page is handed them: what it reads or its figures need, and no other field."""
    needs = _worked_from(own, promise)
    for kind, named in promise["reads"].items():
        needs.setdefault(kind, set()).update(named)
    for kind, named in promise["changes"].items():
        if kind != "value":
            needs.setdefault(kind, set()).update(n for n in named if n not in "+-")
    whole: dict[str, set[str]] = {}
    for spec in own["kinds"]:
        if spec["key"] not in needs:
            continue
        keep = {spec["title"], *needs[spec["key"]]}
        for field in spec["fields"]:
            if field["key"] in keep and field["type"] == "rhythm":  # it is read with the fields beside it
                keep |= {str(field[k]) for k in uses.BESIDE if k in field}  # type: ignore[literal-required]
        if "passed" in spec:
            keep |= {spec["passed"]["day"], spec["passed"]["field"]}
        whole[spec["key"]] = keep
    whole["value"] = {"value"}
    out: list[PageRecord] = []
    for record in records:
        if record["kind"] not in whole:
            continue
        keep = whole[record["kind"]]

        def only(fields: Mapping[str, Any], keep: set[str] = keep) -> dict[str, Any]:
            return {k: v for k, v in fields.items() if k in keep}

        row: PageRecord = {**record, "fields": only(record["fields"])}
        if "guessed" in row:
            row["guessed"] = [f for f in row["guessed"] if f in keep]
        if "usual" in row:
            row["usual"] = only(row["usual"])
        if "sources" in row:
            row["sources"] = only(row["sources"])
        if "was" in row:
            row["was"] = [{**w, "fields": only(w["fields"])} for w in row["was"]]
        out.append(row)
    return out


def page(
    html: str,
    own: OwnSet,
    records: list[PageRecord],
    *,
    day: str,
    look: str,
    began: str,
    dress: Mapping[str, str] | None = None,
    more: Mapping[str, Any] | None = None,
    beside: str = "",
    first: str = "",
    drawings: Mapping[str, str] | None = None,
    wears: str = "",
    theme: PageTheme | None = None,
) -> tuple[bytes, dict[str, str]]:
    """The whole document and its headers, for the shell alone to load. `records` are written into it as they
    are given (`given`). `dress`: the window's colours. `more`: what else the bridge is told (its promise,
    her words, the person, a trial). `beside`: a script of ours that runs after the bridge, before hers;
    `first`: one before it. `drawings`: name -> `(p) => {...}`, each a file of its own that a page keeps.
    `wears`: the look whose sheet goes before the page's own style. `theme`: the project's own look; it stands
    in the place of the window's colours, all of them, and only the wish that nothing moves stays."""
    code = html.replace("\r\n", "\n").replace("\r", "\n")
    language = own["language"] if re.fullmatch(r"[a-z]{2,3}", own["language"]) else "en"
    worn = {k: v for k, v in (dress or {}).items() if re.fullmatch(r"[a-z0-9-]{1,20}", k)}
    calm = worn.pop("calm", "") != ""
    colours = ";".join(f"--{k}:{v}" for k, v in worn.items() if _WORN.fullmatch(v) and "url" not in v.lower())
    colours = f":root:root{{{colours}}}"
    if theme:  # both lights: the window may change its own while the page is open (`look` in bridge.js)
        both = {by: themes.bind(theme, by).items() for by in ("light", "dark")}
        colours = "".join(
            f':root:root[data-look="{by}"]{{{";".join(f"--{k}:{v}" for k, v in names)}}}'
            for by, names in both.items()
        )
    boot = {
        **(more or {}),
        **{"own": own, "records": records, "today": day, "began": began, "look": look, "language": language},
        "paper": _part("paper.css"),
    }
    # strict, all of it: otherwise a stack or `caller` hands her code the functions in here
    ours = "\n".join(
        (
            '"use strict";',
            first,
            _part("rules.js"),
            _part("spoken.js"),
            _part("pen.js"),
            _part("table.js"),
            _part("bridge.js"),
            beside,
        )
    )
    drawn = drawing_scripts(drawings or {})
    turned = "rtl" if language in ("ar", "fa", "he", "ur") else "ltr"
    light = "light" if look == "light" else "dark"
    faces = _faces(language, themes.files(theme) if theme else None)
    head = (
        f'<!doctype html><html lang="{language}" dir="{turned}" data-look="{light}"'
        f'{" data-calm" if calm else ""}{" data-own" if theme else ""}><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1">'
        f"<style>{faces}</style><style>{_part('look.css')}</style>"
        f"<style>{_part('shell.css')}</style>{_sheet(wears)}<style>{colours}</style>"
        f'<script type="application/json" id="athena-boot">{_data(boot)}</script>'
        f"<script>{ours}</script>{''.join(f'<script>{one}</script>' for one in drawn)}</head><body>"
    )
    headers = {**SHUT, "Content-Security-Policy": policy([ours, *drawn, *scripts_of(code)])}
    return f"{head}{code}</body></html>".encode(), headers


def checks() -> str:
    """What looks at a page from inside, on a trial alone."""
    return _part("checks.js")


#: Holds the browser's own ways fast before the bridge takes them away. The bridge's taking is a courtesy, the
#: walls are the headers: whoever tries the walls must have every way a cleverer page might get back.
KEEP_WAYS = """for (const name of ["fetch", "RTCPeerConnection", "Worker", "WebTransport", "WebSocket",
  "EventSource", "XMLHttpRequest", "open"])
  Object.defineProperty(window, name, { value: window[name], writable: false, configurable: false });"""


def walls(web: int, calls: int) -> tuple[bytes, dict[str, str]]:
    """Our own page that tries at every start whether the walls hold, against two ports of this computer. It
    is put together and shut in like any other, or it would try other walls than hers."""
    nothing: OwnSet = {"rev": 0, "language": "en", "kinds": [], "values": [], "figures": [], "lists": []}
    code = _part("walls.js").replace("__WEB__", str(web)).replace("__CALLS__", str(calls))
    html = f"<script>{code}</script>"
    return page(
        html, nothing, [], day="2027-01-11", look="dark", began="", more={"trial": "walls"}, first=KEEP_WAYS
    )
