"""Pictures by OpenAI's image models on the person's own key (ADR 0192): one picture a request, over the
address, the client and the key of the OpenAI engine (`engine/openai_api.py`), so the same rules hold.

**Read on 2026-12-28**, all under https://developers.openai.com/api, and never tried on a real key:
- `docs/guides/image-generation`: `gpt-image-2.6-sunburst` "for detailed visual work", `-flare` "for fast
  iteration". Sizes 1536x1024 and 1024x1536 are recommended, `quality` is low to max. The table of output
  tokens (TOKENS) is an estimate. "Complex prompts may take up to 2 minutes." An organisation may first
  have to be verified. `complexity`: "Lower complexity can suit focused edits", higher "can ... introduce
  unwanted changes", at no fee of its own.
- `reference/resources/images/methods/generate` and `.../edit`: the two requests and their one answer,
  `data[0].b64_json` and `usage`. An edit sent as a form takes the picture itself, under 50 MB. OpenAI may
  keep an edit sent as JSON for 30 days to go on from, so Athena sends the form.
- `docs/pricing`: USD 5, 8 and 30 for a million tokens of words, of a given picture and of the drawn one.
- `docs/guides/images-vision`: how many tokens a given picture takes is not published for these models, only
  that `usage` tells it afterwards. GIVEN_TOKENS is the rule of the model before, kept there "for historical
  comparisons": 65 + 2 tiles of 129 + 6,240 for a tall or wide picture held closely.
- `docs/guides/error-codes`: the codes of an account without credit (429), `Retry-After`, `x-should-retry`;
  a request the content rules stopped is `moderation_blocked`, with the stage it was stopped at.

**The choice.** Sunburst, since a round begins from an earlier picture and has to keep the face, and both
models cost the same. 1024x1536, exactly what Codex draws. Quality `high`: 4.1 cents, against 3.4 for
`medium`, for a being of three hundred single wires; `pictures_openai_quality` changes it.

**The money** (est.). `guess` is what a picture is held for before it is asked for: every figure above, and
MARGIN on top, since nothing in the request bounds what OpenAI may count. What the answer says it used takes
its place; an answer that does not say keeps the estimate. A request OpenAI turned away is not counted. One
it stopped after drawing is, since the pages do not say it is free.

OpenAI's own error messages are never quoted: one for a wrong key repeats part of it."""

from __future__ import annotations

import base64
import binascii
import json
import math
import re
from collections.abc import Callable, Iterator
from typing import TYPE_CHECKING, Any, Literal

import httpx

from athena import engine as engine_mod
from athena.engine import CannotRun, EngineError, Usage, ending, prices
from athena.engine.claude_api import BACKOFF, RETRIES, WAIT_MAX, _retriable, _retry_after
from athena.engine.cli import CLI_TIMEOUT_S, pause, report, under
from athena.engine.codex import GIVEN_NAMES, KEEPS, NEVER, Given, Shape
from athena.engine.meta import redirected
from athena.engine.openai_api import WHO, OpenAiEngine, error_code
from athena.keys import KeyStore
from athena.spend import CHARS_PER_TOKEN, Guess

if TYPE_CHECKING:
    from athena.app import Daemon

MODEL = "gpt-image-2.6-sunburst"
Quality = Literal["low", "medium", "high", "xhigh", "max"]
SIZES: dict[Shape, str] = {"wide": "1536x1024", "tall": "1024x1536"}
#: What a picture of either size comes to, in tokens, by its quality: OpenAI's own estimate.
TOKENS: dict[str, int] = {"low": 664, "medium": 1132, "high": 1372, "xhigh": 2459, "max": 5488}
GIVEN_TOKENS = 6563
MARGIN = 1.25
#: Seconds to connect, to wait for the answer (all of it comes at the end), to send, to get a connection.
#: Made where it is used: `httpx` is read at its first use and not at a start (`athena.late`).
TIMES = {"connect": 10.0, "read": CLI_TIMEOUT_S, "write": 60.0, "pool": 10.0}
#: Codes of an account that has to be put right first: no retry helps.
NO_CREDIT = frozenset(
    {
        "insufficient_quota",
        "billing_hard_limit_reached",
        "credit_balance_exhausted",
        "organization_spend_limit_exceeded",
        "project_spend_limit_exceeded",
        "api_key_spend_limit_exceeded",
        "organization_usage_limit_exceeded",
    }
)
BLOCKED = "moderation_blocked"
_PLAIN = re.compile(r"[a-z][a-z_]{0,63}\Z")


class Stands(ending.Told, CannotRun):
    """A reason that holds until somebody changes something, in words that have a code."""


def asked(words: str, given: bool) -> str:
    """What the image model is told. It has no instruction beside the words, so all of it is in them."""
    if given:
        return (
            "Change this very picture, do not draw a new one. "
            f"{KEEPS} {NEVER}\n\nWhat is to be different: {words}"
        )
    return f"{words}\n\n{NEVER}"


def guess(quality: str, characters: int, given: bool) -> Guess:
    """The most one picture may come to (est.), asked for in this many characters."""
    words = math.ceil(characters / CHARS_PER_TOKEN)
    seen, drawn = GIVEN_TOKENS if given else 0, TOKENS[quality]
    usd = prices.picture(MODEL, words, seen, drawn)
    assert usd is not None  # MODEL is on the list: tests/test_pictures_openai.py
    return Guess(MODEL, words + seen, drawn, usd * MARGIN, metered=True)


def _count(raw: Any) -> int | None:
    return raw if isinstance(raw, int) and not isinstance(raw, bool) and raw >= 0 else None


def read_usage(raw: Any) -> Usage | None:
    """What the answer says it used, priced. None when it does not say, or says a picture took nothing:
    unknown stays unknown (ADR 0059). Input it does not tell apart counts as picture, the dearer."""
    if not isinstance(raw, dict):
        return None
    taken, drawn = _count(raw.get("input_tokens")), _count(raw.get("output_tokens"))
    if taken is None or not drawn:
        return None
    details = raw.get("input_tokens_details")
    words = _count(details.get("text_tokens")) if isinstance(details, dict) else None
    words = min(words or 0, taken)
    return Usage(taken, drawn, prices.picture(MODEL, words, taken - words, drawn))


def _drew_first(body: bytes) -> bool:
    """Whether a stopped request may have been drawn before it was stopped: unless it says it was not."""
    try:
        details = json.loads(body)["error"]["moderation_details"]
        return bool(details["moderation_stage"] != "input")
    except (ValueError, KeyError, TypeError):
        return True


class OpenAiPictures(OpenAiEngine):
    """The OpenAI engine's key, address and client, asking for a picture."""

    quality: str = "high"

    @classmethod
    def beside(
        cls, engine: OpenAiEngine, quality: str, wait: Callable[[float], None] | None = None
    ) -> OpenAiPictures:
        made = cls(engine._key, model=MODEL, base_url=engine._base, transport=engine._transport, wait=wait)
        made.quality = quality
        return made

    def draw(
        self,
        words: str,
        *,
        shape: Shape = "wide",
        like: Given | None = None,
        sent: Callable[[bool], None] = lambda _: None,
    ) -> Iterator[bytes | Usage]:
        """One picture of `words`, or `like` changed as they say, then what it used when OpenAI says so.
        `sent(True)` just before each request goes out, from when it may cost something; `sent(False)` once
        OpenAI turned it away. A Stop (`cli.call_limits`) ends the wait and closes the connection."""
        return under(self._draw(words, shape, like, sent))

    def request(self, words: str, shape: Shape, like: Given | None) -> tuple[str, dict[str, Any]]:  # type: ignore[override]
        """Where it goes, and what httpx is to send there: JSON, or a form with the picture in it."""
        fields = {
            "model": self.model,
            "prompt": asked(words, like is not None),
            "size": SIZES[shape],
            "quality": self.quality,
            "output_format": "png",
        }
        if like is None:
            return f"{self._base}/images/generations", {"json": {**fields, "n": 1}}
        file = (GIVEN_NAMES[like.kind], like.data, like.kind)
        form = {**fields, "n": "1", "complexity": "low"}
        return f"{self._base}/images/edits", {"data": form, "files": [("image[]", file)]}

    def _draw(
        self, words: str, shape: Shape, like: Given | None, sent: Callable[[bool], None]
    ) -> Iterator[bytes | Usage]:
        url, content = self.request(words, shape, like)
        headers = {"Authorization": f"Bearer {self._key}"}
        attempt = 0
        while True:
            sent(True)
            try:
                resp = self._client().post(url, headers=headers, timeout=httpx.Timeout(**TIMES), **content)
            except (httpx.ConnectError, httpx.ConnectTimeout, httpx.PoolTimeout, httpx.ProxyError) as e:
                sent(False)  # it never got there
                raise ending.Told("pictures.openai.unreachable") from e
            except httpx.HTTPError as e:
                raise ending.Told("pictures.openai.broke") from e
            if resp.is_success:
                yield from self._read(resp)
                return
            if not (error_code(resp.content) == BLOCKED and _drew_first(resp.content)):
                sent(False)
            pause(self._again(resp, attempt), self._wait)
            attempt += 1

    def _again(self, resp: httpx.Response, attempt: int) -> float:
        """How long to wait before it is asked once more; or raises why it is not."""
        if resp.is_redirect:
            raise redirected(resp, WHO)
        status, code = resp.status_code, error_code(resp.content)
        if code in NO_CREDIT:
            raise Stands("pictures.openai.no_credit")
        if status == 401:
            raise Stands("pictures.openai.key_refused")
        if status == 403:
            raise Stands("pictures.openai.not_allowed")
        if code == BLOCKED:
            raise ending.Told("pictures.openai.turned_down")
        if status == 404 or code == "model_not_found":
            raise ending.no_model(WHO, self.model)
        if not _retriable(status):
            kind = code if _PLAIN.match(code) else str(status)  # a name for the fault, never their words
            raise ending.Told("pictures.openai.not_taken", kind=kind)
        asked_for = _retry_after(resp.headers)
        no = resp.headers.get("x-should-retry", "").strip().lower() == "false"
        if no or attempt >= RETRIES or (asked_for or 0) > WAIT_MAX:
            raise ending.Told("pictures.openai.busy")
        return asked_for if asked_for is not None else BACKOFF[min(attempt, len(BACKOFF) - 1)]

    def _read(self, resp: httpx.Response) -> Iterator[bytes | Usage]:
        answer = ending.read_json(resp.content, WHO)
        answer = answer if isinstance(answer, dict) else {}
        usage = read_usage(answer.get("usage"))
        if usage is not None:
            report(usage)  # booked even when no picture came with it
        try:
            picture = base64.b64decode(answer["data"][0]["b64_json"], validate=True)
        except (KeyError, IndexError, TypeError, binascii.Error, ValueError):
            picture = b""
        if not picture:
            raise ending.Told("pictures.openai.nothing")
        yield picture
        if usage is not None:
            yield usage


def connect(daemon: Daemon, quality: str) -> OpenAiPictures:
    """The person's OpenAI key and address, under the rules every engine is held to: local-only, the hosts
    its manifest names, a key that is there."""
    engine = engine_mod.one_of(daemon, KeyStore(daemon.data_dir), "openai_api")
    if not isinstance(engine, OpenAiEngine):  # what the name stands for
        raise EngineError("OpenAI's API is not what this version builds for that name")
    return OpenAiPictures.beside(engine, quality)
