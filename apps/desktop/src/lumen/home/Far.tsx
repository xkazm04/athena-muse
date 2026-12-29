// Everything (ADR 0117): far enough away to see all of it at once. She is small, on the horizon; before her lies a
// landscape in which every project is a chain of hills, its last weeks from left to right (ridge.ts, land.ts). So the
// shape says what no list says: where the work is, what began, what stopped. Where a chain arrives at today its name
// stands on its line, with how it is; amber is what waits on the person.

import "./home.css";
import "./far.css";
import { useEffect, useMemo, useState } from "react";
import { isClosed, useMain } from "../../main/store";
import { useHer } from "../her/store";
import { andList, dateFormat } from "../locale/format";
import { t } from "../locale/t";
import { useKeyHandler } from "../shell/api";
import { distanceKey } from "./Distance";
import { landAt, landSheet } from "./land";
import { inTalk, isWrong, type Moment, openPlace, placeName, rankOf, type Where } from "./model";
import { frameOf } from "./poses";
import { ASLEEP, busiestOf, type Chain, crestsOf, dayAt, type Field, FRONT, heightsOf, mostIn, rowsIn, spanOf } from "./ridge";
import { Say } from "./Say";
import type { HomeProps } from "./types";
import { allOf, daysApart, dayWord, tellOf, whenOf, wholeOf } from "./words";

/** So many days the daemon tells (HOME_DAYS). */
const TOLD = 84;
const DAY = 86_400_000;

export interface Row {
  id: string;
  /** Null for all that belongs to no project. */
  where: Where | null;
  name: string;
  days: readonly (readonly number[])[];
  /** When it began, and when something was done there last; 0 where nobody knows. */
  began: number;
  used: number;
  waits: number;
  /** How much of hers came there while they were away. */
  news: number;
  /** How much was found there that nobody has looked at. */
  finds: number;
  /** All it tells is what she answered in their talk outside any project. */
  talk: boolean;
  /** What it does now or did last; what it does next only where there is nothing new to tell. */
  is: Moment | null;
}

/** All of them, the one used last first. What belongs to no project has a row too, once there is any of it; a closed
 *  project has one only while something waits there. So what waits in the rows is all that waits. */
export function rowsOf({ view, places, finds, moments, news, now }: Pick<HomeProps, "view" | "places" | "finds" | "moments" | "news" | "now">): Row[] {
  const row = (id: string, where: Where | null): Row => {
    const mine = moments.filter((m) => m.space_id === id);
    const was = mine.filter((m) => m.when === "was").sort((a, b) => rankOf(a, now) - rankOf(b, now));
    const days = view.days.spaces[id] ?? [];
    const found = finds.find((x) => x.space_id === id)?.n ?? 0;
    const fresh = news.get(id) ?? 0;
    const space = where?.space;
    const waits = view.waits_in[id] ?? 0;
    const is = mine.find((m) => m.when === "is") ?? was.find((m) => m.fresh || now - m.at < DAY) ?? (fresh || found ? null : mine.find((m) => m.when === "comes")) ?? null;
    const talk = mine.length > 0 && mine.every(inTalk) && !waits && !found;
    return {
      id,
      where,
      name: placeName(where, talk),
      talk,
      days,
      began: beganOf(space, view),
      used: lastOf(days, space ? Date.parse(space.used ?? space.updated ?? space.created) : Math.max(0, ...was.map((m) => m.at)), now),
      waits,
      news: fresh,
      finds: found,
      is,
    };
  };
  const all = [...places.values()].map((where) => row(where.id, where)).filter((r) => r.waits || !isClosed(r.where!.space));
  const none = row("", null);
  return (none.waits || none.used || none.is ? [...all, none] : all).sort((a, b) => b.used - a.used);
}

/** When it began: a folder she looks after was worked in before it came to her. */
function beganOf(space: Where["space"] | undefined, view: HomeProps["view"]): number {
  const here = Date.parse(space?.created ?? view.first ?? view.at);
  const there = space?.looked?.began;
  return there ? Math.min(here, Date.parse(`${there}T12:00`)) : here;
}

/** When something was done there last. Its hills say it where they go back so far, so that what is said of it is what is
 *  seen; when it was used gives the hour, on that same day. */
function lastOf(days: Row["days"], used: number, now: number): number {
  const ago = Math.min(...days.filter(([, n]) => n! > 0).map(([d]) => d!));
  return !Number.isFinite(ago) || daysApart(used, now) === ago ? used : dayBefore(now, ago);
}

/** Untouched for long; what she looks after says it itself, as "Where was I?" does (ADR 0189). */
function sleeps(r: Row, now: number): boolean {
  const looked = r.where?.space.looked;
  return looked ? looked.group !== "going" : now - r.used >= ASLEEP;
}

/** When a day so many days ago began. */
function dayBefore(now: number, ago: number): number {
  const day = new Date(now);
  day.setDate(day.getDate() - ago);
  return day.setHours(0, 0, 0, 0);
}

export function Far(props: HomeProps) {
  useKeyHandler(distanceKey);
  const { now, w, h, pose, mirror, view } = props;
  const all = useMemo(() => rowsOf(props), [props]);
  const { dock } = frameOf(h);
  const edge = Math.max(26, w * 0.05);
  const names = Math.min(w * 0.35, 540);
  const field = useMemo<Field>(() => ({ left: edge, right: w - edge - names - 40, top: pose.ly + 40, bottom: h - dock - 44 }), [w, h, edge, names, pose.ly, dock]);

  const awake = all.filter((r) => r.waits || r.finds || r.is || !sleeps(r, now));
  // where there is no room for all of them, one that waits on the person goes before one that does not
  const chosen = new Set([...awake].sort((a, b) => Number(b.waits > 0) - Number(a.waits > 0)).slice(0, mostIn(field)));
  // the one used last is in front, so it comes last
  const ridges = awake.filter((r) => chosen.has(r)).reverse();
  const others = all.filter((r) => !chosen.has(r));
  const span = spanOf(daysApart(Math.min(Date.parse(view.first ?? view.at), ...all.map((r) => r.began)), now), TOLD);
  const { chains, crests } = useLand(ridges, span, now, field, w, h, mirror);
  const last = chains[chains.length - 1];

  const [near, setNear] = useState<number | null>(null);
  const [day, setDay] = useState<number | null>(null);
  const navigate = useMain((s) => s.navigate);
  const her = useHer((s) => s.her);
  const x = (at: number) => (mirror ? w - at : at);
  const known = all.flatMap((r) => r.where ?? []);
  const needs = known.filter((where) => where.once).length;
  const sentence = all.length ? allOf(known.length - needs, needs, view.waits_total) : t("home.far.none");
  const count = near === null || day === null ? 0 : (ridges[near]?.days.find(([ago]) => ago === span - 1 - day)?.[1] ?? 0);

  /** Which chain a hand is on, and which day of it. */
  const over = (e: React.PointerEvent) => {
    const px = x(e.clientX);
    const i = chains.findIndex((c) => e.clientY < c.y + c.room * FRONT * 0.6);
    const on = i >= 0 && px >= field.left && px <= field.right;
    if (on && i !== near) her?.look([e.clientX, chains[i]!.y]);
    setNear(on ? i : null);
    setDay(on ? Math.round(((px - field.left) / (field.right - field.left)) * (span - 1)) : null);
  };
  const off = () => {
    her?.look("you");
    setNear(null);
    setDay(null);
  };
  const on = (i: number) => {
    her?.look([x(w - edge - names / 2), chains[i]!.y]);
    setNear(i);
  };

  return (
    <>
      <Say w={w} h={h} text={sentence} />
      <svg className="lm-far__crests" viewBox={`0 0 ${w} ${h}`} data-hand={near !== null || undefined} aria-hidden="true">
        <defs>
          <linearGradient id="lm-far-time" gradientUnits="userSpaceOnUse" x1={field.left} x2={field.right} y1="0" y2="0">
            <stop className="lm-far__then" offset="0" />
            <stop className="lm-far__now" offset="1" />
          </linearGradient>
        </defs>
        <g transform={mirror ? `translate(${w} 0) scale(-1 1)` : undefined}>
          {others.slice(0, 5).map((r, i) => (
            <path key={r.id} className="lm-far__ground" d={`M${field.left} ${pose.ly + 7 + i * 3 + i * i * 0.7}H${w - edge}`} opacity={0.05 + 0.05 * i} />
          ))}
          {crests.map(({ crest, ground }, i) => (
            <g key={ridges[i]!.id} data-near={near === i || undefined}>
              <path className="lm-far__ground" d={`${ground}M${field.right} ${chains[i]!.y}H${w - edge}`} />
              <path className="lm-far__crest" d={crest} strokeWidth={1.1 + (0.9 * (i + 1)) / crests.length} />
            </g>
          ))}
        </g>
      </svg>
      <div
        className="lm-far__field"
        style={{ left: x(mirror ? field.right : field.left), top: field.top - 24, width: field.right - field.left, height: field.bottom - field.top + 24 }}
        onPointerMove={over}
        onPointerLeave={off}
        onClick={() => near !== null && openPlace(ridges[near]!.where, ridges[near]!.talk)}
        aria-hidden="true"
      />
      {near !== null && day !== null && chains[near] ? (
        <span className="lm-far__day" aria-hidden="true" style={{ left: x(dayAt(field, day, span)), top: chains[near].y }}>
          {t("home.far.day", { day: dayWord(now - (span - 1 - day) * DAY, now), n: count })}
        </span>
      ) : null}
      <ul className="lm-far__names" aria-label={t("places.projects")}>
        {others.length ? (
          <li className="lm-far__name" data-others="" style={{ insetInlineEnd: edge, inlineSize: names, insetBlockStart: pose.ly + 30 }}>
            <button type="button" onClick={() => navigate({ view: known.some((where) => where.space.looked) ? "many" : "projects" })} title={andList(others.slice(0, 12).map((r) => r.name))}>
              <Beads n={others.reduce((n, r) => n + r.waits, 0)} />
              {t(others.some((r) => awake.includes(r)) ? "home.far.more" : "home.far.asleep", { n: others.length })}
            </button>
          </li>
        ) : null}
        {ridges.map((r, i) => (
          <li key={r.id} className="lm-far__name" data-near={near === i || undefined} style={{ insetInlineEnd: edge, inlineSize: names, insetBlockStart: chains[i]!.y }}>
            <button type="button" onClick={() => openPlace(r.where, r.talk)} onPointerEnter={() => on(i)} onPointerLeave={off} onFocus={() => on(i)} onBlur={off}>
              <Beads n={r.waits} working={r.is?.when === "is"} />
              <b dir="auto">{r.name}</b>
              <Is of={r} now={now} />
            </button>
          </li>
        ))}
      </ul>
      {last ? (
        <ol className="lm-far__dates" aria-hidden="true" style={{ insetBlockStart: last.y + last.room * FRONT + 8 }}>
          {datesOf(now, field, span).map((d) => (
            <li key={d.name} style={{ left: x(d.x) }} data-now={d.now || undefined}>
              {d.name}
            </li>
          ))}
        </ol>
      ) : null}
    </>
  );
}

/** The hills are drawn by the ground; the page gets their crests. */
function useLand(rows: readonly Row[], span: number, now: number, field: Field, w: number, h: number, mirror: boolean): { chains: Chain[]; crests: ReturnType<typeof crestsOf> } {
  const her = useHer((s) => s.her);
  const there = useHer((s) => s.seen === "home");
  // the same days give the same landscape: it does not rise again with every reading
  const key = `${w}x${h} ${span} ${mirror ? "m" : ""} ${rows.map((r) => `${r.id}:${r.days.map((d) => d.join(".")).join()}`).join("|")}`;
  const land = useMemo(() => {
    const busiest = busiestOf(rows.map((r) => r.days));
    const at = rowsIn(rows.length, field);
    const began = (r: Row) => Math.max(0, 1 - daysApart(r.began, now) / (span - 1));
    const chains = rows.map<Chain>((r, i) => ({ high: heightsOf(r.days, span, busiest), began: began(r), ...at[i]! }));
    const crests = crestsOf(chains, field);
    // read from the right, today is on the left
    const seen = mirror ? { ...field, left: w - field.right, right: w - field.left } : field;
    const sheet = landSheet(chains, seen, key, mirror);
    return { chains, crests, sheet, at: landAt(seen, w, h) };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps -- the key holds all it is made of
  useEffect(() => {
    if (her && there) her.engrave(rows.length ? land.sheet : null, land.at);
  }, [her, there, land, rows.length]);
  useEffect(() => {
    if (!her) return;
    return () => her.engrave(null);
  }, [her]);
  return land;
}

/** How a project is, in a few words: how much is new there, and what it does now, did last or does next. */
function Is({ of: { is, news, finds, used, where }, now }: { of: Row; now: number }) {
  const { deed, title } = is ? tellOf(is, now) : { deed: "", title: "" };
  // a find says itself that it was found; and the colon goes with the words after it
  const words = is?.kind === "found" && is.came ? "" : deed.replace(/:$/, "");
  // from here the day is enough; what was today needs none, and several new things have several
  const days = is ? daysApart(is.day ?? is.at, now) : 0;
  const when = !is || is.kind === "forgets" ? "" : days ? (is.when === "comes" || news < 2 ? dayWord(is.day ?? is.at, now) : "") : is.when === "comes" ? whenOf(is, now) : "";
  const last = !used ? "" : daysApart(used, now) > 0 ? t("home.far.used", { when: dayWord(used, now) }) : t("home.far.today");
  const next = where?.space.looked?.next; // what she looks after has a step of its own to tell (ADR 0189)
  const quiet = is || news ? "" : finds ? t("home.found", { n: finds }) : next ? t("many.where.next", { next }) : last;
  return (
    <span className="lm-far__is" data-wrong={(is && isWrong(is)) || undefined} data-fresh={news > 0 || undefined} title={is ? [when, wholeOf(is, now)].filter(Boolean).join(" ") : undefined}>
      <span>
        {news > 1 || (news && !is) ? <em>{t("home.far.new", { n: news })} </em> : null}
        {when ? <time>{when}</time> : null} {words || quiet}
      </span>
      {title ? (
        <span className="lm-far__came">
          {words ? ": " : " "}
          <bdi>{title}</bdi>
        </span>
      ) : null}
    </span>
  );
}

/** What waits there, a bead for each. */
function Beads({ n, working }: { n: number; working?: boolean }) {
  return (
    <span className="lm-far__beads" data-working={working || undefined} title={n ? t("her.waits", { n }) : undefined}>
      {n > 5 ? <span>{n}</span> : null}
      {Array.from({ length: n > 5 ? 1 : n }, (_, i) => (
        <i key={i} />
      ))}
    </span>
  );
}

/** The days to hold on to: the months while many weeks are shown, else the weeks; and today. */
function datesOf(now: number, field: Field, span: number): { x: number; name: string; now?: boolean }[] {
  const noon = new Date(now).setHours(12, 0, 0, 0);
  const months = span > 56;
  const name = dateFormat(months ? { month: "long" } : { day: "numeric", month: "short" });
  const out: { x: number; name: string; now?: boolean }[] = [{ x: field.right, name: t("home.today"), now: true }];
  for (let ago = 1; ago < span; ago++) {
    const at = new Date(noon - ago * DAY);
    if (months ? at.getDate() !== 1 : ago % 7) continue;
    const x = dayAt(field, span - 1 - ago, span);
    if (out[out.length - 1]!.x - x > 84) out.push({ x, name: name.format(at) });
  }
  return out;
}
