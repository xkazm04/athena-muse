"""What a connected app may do with whole projects (ADR 0231): add one from its folder, read and change how
it is worked, keep its plan, and have it on another computer of the person's too.

The person allows it once, on the link's card, which names each of these in words. From then on nothing here
files a card, so each change writes a receipt that says which app made it. Every rule the window's routes
keep holds here as well, because the same functions are called: what no sandbox holds, what no test checks and
what another computer works on is refused in the same words. Nothing here signs a card."""

from __future__ import annotations

from contextlib import suppress
from typing import TYPE_CHECKING, Any, cast

from athena.buildup import adopt
from athena.contracts import BRIEF_MAX, Roadmap, SecondReader
from athena.errors import ApiError
from athena.keys import KeyStore
from athena.links import offer
from athena.links.store import Held, plain
from athena.openwork import allowed, facts, reader
from athena.openwork import store as roadmaps
from athena.replay import hold
from athena.runs.agents import default_agents
from athena.runs.service import run_model
from athena.usage.tools import value_words

if TYPE_CHECKING:
    from athena.app import Daemon

EVERY = (
    "The person connected this app for certain projects. Only an app connected for every project can do this"
)
BEGUN = (
    "The person began to set this folder up in Athena's window. They finish that there, or discard it, and "
    "then it can be added"
)
#: `sandbox` as an app says it: containment, and the two consents beside it.
SANDBOX: dict[str, dict[str, Any]] = {
    "always": {"containment": "sandbox", "open_agents": False, "unsandboxed_agreed": False},
    "where_possible": {"containment": "sandbox", "open_agents": True, "unsandboxed_agreed": False},
    "never": {"containment": "none", "open_agents": False, "unsandboxed_agreed": True},
}
#: The runs an app is told of.
RUNS_SHOWN = 6
#: What is passed on to the plan as it is, by the app's name for it.
_AS_IT_IS = {
    "agents": "agents",
    "checks": "checks",
    "setup": "setup",
    "own_tests": "own_tests",
    "night": "autonomy",
    "further_goals": "refills",
    "mends": "mends",
    "may_run": "may_run",
}


def every(link: Held) -> None:
    if link.space_ids is not None:
        raise ApiError("bad_request", EVERY)


def receipt(daemon: Daemon, link: Held, space_id: str, action: str, target: str, summary: str) -> None:
    daemon.receipts.write(
        space_id=space_id,
        actor=f"agent:{link.label}",
        action=action,
        target=target,
        summary=summary,
        outcome="ok",
        lease_id=link.id,
    )


# --- how one stands ----------------------------------------------------------------------------------


def _sandbox_of(road: Roadmap) -> str:
    if road["containment"] == "none":
        return "never" if road["unsandboxed_agreed"] else "never_and_not_agreed"
    return "where_possible" if road.get("open_agents") else "always"


def _runs(daemon: Daemon, space_id: str, titles: dict[str, str]) -> list[dict[str, Any]]:
    """The last runs, the newest first: what each came to, and why one waits or failed."""
    out = []
    for run in daemon.runs.view(space_id)["runs"][:RUNS_SHOWN]:
        one: dict[str, Any] = {
            "id": run["id"],
            "goal": run.get("title") or titles.get(run["goal"], ""),
            "agent": run["agent"],
            "status": run["status"],
            "started": run["started"],
        }
        for key in ("ended", "reading", "objections", "held_together", "needs_you"):
            if key in run:
                one[key] = cast("dict[str, Any]", run)[key]
        if why := run.get("waits") or run.get("reason"):
            one["why"] = why
        if failed := [c["command"] for c in run["checks"] if not c["ok"]]:
            one["checks_failed"] = failed
        out.append(one)
    return out


def _model(daemon: Daemon, space_id: str, road: Roadmap) -> str:
    """The model its first agent works with; "" when there is none."""
    return run_model(daemon, road["agents"][0], space_id) if road["agents"] else ""


def _use_model(daemon: Daemon, space_id: str, model: str) -> None:
    """The first agent is the project's engine too, with this model (ADR 0032 as amended). In the caller's
    transaction, after its agents."""
    agents = roadmaps.roadmap(daemon, space_id)["agents"]
    if not agents:
        raise ApiError("bad_request", "Name the agents that model is for")
    if (why := hold.reason(daemon, KeyStore(daemon.data_dir), space_id, (agents[0], model))) is not None:
        raise ApiError("switch_held", why)
    daemon.spaces.set_engine(space_id, agents[0], model)


def shown(daemon: Daemon, space_id: str) -> dict[str, Any]:
    """A project as an app reads it: how it is worked, what goes in by itself, its plan, its computers."""
    space, road = daemon.spaces.get(space_id), roadmaps.roadmap(daemon, space_id)
    puts = daemon.runs.putting.view(space_id)
    finished: dict[str, Any] = {"way": "waits"}
    if (given := puts.get("given")) is not None:
        finished = {
            "way": "goes_in_and_sent" if given["push"] else "goes_in",
            "branch": given["branch"],
            "without_sandbox_too": bool(given.get("open")),
        }
        if "remote" in given:
            finished["sent_to"] = given["remote"]
    if "reason" in puts:
        finished["stands_in_the_way"] = puts["reason"]
    out: dict[str, Any] = {
        "id": space_id,
        "name": space["name"],
        "purpose": space["brief"],
        "folder": road.get("folder"),
        "settings": {
            "agents": road["agents"],
            "model": _model(daemon, space_id, road),
            "sandbox": _sandbox_of(road),
            "setup": road["setup"],
            "checks": road["checks"],
            "may_run": [dict(one) for one in road.get("may_run", [])],
            "second_reader": road.get("second_reader"),
            "own_tests": bool(road.get("own_tests")),
            "night": road["autonomy"],
            "further_goals": bool(road.get("refills")),
            "mends": bool(road.get("mends")),
            "finished_work": finished,
        },
        "priorities": [dict(p) for p in road["priorities"]],
        "goals": [dict(g) for g in road["goals"] if g["status"] != "done"],
        "runs": _runs(daemon, space_id, {g["id"]: g["title"] for g in road["goals"]}),
        "goals_done": sum(g["status"] == "done" for g in road["goals"]),
    }
    with suppress(ApiError):  # this computer reaches no other one
        both = daemon.both.view(space_id)
        out["computers"] = [{"name": d["name"], "state": d["state"]} for d in both["devices"]]
        if "charge_name" in both:
            out["in_charge"] = both["charge_name"]
        if both.get("folder_missing"):
            out["folder_missing_here"] = True
    return out


def _reader(named: SecondReader | None) -> str:
    if named is None:
        return "nobody named"
    return named["agent"] + (f" on {named['model']}" if "model" in named else "")


def _may_run(listed: list[Any]) -> str:
    return "; ".join(one["command"] + allowed.how(one) for one in listed) or "nothing"


def _words(p: dict[str, Any]) -> str:
    s, done = p["settings"], p["settings"]["finished_work"]
    way = {
        "waits": "waits for the person's signature",
        "goes_in": f"goes into {done.get('branch')} by itself",
        "goes_in_and_sent": f"goes into {done.get('branch')} by itself and is sent to {done.get('sent_to')}",
    }[done["way"]]
    if "without_sandbox_too" in done:
        way += ", work done without a sandbox too" if done["without_sandbox_too"] else ""
    box = {
        "always": "always in a sandbox",
        "where_possible": "in a sandbox where the agent has one, without one otherwise",
        "never": "without a sandbox",
        "never_and_not_agreed": "nothing runs: without a sandbox, and nobody has agreed to that",
    }[s["sandbox"]]
    lines = [
        f"{p['name']} ({p['id']})",
        f"Folder: {p['folder'] or 'none on this computer'}",
        f"Agents: {', '.join(s['agents']) or 'none'}{f', on {s["model"]}' if s['model'] else ''}; {box}",
        f"Setup: {'; '.join(s['setup']) or 'none'}",
        f"Checks: {'; '.join(s['checks']) or ('its own tests' if s['own_tests'] else 'none')}",
        f"Agents may run besides: {_may_run(s['may_run'])}",
        f"Read by a second one: {_reader(s['second_reader'])}",
        f"At night: {s['night']}. Further goals by herself: {'yes' if s['further_goals'] else 'no'}",
        f"Has what a second reader holds mended herself: {'yes' if s['mends'] else 'no'}",
        f"Finished work {way}.",
    ]
    if "stands_in_the_way" in done:
        lines.append(f"In the way of finished work going in: {done['stands_in_the_way']}")
    if p.get("computers"):
        lines.append("Also on: " + ", ".join(f"{c['name']} ({c['state']})" for c in p["computers"]))
    if "in_charge" in p:
        lines.append(f"In charge: {p['in_charge']}")
    for one in p["priorities"]:
        lines.append(f"Priority: {one['title']} ({one['id']})")
        lines += [
            f"  {g['status']}: {g['title']} ({g['id']})" for g in p["goals"] if g["priority"] == one["id"]
        ]
    lines.append(f"Goals done: {p['goals_done']}")
    for run in p["runs"]:
        more = [run["why"]] if "why" in run else []
        more += [f"the reader holds: {'; '.join(run['objections'])}"] if run.get("objections") else []
        more += [f"held against them as one: {run['held_together']}"] if run.get("held_together") else []
        lines.append(f"Run {run['status']}: {run['goal']}" + (f" ({' '.join(more)})" if more else ""))
    return "\n".join(lines)


def show(daemon: Daemon, space_id: str, lead: str = "") -> dict[str, Any]:
    found = shown(daemon, space_id)
    return offer.said("\n".join(x for x in (lead, _words(found)) if x), {"project": found})


# --- one from its folder -----------------------------------------------------------------------------


def _agents(installed: list[str], sandbox: str) -> list[str]:
    """Who works in it when nobody said: where a sandbox is asked for, those who have one."""
    boxed: list[str] = [
        i for i, agent in default_agents().items() if i in installed and agent.refusal(True) is None
    ]
    return boxed if sandbox == "always" and boxed else list(installed)


def add(daemon: Daemon, link: Held, args: dict[str, Any]) -> dict[str, Any]:
    """The project of a folder, ready to be worked. What the app leaves out is what the folder itself
    declares: the commands that check it, and what its lockfiles need installed."""
    every(link)
    root = adopt.folder(daemon, args["folder"])
    held, unfinished = adopt.unsigned(daemon, root)
    if unfinished is not None:
        raise ApiError("bad_request", BEGUN)
    repo = reader.read(root, adopt.limits(daemon))
    found = facts.derive(repo)
    how = {
        "agents": _agents(found["agents"], args.get("sandbox", "always")),
        "checks": [c["command"] for c in found["commands"]][: roadmaps.CHECKS_MAX],
        "setup": [c["command"] for c in found["setup"]][: roadmaps.CHECKS_MAX],
        "sandbox": "always",
        "night": "written",
        **{k: v for k, v in args.items() if k not in ("folder", "name", "purpose")},
    }
    purpose = args.get("purpose") or (found["purposes"][0]["text"] if found["purposes"] else "")
    with daemon.store.tx():
        space_id = held or adopt.project(daemon, args.get("name") or root.name, root)
        roadmaps.point_at(daemon, space_id, root)
        words = {"brief": purpose[:BRIEF_MAX]}
        if "name" in args:
            words["name"] = plain(args["name"])
        daemon.spaces.update(space_id, words)
        roadmaps.agree(daemon, space_id, {})
        roadmaps.change(daemon, space_id, _road(how))
        if "model" in how:
            _use_model(daemon, space_id, how["model"])
    name = daemon.spaces.get(space_id)["name"]
    receipt(daemon, link, space_id, "project_add", name, f"Added the project {name} from its folder")
    daemon.events.publish({"type": "space_changed", "space_id": space_id})
    trouble = _finished(daemon, space_id, how)
    goals = "It has no goals yet: project_plan adds them." if not shown(daemon, space_id)["goals"] else ""
    return show(daemon, space_id, " ".join(x for x in ("Added.", trouble, goals) if x))


# --- how it is worked --------------------------------------------------------------------------------


def _road(args: dict[str, Any]) -> dict[str, Any]:
    body = {its: args[ours] for ours, its in _AS_IT_IS.items() if ours in args}
    if "second_reader" in args:
        who, model = args["second_reader"], args.get("second_reader_model")
        body["second_reader"] = (
            None if who == "nobody" else {"agent": who} | ({"model": model} if model else {})
        )
    elif "second_reader_model" in args:
        raise ApiError("bad_request", "second_reader_model goes with second_reader")
    return {**body, **SANDBOX[args["sandbox"]]} if "sandbox" in args else body


def _finished(daemon: Daemon, space_id: str, args: dict[str, Any]) -> str:
    """Sets what finished work does. Answers why it could not, since the rest is saved by then."""
    if "finished_work" not in args:
        return ""
    putting = daemon.runs.putting
    if args["finished_work"] == "waits":
        putting.take_back(space_id)
        return ""
    now, push = putting.view(space_id), args["finished_work"] == "goes_in_and_sent"
    try:
        # A folder with no branch open has none to name; `give` says why.
        putting.give(
            space_id,
            now.get("branch", ""),
            push,
            now.get("remote") if push else None,
            args.get("finished_without_sandbox", False),
        )
    except ApiError as e:
        return f"The rest is saved, but finished work does not go in by itself: {e.reason}"
    return ""


def configure(daemon: Daemon, link: Held, space_id: str, args: dict[str, Any]) -> dict[str, Any]:
    given = {k: v for k, v in args.items() if k != "space_id"}
    if not given:
        raise ApiError("bad_request", "Say what to change")
    if "finished_without_sandbox" in given and given.get("finished_work", "waits") == "waits":
        raise ApiError("bad_request", "finished_without_sandbox goes with finished_work goes_in")
    daemon.spaces.ensure_open(space_id, "it cannot be changed")
    if "folder" in given:  # first: it is the one that is refused for what is on this computer
        daemon.both.point(space_id, given["folder"])
    with daemon.store.tx():
        words = {k: given[a] for a, k in (("name", "name"), ("purpose", "brief")) if a in given}
        if words:
            daemon.spaces.update(space_id, words)
        if body := _road(given):
            roadmaps.change(daemon, space_id, body)
        if "model" in given:
            _use_model(daemon, space_id, given["model"])
    if words or "model" in given:
        daemon.events.publish({"type": "space_changed", "space_id": space_id})
    trouble = _finished(daemon, space_id, given)
    if given.get("in_charge"):
        daemon.both.take_charge(space_id)
    name = daemon.spaces.get(space_id)["name"]
    changed = ", ".join(k.replace("_", " ") for k in given)
    if "may_run" in given:  # it widens what runs here with no sandbox: the receipt names it
        changed += (
            f". Agents may run besides the checks: {_may_run(shown(daemon, space_id)['settings']['may_run'])}"
        )
    receipt(daemon, link, space_id, "project_configure", name, f"Changed in {name}: {changed}")
    out = show(daemon, space_id, trouble or "Changed.")
    return {**out, "isError": bool(trouble)}


# --- its plan ----------------------------------------------------------------------------------------


def _merged(had: list[Any], given: list[dict[str, Any]], gone: set[str], first: list[str]) -> list[Any]:
    """The list with what was given changed in its place or added at the end, without what goes, and with
    `first` at the top."""
    changed = {one["id"]: one for one in given if one.get("id")}
    unknown = set(changed) - {one["id"] for one in had}
    if unknown:
        raise ApiError("unknown_ref", f"The plan has nothing with the id {sorted(unknown)[0][:40]}")
    out = [{**one, **changed.get(one["id"], {})} for one in had if one["id"] not in gone]
    out += [one for one in given if not one.get("id")]
    rank = {one: n for n, one in enumerate(first)}
    return sorted(out, key=lambda one: rank.get(one.get("id", ""), len(rank)))


def plan(daemon: Daemon, link: Held, space_id: str, args: dict[str, Any]) -> dict[str, Any]:
    """Adds, changes, orders and removes. What is not named stays, so two that keep one plan do not undo each
    other."""
    given = {k: v for k, v in args.items() if k != "space_id"}
    if not any(given.values()):
        raise ApiError("bad_request", "Say what to add, change, put first or remove")
    gone, first = set(given.get("remove", [])), list(given.get("first", []))
    with daemon.store.tx():
        road = roadmaps.roadmap(daemon, space_id)
        known = {one["id"] for one in (*road["priorities"], *road["goals"])}
        if strange := (gone | set(first)) - known:
            raise ApiError("unknown_ref", f"The plan has nothing with the id {sorted(strange)[0][:40]}")
        titles = {p["title"].casefold() for p in road["priorities"]}
        new = [
            p
            for p in given.get("priorities", [])
            if p.get("id") or " ".join(p["title"].split()).casefold() not in titles
        ]
        # The priorities first, so that a new goal can name a new one by its title.
        listed = _merged(road["priorities"], new, set(), first)
        road = roadmaps.change(daemon, space_id, {"priorities": listed})
        homeless = {g["id"] for g in road["goals"] if g["priority"] in gone}  # these go with their priority
        goals = _merged(road["goals"], given.get("goals", []), gone | homeless, first)
        ids = {p["title"].casefold(): p["id"] for p in road["priorities"] if p["id"] not in gone}
        for goal in goals:
            goal["status"] = goal.get("status") or "queued"
            named = " ".join(str(goal.get("priority", "")).split())
            if named not in ids.values():
                if (there := ids.get(named.casefold())) is None:
                    raise ApiError("bad_request", "Each new goal names its priority, by id or by title")
                goal["priority"] = there
        left = [p for p in road["priorities"] if p["id"] not in gone]
        roadmaps.change(daemon, space_id, {"goals": goals, "priorities": left})
    name = daemon.spaces.get(space_id)["name"]
    counts = [
        f"{len(given[k])} {word}"
        for k, word in (("priorities", "priorities"), ("goals", "goals"), ("remove", "removed"))
        if given.get(k)
    ]
    summary = f"Changed the plan of {name}: {', '.join(counts) or 'its order'}"
    receipt(daemon, link, space_id, "project_plan", name, summary)
    return show(daemon, space_id, "The plan is changed.")


# --- on another computer -----------------------------------------------------------------------------


def share(daemon: Daemon, link: Held, space_id: str, peer_id: str, name: str) -> dict[str, Any]:
    daemon.both.offer(space_id, peer_id)
    own = daemon.spaces.get(space_id)["name"]
    receipt(daemon, link, space_id, "project_share", name, f"Offered {own} to {name}")
    lead = (
        f"Offered to {name}. Nothing of it is there yet: an app connected on {name} takes it with "
        "project_take and says where its folder is, or the person takes it in Athena's window there."
    )
    return show(daemon, space_id, lead)


def _offered(daemon: Daemon) -> list[dict[str, Any]]:
    return [
        {
            "id": o["space_id"],
            "name": o["name"],
            "computer": o["device_name"],
            "computer_id": o["device"],
            "folder_there": o.get("folder_name"),
            "folders_here": o.get("found", []),
            "worked_there": o.get("way"),
        }
        for o in daemon.both.offers(look=True)["offers"]
    ]


def offers(daemon: Daemon, link: Held) -> dict[str, Any]:
    every(link)
    found = _offered(daemon)
    lines = [
        f"- {o['name']} ({o['id']}), from {o['computer']}. "
        + (
            f"Its folder here: {', '.join(o['folders_here'])}"
            if o["folders_here"]
            else "No folder found here"
        )
        for o in found
    ]
    return offer.said(
        "\n".join(lines) or "No other computer offers a project now.",
        {"offers": [{k: v for k, v in o.items() if v is not None} for o in found]},
    )


def take(daemon: Daemon, link: Held, args: dict[str, Any]) -> dict[str, Any]:
    every(link)
    said, where = args["project"].casefold(), args.get("computer", "").casefold()
    found = [
        o
        for o in _offered(daemon)
        if said in (o["id"], o["name"].casefold())
        and (not where or where in (o["computer_id"], o["computer"].casefold()))
    ]
    if len(found) != 1:
        raise ApiError(
            "bad_request",
            "More than one computer offers that project; name the computer too"
            if found
            else "No other computer offers that project now. project_offers names what is offered",
        )
    one, folder = found[0], args.get("folder")
    if folder is None and one["folder_there"] is not None:
        if len(one["folders_here"]) != 1:
            here = ", ".join(one["folders_here"]) or "none was found"
            raise ApiError("bad_request", f"Name the project's folder on this computer. Here: {here}")
        folder = one["folders_here"][0]
    digest = next(
        (
            o["digest"]
            for o in daemon.both.offers()["offers"]
            if (o["space_id"], o["device"]) == (one["id"], one["computer_id"]) and "way" in o
        ),
        None,
    )
    daemon.both.take_offer(one["id"], one["computer_id"], folder, digest)
    summary = f"Took {one['name']} from {one['computer']}"
    receipt(daemon, link, one["id"], "project_take", one["name"], summary)
    lead = (
        f"Taken. It is worked here as on {one['computer']}, whose plan arrives now. What that computer "
        "allows without a sandbox, and that finished work goes in by itself, holds there alone: "
        "project_configure sets it here."
    )
    return show(daemon, one["id"], lead)


# --- how hard this computer works --------------------------------------------------------------------


def work(daemon: Daemon, link: Held, args: dict[str, Any]) -> dict[str, Any]:
    """The limits every project shares on this computer. Without one named, how they stand."""
    params, given = daemon.usage.params, args.get("settings", {})
    if given:
        every(link)
        for key, value in given.items():  # all of them fit, or none is changed
            params.check(key, value)
        with daemon.store.tx():
            for key, value in given.items():
                params.set(key, value)
        daemon.usage.changed()
        summary = ", ".join(f"{k} {v}" for k, v in given.items())
        receipt(daemon, link, "", "work_settings", "this computer", f"Changed how it works: {summary}")
    now = {key: params.get(key) for key in offer.WORK}
    listed = {row["key"]: row for row in params.list()}
    lines = [
        f"- {listed[key]['label']}: {value_words(params.check(key, None), value)} ({key})"
        for key, value in now.items()
    ]
    return offer.said("\n".join([*(["Changed."] if given else []), *lines]), {"settings": now})
