"""A swarm that answers a question (docs/concepts/swarms, Research), as the conductor's other `Way`. Its
agents bring claims, each with a page and the words on it; `claims` says which stand. What stands waits in the
swarm's row and becomes the project's records in the one transaction that ends the swarm, so a crash never
writes a finding twice, and a swarm that is dropped leaves none."""

from __future__ import annotations

import contextlib
import threading
from collections.abc import Callable, Iterator, Mapping, Sequence
from typing import TYPE_CHECKING, Any
from urllib.parse import urlsplit

from athena.calls import Called
from athena.codes import Said, said
from athena.contracts import Phrase, PieceKind, SwarmChapter, SwarmPiece
from athena.engine import Engine, EngineError
from athena.errors import ApiError
from athena.openwork import store as openwork
from athena.openwork.facts import cut
from athena.openwork.store import TITLE_MAX
from athena.swarm import claims, judge, questions, replan, row
from athena.swarm.claims import Claim
from athena.swarm.plan import Plan
from athena.swarm.store import Kept
from athena.web import reading_on

if TYPE_CHECKING:
    from athena.swarm.conductor import Conductor

#: Of one answer: how many claims that were not kept are named, each with why.
NAMED_MAX = 4


class Research:
    """See the module. It has no state: everything is in the swarm's row, which the conductor keeps."""

    kinds: tuple[PieceKind, ...] = ("look_up",)

    def __init__(self, conductor: Conductor) -> None:
        self._at = conductor

    # --- before the signature -------------------------------------------------------------------------

    def why_not(self, space_id: str, *, fresh: bool = False) -> Said | None:
        daemon = self._at._need()
        if daemon.spaces.phase(space_id) == "closed":
            return said("swarms.closed")
        if daemon.settings.local_only():
            return said("runs.local_only")
        if openwork.folder_of(daemon, space_id) is not None:  # it got one since the plan was drafted
            return said("swarms.no_research")
        if not reading_on(daemon):
            return said("search.reading_off")
        return self._at.able(fresh=fresh)

    def asked(self, space_id: str, body: Mapping[str, Any]) -> tuple[str, str, dict[str, Any]]:
        question = body.get("question")
        if question is None:
            raise ApiError("bad_request", said("runs.not_adopted"))
        words = question.strip() if isinstance(question, str) else ""
        if not words or len(words) > questions.QUESTION_MAX:
            raise ApiError("bad_request", said("swarms.question_words", high=questions.QUESTION_MAX))
        return "", cut(words, TITLE_MAX), {"asked": words}

    def drafted(self, kept: Kept, engine: Engine, spent: Callable[[Called], None]) -> tuple[Plan, list[str]]:
        question = kept.place["asked"]
        if engine.simulated:
            return questions.by_rule(question), []
        most = self._at._number("swarm_attempts_max")
        return questions.by_engine(self._at._need(), engine, kept.space_id, question, most, spent), []

    def faults(
        self, pieces: Sequence[SwarmPiece], chapters: Sequence[SwarmChapter], attempts_max: int
    ) -> list[Said]:
        return questions.faults(pieces, chapters, attempts_max)

    @contextlib.contextmanager
    def ground(self, kept: Kept) -> Iterator[dict[str, Any]]:
        yield {"repo": "", "head": ""}  # nothing is built, so nothing moves on

    def takes(self, kept: Kept) -> dict[str, Any]:
        return {"asked": kept.place["asked"]}

    # --- while it goes --------------------------------------------------------------------------------

    def opened(self, kept: Kept) -> None:
        pass

    def settle_piece(self, kept: Kept, piece: SwarmPiece, stop: threading.Event) -> None:
        """Each answer is looked at by itself. What stands of all that are accepted goes in together."""
        seen: list[row.Seen] = []
        good: list[list[Claim]] = []
        unkept: dict[str, Said] = {}
        for one in (t for t in piece["tries"] if row.to_judge(kept, t)):
            its = row.Seen(one["id"])
            carried, refused = self._look(kept, piece, its, stop)
            seen.append(its)
            if its.why is None:
                good.append(carried)
                if refused:
                    unkept[its.id] = _named(refused)
        with self._at._change(kept.id) as now:
            mine = row.goes_on(self._at._goes(now), kept, piece["id"])
            row.write_down(now, seen)
            if not good:
                row.went_wrong(now, piece["id"], seen)
                return
            for its in seen:
                found = now.found(its.id)
                assert found is not None
                if its.why is None:
                    found[1]["joined"] = True
                if (why := unkept.get(its.id)) is not None:
                    found[1]["reason"], found[1]["reason_code"] = why.text, why.code
            mine["status"] = "joined"
            row.too_late(now, mine)
            about = now.about(mine["id"])
            about.pop("remarks", None)
            about["claims"] = claims.kept(claims.united(good))
            now.place["joins"].append({"piece": mine["id"], "chapter": mine["chapter"]})
            row.unchecked(now, mine["chapter"])

    def _look(
        self, kept: Kept, piece: SwarmPiece, its: row.Seen, stop: threading.Event
    ) -> tuple[list[Claim], list[Said]]:
        """What one answer is worth, by the rule first and then by the other reader; and what is not kept."""
        outcome = kept.held[its.id]["outcome"]
        found = claims.read(outcome.get("answer", ""))
        if not found:
            its.why = row.said_of(outcome) or said("swarms.claim.none")
            return [], []
        stands, refused = claims.look(self._at._need(), kept.space_id, found, stop)
        if not stands:
            its.why = _named(refused)
            return [], refused
        its.review, carried = claims.review(self._at.asking(kept), kept.place["asked"], piece, stands)
        refused += [
            said("swarms.claim.not_carried", claim=s.claim.claim) for s in stands if s.claim not in carried
        ]
        if its.review["verdict"] != "accept":
            again = its.review["verdict"] == "again"
            its.why = said("swarms.try.sent_back" if again else "swarms.try.unsure")
            if refused:
                its.why = row.both(its.why, _named(refused))
        return carried, refused

    def think_over(self, kept: Kept, piece: SwarmPiece) -> None:
        found = replan.ask(self._at.asking(kept), kept, piece, "", questions.STUCK)
        most = self._at._number("swarm_attempts_max")
        with self._at._change(kept.id) as now:
            mine = row.goes_on(self._at._goes(now), kept, piece["id"])
            if found.do not in ("split", "add"):
                row.change_plan(now, mine, found, most)
            elif not self._narrower(now, mine, found, most):
                row.change_plan(now, mine, replan.Change("ask", found.why), most)

    @staticmethod
    def _narrower(kept: Kept, piece: SwarmPiece, found: replan.Change, most: int) -> bool:
        """Narrower questions in a question's place; False when they would be no plan, or no try is left."""
        left = kept.body["limits"]["tries_max"] - kept.used()["tries"]
        if not 1 <= len(found.parts) <= min(replan.PARTS_MAX, left):
            return False
        new = [
            questions.asks(str(p.get("title") or ""), str(p.get("done_when") or ""), piece["chapter"])
            for p in found.parts
        ]
        at = kept.pieces.index(piece)
        pieces = [*kept.pieces[: at + 1], *new, *kept.pieces[at + 1 :]]
        stay = [p for p in pieces if p["status"] != "dropped" and p is not piece]
        if questions.faults(stay, kept.body["chapters"], most, signed=True):
            return False
        kept.body["pieces"] = pieces
        for one in new:  # what comes of them is not cut once more: then the person is asked
            kept.about(one["id"])["thought"] = True
        kept.about(piece["id"]).pop("think", None)
        row.drop(kept, piece["id"], said("swarms.piece.narrower"))
        row.decide(kept, "split", piece["id"], found.why)
        return True

    # --- chapters -------------------------------------------------------------------------------------

    def settle_chapter(self, kept: Kept, chapter: str, stop: threading.Event) -> None:
        """What a chapter found, told in a few sentences. Written once for the same claims."""
        found = _found(kept, chapter)
        told = kept.place.get("told", {}).get(chapter)
        if not found:
            told = None
        elif told is None or told["from"] != claims.kept(found):
            told = {"from": claims.kept(found), "what": self._tell(kept, chapter, found, stop)}
        with self._at._change(kept.id) as now:
            self._at._goes(now)
            if _found(now, chapter) != found:
                raise row.Moved
            if told is not None:
                now.place.setdefault("told", {})[chapter] = told
            now.place["checked"][chapter] = {"ok": told is not None}

    def _tell(self, kept: Kept, chapter: str, found: Sequence[Claim], stop: threading.Event) -> str:
        """By a model while the signed tokens last. At the end, with none or without an engine, the claims
        stand for themselves: what was found is handed over whoever tells it."""
        used = kept.used()
        if used["tokens"] + used["held"] >= kept.body["limits"]["tokens_max"]:
            return claims.listing(found)
        title = next(c["title"] for c in kept.body["chapters"] if c["id"] == chapter)
        try:
            return claims.tell(self._at.asking(kept), kept.place["asked"], title, found)
        except (EngineError, judge.Unable):
            if stop.is_set() or kept.status != "finishing":
                raise
            return claims.listing(found)

    def hand_over(self, kept: Kept, stop: threading.Event) -> bool:
        """The findings, their chapters and the swarm's end are written in one transaction, or none is."""
        with_some = [c["id"] for c in kept.body["chapters"] if _found(kept, c["id"])]
        if (due := next((c for c in with_some if c not in kept.place["checked"]), None)) is not None:
            self.settle_chapter(kept, due, stop)
            return True
        daemon = self._at._need()
        with daemon.records.batch(), self._at._change(kept.id) as now:
            if self._at._goes(now).status != "finishing":
                raise row.Moved
            if not with_some:
                row.over_empty(now, said("swarms.over.no_answer"))
            else:
                for chapter in now.body["chapters"]:
                    if chapter["id"] in with_some:
                        chapter["what"] = now.place["told"][chapter["id"]]["what"]
                        ids = [self._keep(kept.space_id, one) for one in _found(now, chapter["id"])]
                        chapter["findings"] = list(dict.fromkeys(ids))
                why = row.said_of(now.place["over"] or {})
                if left := [c["title"] for c in now.body["chapters"] if c["id"] not in with_some]:
                    more = said("swarms.over.unanswered", names=left)
                    why = more if why is None else row.both(why, more)
                kinds = daemon.records.kinds(kept.space_id)
                if "finding" not in kinds:
                    daemon.records.set_kinds(kept.space_id, {"kinds": [*kinds, "finding"]})
                row.over(now, "handed_over", why)
        self._at._forget(kept.id)
        openwork.announce(daemon, kept.space_id)
        return True

    def _keep(self, space_id: str, one: Claim) -> str:
        """The record of a claim: the one that is there already, else a new one from that site, which the
        person can take out or forget with everything else that came from it."""
        records, body = self._at._need().records, claims.body(one)
        key, _ = records.prepare(space_id, "finding", body)
        if there := records.latest(space_id, "finding", key):
            return there[0]["id"]
        at = urlsplit(one.url)
        put = records.put(
            space_id, "finding", body, "athena", {"kind": "site", "ref": f"{at.scheme}://{at.netloc}"}
        )
        return put["id"]

    def let_go(self, kept: Kept) -> None:
        pass  # no goal of the roadmap waited for it

    def drop(self, kept: Kept) -> None:
        pass  # what it found was in its row alone


def _found(kept: Kept, chapter: str) -> list[Claim]:
    """What stands in a chapter, a claim of two questions once."""
    pieces = [p for p in kept.pieces if p["chapter"] == chapter and p["status"] == "joined"]
    return claims.united(claims.again(kept.about(p["id"]).get("claims", [])) for p in pieces)


def _named(refused: Sequence[Said]) -> Said:
    """Which claims are not kept and why, the first few by name."""
    shown: list[str | Phrase] = [one.code for one in refused[:NAMED_MAX]]
    if (more := len(refused) - NAMED_MAX) > 0:
        shown.append(said("swarms.claim.more", n=more).code)
    return said("common.sentences", sentences=shown)
