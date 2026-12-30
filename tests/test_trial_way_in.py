"""The way into the trial and out of it: the waiting list, invitations, codes, passes and signatures, the
Google sign-in, an entry erased, and the owner's command."""

from __future__ import annotations

import base64
import hashlib
import itertools
import json
import re
import time
from pathlib import Path
from typing import Any

import anyio
import httpx
import pytest
from starlette.requests import Request

from athena_trial import admin, google, passes, secret
from athena_trial.contract import CODE_LETTERS, PATHS, STATUS
from athena_trial.google import GoogleSignIn, Person
from athena_trial.local import Local
from athena_trial.refusal import SAID, Refuse
from athena_trial.secret import EnvSecrets, ManagerSecrets, Secret, SecretMissing
from trial_kit import NOON, SITE, Computer, World, ask, message, streamed, trial

ANN, BOB = "ann@example.com", "bob@example.com"
VERIFIER = "v" * 43
CHALLENGE = passes.b64(hashlib.sha256(VERIFIER.encode()).digest())


# -- the list --------------------------------------------------------------------------------------------


@trial
async def test_a_person_joins_waits_is_invited_and_becomes_active() -> None:
    world = World()
    assert (await world.site("GET", "/v1/list", ANN)).code == "not_found"
    assert (await world.site("POST", "/v1/list", ANN, {"note": "my taxes"})).json() == {"state": "waiting"}
    assert (await world.site("POST", "/v1/codes", ANN, {})).code == "not_invited"
    world.owner(f"invite {ANN}")
    assert (await world.site("GET", "/v1/list", ANN)).json() == {"state": "invited"}
    computer = Computer(world)
    given = (await computer.redeem(await world.code(ANN))).json()
    assert given.pop("pass") == computer.held and len(base64.urlsafe_b64decode(computer.held + "=")) == 32
    assert given == {
        "state": "active",
        "paused": False,
        "left_micro": 5_000_000,
        "grants": [{"kind": "gift", "granted_micro": 5_000_000, "spent_micro": 0}],
        "plan_offered": False,
    }
    assert await computer.standing() == given
    assert (await world.site("POST", "/v1/list", ANN, {"note": "again"})).json() == {"state": "active"}
    assert world.entry()["note"] == "my taxes"


@trial
async def test_a_note_has_at_most_three_hundred_characters() -> None:
    world = World()
    assert (await world.site("POST", "/v1/list", ANN, {"note": "ž" * 301})).code == "not_allowed"
    assert "people" not in world.store.docs
    assert (await world.site("POST", "/v1/list", ANN, {"note": "ž" * 300})).status == 200
    assert (await world.site("POST", "/v1/list", ANN, {"note": 5})).code == "not_allowed"


@trial
async def test_nobody_without_a_sign_in_gets_anywhere() -> None:
    world = World()
    for path, method in (
        ("/v1/list", "GET"),
        ("/v1/list", "POST"),
        ("/v1/codes", "POST"),
        ("/v1/me", "DELETE"),
    ):
        for headers in ({}, {"authorization": "Bearer nonsense"}, {"authorization": "Basic x"}):
            reply = await ask(world.app, method, path, headers)
            assert (reply.status, reply.code) == (401, "sign_in")


@trial
async def test_no_more_packages_than_the_credits_left_can_cover() -> None:
    world = World(accounts_=())
    world.owner("add small --secret key-a --credit 11")  # two packages of 5.35
    for email in (ANN, BOB, "cid@example.com"):
        await world.site("POST", "/v1/list", email, {})
    world.owner(f"invite {ANN}")
    world.owner(f"invite {BOB}")
    with pytest.raises(admin.Wrong, match="no further package"):
        world.owner("invite cid@example.com")
    first = Computer(world, 1)
    await first.redeem(await world.code(ANN))
    with pytest.raises(admin.Wrong, match="no further package"):  # a package taken is still promised
        world.owner("invite cid@example.com")
    world.account("small")["credit"] = 6_000_000  # less than was thought when Bob was invited
    code = await world.code(BOB)
    assert (await Computer(world, 2).redeem(code)).code == "paused"
    world.account("small")["credit"] = 11_000_000
    assert (await Computer(world, 2).redeem(code)).status == 200  # the code and the invitation stayed


# -- codes and passes ------------------------------------------------------------------------------------


@trial
async def test_a_code_works_once_for_ten_minutes_and_however_it_is_typed() -> None:
    world = World()
    await world.invited()
    code = await world.code(ANN)
    assert re.fullmatch(f"[{CODE_LETTERS}]{{4}}-[{CODE_LETTERS}]{{4}}", code)
    computer = Computer(world)
    assert (await computer.redeem(code.lower().replace("-", " "))).status == 200
    assert (await computer.redeem(code)).code == "code_wrong"
    late = await world.code(ANN)
    world.time += 600
    assert (await computer.redeem(late)).code == "code_wrong"
    first, second = await world.code(ANN), await world.code(ANN)
    assert (await computer.redeem(first)).code == "code_wrong"  # a new code ends the one before
    assert (await computer.redeem(second)).status == 200


@trial
async def test_a_code_with_a_challenge_needs_its_verifier() -> None:
    world = World()
    await world.invited()
    computer = Computer(world)
    code = await world.code(ANN, challenge=CHALLENGE)
    assert (await computer.redeem(code)).code == "code_wrong"
    assert (await computer.redeem(code, verifier="w" * 43)).code == "code_wrong"
    assert (await computer.redeem(code, verifier=VERIFIER)).status == 200
    typed = await world.code(ANN)  # somebody else's code slipped into a sign-in that has a verifier
    assert (await computer.redeem(typed, verifier=VERIFIER)).code == "code_wrong"
    assert (await world.site("POST", "/v1/codes", ANN, {"challenge": "short"})).code == "not_allowed"


@trial
async def test_two_computers_redeem_one_code_and_there_is_one_pass() -> None:
    world = World()
    await world.invited()
    code = await world.code(ANN)
    replies: list[Any] = []

    async def one(computer: Computer) -> None:
        replies.append(await computer.redeem(code))

    async with anyio.create_task_group() as tasks:
        for seed in (1, 2):
            tasks.start_soon(one, Computer(world, seed))
    assert sorted(r.code for r in replies) == ["", "code_wrong"]
    assert len(world.store.docs["passes"]) == 1 and len(world.entry()["grants"]) == 1


@trial
async def test_five_wrong_codes_close_the_door_of_that_address_for_an_hour() -> None:
    world = World()
    await world.invited()
    computer, code = Computer(world), await world.code(ANN)
    for _ in range(5):
        assert (await computer.redeem("AAAA-AAAA")).code == "code_wrong"
    reply = await computer.redeem(code)
    assert (reply.status, reply.code) == (403, "too_many_tries")
    assert (await computer.redeem(code, address="203.0.113.8")).status == 200
    world.time += 3_599
    assert (await computer.redeem("AAAA-AAAA")).code == "too_many_tries"
    world.time += 1
    assert (await computer.redeem("AAAA-AAAA")).code == "code_wrong"
    assert "203.0.113" not in json.dumps(world.store.docs)


@trial
async def test_the_address_is_the_one_google_wrote_and_not_the_one_the_caller_did() -> None:
    world = World()
    world.gate.proxies = 1
    body = json.dumps(
        {"code": "AAAA-AAAA", "public_key": Computer(world).public_key, "signature": "x"}
    ).encode()
    for n in range(6):
        headers = {"x-forwarded-for": f"198.51.100.{n}, 203.0.113.9"}
        await ask(world.app, "POST", "/v1/passes", headers, body)
    assert "doors" not in world.store.docs  # a code that is not signed is no try

    def seen(said: str) -> str:
        headers = [(b"x-forwarded-for", said.encode())]
        return world.gate.address(Request({"type": "http", "headers": headers, "client": ("10.0.0.1", 1)}))

    assert seen("198.51.100.1, 203.0.113.9") == "203.0.113.9" and seen("") == "10.0.0.1"
    door = world.prints.door
    assert door("2001:db8::1") == door("2001:db8::ffff:1") != door("2001:db8:0:1::1")
    assert door("::ffff:203.0.113.9") == door("203.0.113.9") != door("203.0.113.10")


@trial
async def test_a_code_is_signed_by_the_key_the_pass_is_for() -> None:
    world = World()
    await world.invited()
    code = await world.code(ANN)
    thief, ann = Computer(world, 2), Computer(world, 1)
    thief.public_key = ann.public_key
    reply = await thief.redeem(code)
    assert (reply.status, reply.code) == (401, "signature_wrong")
    assert (await ann.redeem(code)).status == 200


@trial
async def test_a_new_computer_ends_the_old_pass_and_the_balance_goes_on() -> None:
    world = World()
    old = await world.person()
    await old.say()
    spent = world.spent()
    new = Computer(world, 2)
    standing = (await new.redeem(await world.code(ANN))).json()
    assert standing["left_micro"] == 5_000_000 - spent and len(standing["grants"]) == 1
    assert (await old.say()).code == "pass_unknown" and (await new.say()).status == 200


@trial
async def test_a_pass_given_back_is_worth_nothing_and_the_balance_stays() -> None:
    world = World()
    ann = await world.person()
    await ann.say()
    assert (await ann.get("DELETE", "/v1/pass")).status == 204
    assert (await ann.get("GET", "/v1/pass")).code == "pass_unknown"
    assert world.store.docs["passes"] == {} and world.spent() > 0
    assert (await Computer(world, 2).redeem(await world.code(ANN))).json()["left_micro"] < 5_000_000


# -- the signature ---------------------------------------------------------------------------------------


@trial
async def test_a_copied_pass_alone_is_worth_nothing() -> None:
    world = World()
    ann = await world.person()
    thief = Computer(world, 2)
    thief.held = ann.held
    assert (await thief.say()).code == "signature_wrong"
    for name in ("athena-time", "athena-once", "athena-signature"):
        headers = ann.headers("GET", "/v1/pass")
        del headers[name]
        assert (await ask(world.app, "GET", "/v1/pass", headers)).code == "signature_wrong"
    assert world.anthropic.asked == []


@trial
async def test_a_signature_is_for_one_method_one_path_and_one_body() -> None:
    world = World()
    ann = await world.person()
    raw = json.dumps(message()).encode()
    headers = ann.headers("POST", "/v1/messages", raw)
    assert (await ask(world.app, "POST", "/v1/messages", headers, raw + b" ")).code == "signature_wrong"
    assert (await ask(world.app, "POST", "/v1/plan", headers, raw)).code == "signature_wrong"
    headers = ann.headers("GET", "/v1/pass")
    assert (await ask(world.app, "DELETE", "/v1/pass", headers)).code == "signature_wrong"
    assert (await ann.say(raw)).status == 200


@trial
async def test_the_same_signed_call_twice_and_the_second_is_refused() -> None:
    world = World()
    ann = await world.person()
    raw = json.dumps(message()).encode()
    headers = ann.headers("POST", "/v1/messages", raw)
    replies: list[Any] = []

    async def one() -> None:
        replies.append(await ask(world.app, "POST", "/v1/messages", headers, raw))

    async with anyio.create_task_group() as tasks:
        for _ in range(3):
            tasks.start_soon(one)
    assert sorted(r.code for r in replies) == ["", "signature_wrong", "signature_wrong"]
    assert len(world.anthropic.asked) == 1


@trial
async def test_a_call_cannot_come_again_as_long_as_its_time_holds() -> None:
    """Signed by a clock five minutes ahead, a call would be taken for ten: so long it is remembered."""
    world = World()
    ann = await world.person()
    for ahead, wrong in ((-301, True), (301, True), (-300, False)):
        headers = ann.headers("GET", "/v1/pass", at=world.time + ahead)
        assert ((await ask(world.app, "GET", "/v1/pass", headers)).code == "signature_wrong") is wrong
    headers = ann.headers("GET", "/v1/pass", at=world.time + 300)
    assert (await ask(world.app, "GET", "/v1/pass", headers)).status == 200
    for _ in range(12):
        assert (await ask(world.app, "GET", "/v1/pass", headers)).code == "signature_wrong"
        world.time += 60
    for said in ("2026-12-30T12:00:00", "2026-12-30 12:00:00Z", "now", "2026-13-30T12:00:00Z"):
        headers = {**ann.headers("GET", "/v1/pass"), "athena-time": said}
        assert (await ask(world.app, "GET", "/v1/pass", headers)).code == "signature_wrong"


# -- stopped and erased ----------------------------------------------------------------------------------


@trial
async def test_a_stopped_person_is_told_and_comes_back_as_they_were() -> None:
    world = World()
    ann = await world.person()
    world.owner(f"stop {ANN}")
    assert (await ann.say()).code == "stopped" and (await ann.standing())["state"] == "stopped"
    assert (await world.site("POST", "/v1/codes", ANN, {})).code == "stopped"
    world.owner(f"start {ANN}")
    assert (await ann.say()).status == 200 and world.entry()["state"] == "active"


@trial
async def test_an_erased_person_leaves_a_fingerprint_and_cannot_begin_again() -> None:
    world = World()
    ann, bob = await world.person(), await world.person(BOB, 2)
    await world.site("POST", "/v1/list", ANN, {"note": "x"})
    await ann.say()
    await bob.say()
    spent = world.account()["days"]["2026-12-30"]["spent"]
    go = anyio.Event()
    world.anthropic.next = [streamed(go.wait, b"")]
    async with anyio.create_task_group() as tasks:
        tasks.start_soon(ann.say)
        while len(world.anthropic.asked) < 3:
            await anyio.sleep(0.01)
        assert (await world.site("DELETE", "/v1/me", ANN)).status == 204
        go.set()
    kept = json.dumps({k: v for k, v in world.store.docs.items() if k != "once"})
    assert ANN not in kept and f"number of {ANN}" not in kept and BOB in kept
    assert kept.count(world.id_of()) == 1 and world.store.docs["erased"] == {
        world.id_of(): {"on": "2026-12-30"}
    }
    today = world.account()["days"]["2026-12-30"]
    assert today["held"] == 0 and today["spent"] > spent  # the call that ran is spent, on our account
    assert [r.method for r in world.anthropic.profiles] == ["POST", "POST", "DELETE"]
    assert (await ann.say()).code == "pass_unknown"
    for method, path in (("GET", "/v1/list"), ("POST", "/v1/list")):
        assert (await world.site(method, path, ANN, {})).code == "stopped"
    assert (await world.site("POST", "/v1/codes", ANN, {})).code == "not_invited"
    assert (await world.site("DELETE", "/v1/me", ANN)).status == 204
    assert (await bob.say()).status == 200


@trial
async def test_who_only_waited_leaves_nothing() -> None:
    world = World()
    await world.site("POST", "/v1/list", ANN, {"note": "x"})
    assert (await world.site("DELETE", "/v1/me", ANN)).status == 204
    assert not world.store.docs["people"] and "erased" not in world.store.docs
    assert (await world.site("POST", "/v1/list", ANN, {})).status == 200


# -- the edges -------------------------------------------------------------------------------------------


@trial
async def test_without_a_payment_service_there_is_no_monthly_plan() -> None:
    world = World()
    ann = await world.person()
    reply = await ann.get("POST", "/v1/plan")
    assert (reply.status, reply.code) == (409, "no_plan")
    assert (await ask(world.app, "POST", "/v1/plan")).code == "pass_unknown"
    world.gate.payments = None
    assert (await ask(world.app, "POST", "/v1/paid", body=b"{}")).code == "not_found"
    assert (await ask(world.app, "GET", "/health")).json() == {"ok": True}
    assert (await ask(world.app, "GET", "/v1/messages")).code == "not_found"
    assert (await ask(world.app, "GET", "/nothing")).code == "not_found"


@trial
async def test_a_body_that_is_too_large_is_not_read_to_its_end() -> None:
    world = World()
    ann = await world.person()
    raw = b" " * 2_000_001
    assert (await ann.say(raw)).code == "not_allowed"
    small = b'{"code": "' + b"x" * 9_000 + b'"}'
    assert (await ask(world.app, "POST", "/v1/passes", body=small)).code == "not_allowed"
    headers = ann.headers("POST", "/v1/messages", b"x") | {"content-encoding": "gzip"}
    assert (await ask(world.app, "POST", "/v1/messages", headers, b"x")).code == "not_allowed"


@trial
async def test_only_the_website_may_call_from_a_browser() -> None:
    world = World()
    asks = {"access-control-request-method": "POST", "access-control-request-headers": "authorization"}
    ours = await ask(world.app, "OPTIONS", PATHS["list"], {"origin": SITE, **asks})
    assert ours.status == 200 and ours.headers["access-control-allow-origin"] == SITE
    other = await ask(world.app, "OPTIONS", PATHS["list"], {"origin": "https://other.example", **asks})
    assert "access-control-allow-origin" not in other.headers


def test_every_refusal_has_a_status_and_words() -> None:
    assert set(SAID) == set(STATUS)


@trial
async def test_the_gateway_on_one_computer_can_be_tried_from_the_code_to_the_answer() -> None:
    local = Local(gift="0.05", pause_s=0.0)
    world = World()
    world.app, world.time = local.app, time.time()
    computer = Computer(world)
    code = local.command("code")[0].split()[1]
    given = await computer.redeem(code)
    assert given.status == 200 and given.json()["left_micro"] == 50_000
    raw = json.dumps(message()).encode()
    reply = await computer.say(raw)
    assert b"simulated" in reply.body and reply.body.endswith(b'{"type": "message_stop"}\n\n')
    assert b"simulated" in (await computer.say(message() | {"stream": False})).body
    assert 0 < (await computer.standing())["left_micro"] < 50_000
    local.command("stop-account trial")
    assert (await computer.say(raw)).code == "paused"
    with pytest.raises(admin.Wrong):
        local.command("nonsense")


# -- Google's sign-in ------------------------------------------------------------------------------------

# A key pair made for this test alone; it signs nothing anywhere else.
PROJECT = "athena-trial"


def _prime(start: int) -> int:
    """The next number that passes Fermat's test to a few bases: enough for a key of a test."""
    n = start | 1
    while any(pow(b, n - 1, n) != 1 for b in (2, 3, 5)):
        n += 2
    return n


@pytest.fixture(scope="module")
def pair() -> tuple[int, int]:
    p, q = _prime(3 << 1022), _prime((3 << 1022) + (1 << 900))
    return p * q, pow(65_537, -1, (p - 1) * (q - 1))


def token(pair: tuple[int, int], *, kid: str = "k1", alg: str = "RS256", **changes: Any) -> str:
    modulus, private = pair
    claims: dict[str, Any] = {
        "aud": PROJECT,
        "iss": f"https://securetoken.google.com/{PROJECT}",
        "sub": "firebase-1",
        "iat": int(NOON) - 10,
        "auth_time": int(NOON) - 10,
        "exp": int(NOON) + 3_600,
        "email": "Ann@Example.com",
        "email_verified": True,
        "firebase": {"sign_in_provider": "google.com", "identities": {"google.com": ["1099"]}},
    } | changes
    claims = {k: v for k, v in claims.items() if v is not None}
    head, body = (passes.b64(json.dumps(part).encode()) for part in ({"alg": alg, "kid": kid}, claims))
    digest = google._SHA256 + hashlib.sha256(f"{head}.{body}".encode()).digest()
    whole = b"\0\1" + b"\xff" * (256 - len(digest) - 3) + b"\0" + digest
    signature = pow(int.from_bytes(whole, "big"), private, modulus).to_bytes(256, "big")
    return f"{head}.{body}.{passes.b64(signature)}"


class Certs:
    def __init__(self, pair: tuple[int, int]) -> None:
        self.modulus, self.asked, self.works, self.time = pair[0], 0, True, NOON
        self.google = GoogleSignIn(
            PROJECT, httpx.AsyncClient(transport=httpx.MockTransport(self.answer)), lambda: self.time
        )

    def answer(self, request: httpx.Request) -> httpx.Response:
        assert str(request.url) == google.CERTS
        self.asked += 1
        key = {"kid": "k1", "kty": "RSA", "n": passes.b64(self.modulus.to_bytes(256, "big")), "e": "AQAB"}
        head = {"cache-control": "public, max-age=1000"}
        return httpx.Response(200 if self.works else 503, json={"keys": [key]}, headers=head)

    async def refused(self, text: str) -> str:
        with pytest.raises(Refuse) as refused:
            await self.google.person(text)
        return str(refused.value.code)


def test_a_google_account_is_known_by_its_own_number(pair: tuple[int, int]) -> None:
    @trial
    async def case() -> None:
        certs = Certs(pair)
        assert await certs.google.person(token(pair)) == Person("1099", ANN)
        assert await certs.google.person(token(pair, sub="made-again")) == Person("1099", ANN)
        assert certs.asked == 1

    case()


BAD: dict[str, dict[str, Any]] = {
    "another project": {"aud": "other"},
    "another issuer": {"iss": "https://securetoken.google.com/other"},
    "over": {"exp": int(NOON) - 61},
    "from later": {"iat": int(NOON) + 61},
    "signed in later": {"auth_time": int(NOON) + 61},
    "no subject": {"sub": ""},
    "an address nobody checked": {"email_verified": False},
    "checked in words": {"email_verified": "true"},
    "no address": {"email": None},
    "another way in": {"firebase": {"sign_in_provider": "password", "identities": {"email": [ANN]}}},
    "no number": {"firebase": {"sign_in_provider": "google.com", "identities": {}}},
    "no signature's kind": {"alg": "none"},
    "another kind": {"alg": "HS256"},
    "an unknown key": {"kid": "k2"},
}


@pytest.mark.parametrize("changes", BAD.values(), ids=BAD)
def test_a_token_that_does_not_hold_signs_nobody_in(changes: dict[str, Any], pair: tuple[int, int]) -> None:
    @trial
    async def case() -> None:
        assert await Certs(pair).refused(token(pair, **changes)) == "sign_in"

    case()


def test_a_token_changed_or_signed_by_another_signs_nobody_in(pair: tuple[int, int]) -> None:
    @trial
    async def case() -> None:
        certs = Certs(pair)
        head, body, signature = token(pair).split(".")
        other = token(pair, email=BOB).split(".")[1]
        for text in (
            f"{head}.{other}.{signature}",
            f"{head}.{body}.",
            f"{head}.{body}.{passes.b64(bytes(256))}",
            f"{head}.{body}.{passes.b64((1).to_bytes(256, 'big'))}",
            f"{head}.{body}",
            "",
            "a.b.c",
            "x" * 10_000,
        ):
            assert await certs.refused(text) == "sign_in"

    case()


#: Made with OpenSSL, which answered "Verified OK" to `good` and an error to every other one.
OPENSSL = json.loads((Path(__file__).parent / "trial_rsa.json").read_text("utf-8"))


@pytest.mark.parametrize(
    "name",
    [
        "good",
        "sha1",  # another digest, named as what it is
        "sha512",
        "pss",  # another padding
        "bare",  # the digest without the name of its kind
        "forged",  # short padding, and rubbish behind the digest (Bleichenbacher, 2006)
        "type2",  # the padding of an encryption
        "nonull",  # the name of the digest in a writing the standard does not have
    ],
)
def test_the_signature_check_agrees_with_openssl(name: str) -> None:
    modulus, signature = int(OPENSSL["modulus"], 16), bytes.fromhex(OPENSSL[name])
    assert google.signed_by(modulus, 65_537, b"athena.trial", signature) is (name == "good")
    assert not google.signed_by(modulus, 65_537, b"athena.trial ", signature)
    grown = (int.from_bytes(signature, "big") + modulus).to_bytes(257, "big")
    assert not google.signed_by(modulus, 65_537, b"athena.trial", grown)
    assert not google.signed_by(modulus, 65_537, b"athena.trial", signature[:-1])


def test_a_signature_is_a_number_below_the_modulus(pair: tuple[int, int]) -> None:
    """The same signature with the modulus added opens to the same thing; one writing of it counts."""
    modulus, private = pair
    for n in itertools.count():
        said = f"message {n}".encode()
        digest = google._SHA256 + hashlib.sha256(said).digest()
        whole = b"\0\1" + b"\xff" * (256 - len(digest) - 3) + b"\0" + digest
        number = pow(int.from_bytes(whole, "big"), private, modulus)
        if number + modulus < 1 << 2048:
            break
    assert google.signed_by(modulus, 65_537, said, number.to_bytes(256, "big"))
    assert not google.signed_by(modulus, 65_537, said, (number + modulus).to_bytes(256, "big"))


def test_googles_keys_are_kept_as_long_as_it_says_and_asked_for_sparingly(pair: tuple[int, int]) -> None:
    @trial
    async def case() -> None:
        certs = Certs(pair)
        for _ in range(5):
            assert await certs.refused(token(pair, kid="unknown")) == "sign_in"
        assert certs.asked == 1
        certs.time += 999
        await certs.google.person(token(pair))
        assert certs.asked == 1
        certs.works = False
        certs.time += 1
        assert await certs.refused(token(pair)) == "paused"  # an old key may be one Google took back
        certs.works = True
        await certs.google.person(token(pair))

    case()


# -- secrets ---------------------------------------------------------------------------------------------


def test_a_secret_shows_itself_to_nobody() -> None:
    held = Secret("sk-ant-1")
    assert "sk-ant" not in f"{held} {held!r} {[held]} {vars(type(held)).keys()}"
    with pytest.raises(TypeError):
        json.dumps(held)
    assert held == Secret("sk-ant-1") != Secret("sk-ant-2") and held.open() == "sk-ant-1"


@trial
async def test_secrets_come_by_name_and_a_missing_one_says_only_its_name() -> None:
    assert (await EnvSecrets({"a": " x "}).get("a")).open() == "x"
    with pytest.raises(SecretMissing, match=r"^b$"):
        await EnvSecrets({}).get("b")
    asked: list[httpx.Request] = []
    clock = [0.0]

    def answer(request: httpx.Request) -> httpx.Response:
        asked.append(request)
        if request.url.host == "metadata.google.internal":
            assert request.headers["metadata-flavor"] == "Google"
            return httpx.Response(200, json={"access_token": "token-1"})
        if "/secrets/key-a/" not in request.url.path:
            return httpx.Response(404, json={"error": "token-1"})
        assert request.headers["authorization"] == "Bearer token-1"
        assert str(request.url) == secret.MANAGER.format(project="p", name="key-a")
        return httpx.Response(200, json={"payload": {"data": base64.b64encode(b"sk-1\n").decode()}})

    found = ManagerSecrets("p", httpx.AsyncClient(transport=httpx.MockTransport(answer)), lambda: clock[0])
    assert (await found.get("key-a")).open() == "sk-1" and (await found.get("key-a")).open() == "sk-1"
    assert len(asked) == 2
    await found.get("key-a", fresh=True)
    clock[0] += secret.KEPT_S
    await found.get("key-a")
    assert len(asked) == 6
    with pytest.raises(SecretMissing) as missing:
        await found.get("key-z")
    assert str(missing.value) == "key-z" and missing.value.__cause__ is None


# -- the owner's command ---------------------------------------------------------------------------------


@trial
async def test_the_owner_sees_who_waits_and_what_is_spent() -> None:
    world = World(accounts_=("a", "b"))
    ann = await world.person()
    await world.site("POST", "/v1/list", BOB, {"note": "for my garden"})
    await ann.say(message(model="claude-opus-5-6"))
    listed = "\n".join(world.owner("list"))
    assert "active   ann@example.com" in listed and "for my garden" in listed and "can be invited" in listed
    world.entry()["grants"][0]["spent"] = 1_234_567
    assert "$1.23" in world.owner("list")[0]
    world.account()["days"]["2026-12-30"]["spent"] = 2_500_000
    assert "today    $2.50" in world.owner("spend")[0] and "month since 2026-12-01" in world.owner("spend")[0]
    assert "of $100.00 left, renews 2027-01-01, 1 people, secret key-a" in world.owner("accounts")[0]


def test_the_owner_changes_a_number_within_its_range() -> None:
    world = World()
    world.owner("settings gift_micro=$2.50 at_once=2")
    assert world.store.docs["settings"]["now"] == {"gift_micro": 2_500_000, "at_once": 2}
    world.owner("pause")
    world.owner("settings at_once=4")  # what is the default again is not stored
    assert world.store.docs["settings"]["now"] == {"gift_micro": 2_500_000, "paused": True}
    for wrong in (
        "at_once=0",
        "at_once=x",
        "nothing=1",
        "call_s=890",
        "models=gpt-6",
        "paused=1",
        "gift_micro=$x",
    ):
        with pytest.raises(admin.Wrong):
            world.owner(f"settings {wrong}")
    assert world.store.docs["settings"]["now"] == {"gift_micro": 2_500_000, "paused": True}


def test_an_account_is_added_by_the_name_of_its_secret_and_never_by_the_key() -> None:
    world = World(accounts_=())
    for wrong in (
        "add x --secret sk-ant-api03-zzz --credit 100",
        "add x --secret key --credit 100 --renews 31",
        "add x --secret key --credit lots",
        "add X/Y --secret key --credit 100",
        "add x --credit 100",
        "invite nobody@example.com",
        "stop-account x",
        "nonsense",
    ):
        with pytest.raises(admin.Wrong) as said:
            world.owner(wrong)
        assert "zzz" not in str(said.value)
    assert "accounts" not in world.store.docs
