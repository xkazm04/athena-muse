// What Home tells, out of one read of the daemon (ADR 0117): the things that wait, in the daemon's one order, and
// the moments of the day. Each knows the project it belongs to and the door it leads to. How it is worded is in
// words.ts, and how it is drawn is each home's own.

import { CORE, type HomeMark, type HomeView, type HomeWait, type SpaceSummary } from "../../lib/contract";
import { useMain } from "../../main/store";
import { openSheet } from "../shell/state";
import { t } from "../locale/t";
import { defaultPhase } from "../shell/Head";
import { openAt } from "../use/opens";
import { useHomeKind } from "./kind";
import type { Looked } from "./store";

/** Where it belongs. A need that was not kept yet is a place like a project; core has none. */
export interface Where {
  id: string;
  name: string;
  hue: number;
  once: boolean;
  space: SpaceSummary;
}
export type Places = ReadonlyMap<string, Where>;

export function placesOf(spaces: readonly SpaceSummary[], needs: readonly SpaceSummary[]): Places {
  const all = new Map<string, Where>();
  for (const space of [...needs, ...spaces]) all.set(space.id, { id: space.id, name: space.name, hue: space.character?.hue ?? space.hue, once: space.life === "once", space });
  return all;
}

/** What waits on the person, or what her schedules found and nobody has looked at. */
export interface Thing extends Omit<HomeWait, "day" | "kind"> {
  kind: HomeWait["kind"] | "found";
  key: string;
  where: Where | null;
  /** When it began to wait; null when nobody knows. */
  from: number | null;
  /** The day it was due, by any moment of it, where only a day was given. */
  day: number | null;
}
export type Wait = Thing & { kind: HomeWait["kind"] };

const timeOf = (iso: string | undefined): number | null => {
  const at = iso ? Date.parse(iso) : Number.NaN;
  return Number.isNaN(at) ? null : at;
};

/** A day that was given without an hour: its noon on this computer's clock. */
const dayOf = (day: string | undefined): number | null => timeOf(day && `${day}T12:00:00`);

export function thingsOf(view: HomeView, places: Places): Wait[] {
  return view.waits.map((w) => ({ ...w, key: [w.kind, w.space_id, w.ref, w.when].filter((x) => x !== undefined).join(":"), where: places.get(w.space_id) ?? null, from: timeOf(w.since), day: dayOf(w.day) }));
}

/** What is told as one because there is much of it, each by itself: gone through one after the other. */
export function restOf(thing: Thing, places: Places): Wait[] {
  return (thing.rest ?? []).map((r, i) => ({ ...r, kind: "behind", since: undefined, key: `rest:${r.space_id}:${r.ref || i}`, where: places.get(r.space_id) ?? null, from: null, day: dayOf(r.day) }));
}
/** Much that is behind its day, over projects or in one of them: it has no name of its own. */
export const isMany = (thing: Thing): boolean => thing.kind === "behind" && !thing.title && !thing.sealed && !!thing.rest;

/** It belongs to several projects at once: no single one is named beside it. */
export const isOfMany = (thing: Thing): boolean => isMany(thing) && !thing.space_id;

/** A find is news. It waits on nobody, so it stands after all that does, and no number of what waits counts it. */
export function findsOf(view: HomeView, places: Places): Thing[] {
  return view.finds.map(({ space_id, n, at }) => ({ kind: "found", key: `found:${space_id}`, space_id, ref: space_id, title: "", n, where: places.get(space_id) ?? null, from: timeOf(at), day: null }));
}

export type When = "was" | "is" | "comes";

export interface Moment extends Omit<HomeMark, "at" | "day"> {
  key: string;
  where: Where | null;
  at: number;
  /** Its day, by any moment of it, where only a day was given: it has no place among the hours then. */
  day: number | null;
  when: When;
  /** The person's own: they did it, or it is theirs to do. Everything else is hers. */
  yours: boolean;
  /** It came while they were away, and they have not been where it is since. */
  fresh: boolean;
}

/** What she answered in their talk outside any project, or answers there now. */
export const inTalk = (m: Pick<HomeMark, "kind" | "space_id">): boolean => m.space_id === CORE && (m.kind === "answered" || m.kind === "answering");
/** When they were last where it is: in its place, or, of what she answered in their talk, in that. */
const lookedAt = (m: HomeMark, looked: Looked): number => Math.max(looked[m.space_id] ?? 0, inTalk(m) ? (looked.talk ?? 0) : 0);

const YOURS: ReadonlySet<HomeMark["kind"]> = new Set(["signed", "event", "due", "day", "forgets"]);

export function momentsOf(view: HomeView, places: Places, seen: number | null, looked: Looked = {}): Moment[] {
  const of = (marks: readonly HomeMark[], when: When) =>
    marks.flatMap((m) => {
      const at = timeOf(m.at);
      if (at === null) return [];
      return [{ ...m, at, day: dayOf(m.day), when, key: `${when}:${m.kind}:${m.space_id}:${m.at}:${m.title}`, where: places.get(m.space_id) ?? null, yours: YOURS.has(m.kind), fresh: when === "was" && seen !== null && at > Math.max(seen, lookedAt(m, looked)) }];
    });
  return [...of(view.done, "was"), ...of(view.going, "is"), ...of(view.next, "comes")];
}

/** Within what is new, and within all the rest, what is told first: what went wrong, what waits, then what was made, and
 *  last what only happens as it always does. What is nearer to now goes before what is further. */
const WEIGHT: Record<HomeMark["kind"], number> = {
  failed: 0,
  working: 1,
  answering: 1,
  event: 1,
  due: 1,
  day: 1,
  worked: 2,
  answered: 3,
  sent: 3,
  found: 3,
  looking: 4,
  signed: 4,
  night: 4,
  looks: 5,
  forgets: 6,
};

/** It did not come out as it should. */
export const isWrong = (m: Moment): boolean => m.kind === "failed" || (m.kind === "worked" && m.how === "failed");

/** Smaller is told first when there is no room for all: what goes on now, what has its hour ahead, and what came while
 *  they were away; only then what they know already and what always comes. */
export function rankOf(m: Moment, now: number): number {
  const first = isWrong(m) || (m.kind === "worked" && m.how === "review");
  const told = m.when === "is" || m.kind === "event" || m.kind === "due" || m.kind === "day" || (m.fresh && !m.yours);
  return (told ? 0 : 1000) + (first ? 0 : WEIGHT[m.kind]) * 100 + Math.min(24, Math.abs(m.at - now) / 3_600_000);
}

/** By place, how much of hers came while they were away: the daemon counts it, also what it did not list. Where they
 *  have been since it is what came after that, which is the newest and so is listed. */
export type News = ReadonlyMap<string, number>;

export function newsOf(view: HomeView, moments: readonly Moment[], looked: Looked = {}, seen = 0): News {
  const news = new Map(Object.entries(view.news).filter(([id]) => !(id in looked)));
  // the daemon counts an answer they have read meanwhile, and the rest there is new all the same
  const rest = (news.get(CORE) ?? 0) - moments.filter((m) => inTalk(m) && m.when === "was" && !m.fresh && m.at > seen).length;
  if (looked.talk && rest > 0) news.set(CORE, rest);
  else if (looked.talk) news.delete(CORE);
  for (const { fresh, yours, space_id } of moments) if (fresh && !yours && space_id in looked) news.set(space_id, (news.get(space_id) ?? 0) + 1);
  return news;
}

export const allNews = (news: News): number => [...news.values()].reduce((a, b) => a + b, 0);

// ---------- the doors ----------------------------------------------------------------------------------

/** What it is called. `talk`: she answered it in their talk; everything else of no project only lies outside of them. */
export const placeName = (where: Where | null, talk = false): string => where?.name ?? t(talk ? "partner.title" : "home.outside");

/** The place itself; outside any project the talk, whole, for what she answered there, and her days for the rest. */
export function openPlace(where: Where | null, talk = false): void {
  const { navigate } = useMain.getState();
  if (!where && !talk) return navigate({ view: "athena", in: "days" });
  if (!where) {
    useHomeKind.getState().choose("panels");
    return navigate({ view: "home" });
  }
  navigate({ view: "lumen", id: where.id, phase: where.once ? null : defaultPhase(where.space) });
}

/** What signs is read where everything is signed; the rest is settled in the project it belongs to. */
export function openThing(thing: Thing): void {
  if (thing.kind === "draft" || thing.kind === "card" || thing.kind === "unknown") return openSheet(thing.ref);
  if (thing.kind === "paper") return useMain.getState().navigate({ view: "buildup", id: thing.ref });
  if ((thing.kind === "blocked" || thing.kind === "failing") && thing.where && !thing.where.once) {
    return useMain.getState().navigate({ view: "project", id: thing.where.id });
  }
  if ((thing.kind === "day" || thing.kind === "behind") && thing.where) return openAt(thing.where.id, thing.ref);
  openPlace(thing.where);
}

/** Where it happened, or comes: of a day on a page that page, at what it is about. */
export function openMoment(m: Moment): void {
  if (m.kind === "day" && m.where) return openAt(m.where.id, m.ref ?? "");
  openPlace(m.where, inTalk(m));
}
