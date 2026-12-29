// Today (ADR 0117): she stands in the middle of the day. The oval around her is its dial (dial.ts): the hours that
// were are drawn, the hours that come are not yet, and now is the bright place between them. What she did, and what
// comes, has its dot on the dial and its words beside it. What needs the person hangs from the line, most urgent
// first. What is hers is cool, what is the person's is amber.

import { useMemo, useState, type CSSProperties } from "react";
import { useHer } from "../her/store";
import { clockOf } from "../locale/format";
import { t } from "../locale/t";
import { useKeyHandler } from "../shell/api";
import { arc, BESIDE, HALF, HOUR, hourOf, onDial, place, type Placed, roomForClock, wire } from "./dial";
import { distanceKey } from "./Distance";
import { useHomeKind } from "./kind";
import { allNews, inTalk, isMany, isOfMany, isWrong, type Moment, openMoment, openThing, placeName, rankOf, type Wait } from "./model";
import { frameOf } from "./poses";
import { Say } from "./Say";
import type { HomeProps } from "./types";
import "./today.css";
import { deedOf, helloOf, hourWord, kindOf, nameOf, sinceOf, stateOf, tellOf, titleOf, whenOf, wholeOf } from "./words";

/** So many cards hang from the line; the rest is one step nearer to her. */
const CARDS = 3;
/** The hours that are written out. What she says stands under midnight. */
const NAMED = [6, 12, 18] as const;
const HOURS = Array.from({ length: 24 }, (_, i) => i);
/** The height of a label: when and where, and what. */
const HIGH = 42;
/** So far over the line the lowest of them ends: a long sentence of hers runs in under it. */
const OVER_LINE = 54;
/** So much of what is beyond the dial has its words under the cards, and so much of that is what was. */
const BEYOND = 3;
const BEFORE = 1;

export function Today({ view, things, moments, news, now, name, w, h, pose }: HomeProps) {
  const { oval, ly } = pose;
  useKeyHandler(distanceKey);
  const { bar } = frameOf(h);
  const hour = hourOf(now);
  const [near, setNear] = useState<string | null>(null);
  const her = useHer((s) => s.her);

  const near12 = useMemo(() => moments.filter((m) => m.when === "is" || (m.day === null && Math.abs(m.at - now) < HALF)), [moments, now]);
  const { placed, left } = useMemo(() => {
    // where she looks next has words; that she looks again and again is seen in the dots
    const next = near12.find((m) => m.kind === "looks");
    const [told, dots] = [near12.filter((m) => m.kind !== "looks" || m === next), near12.filter((m) => m.kind === "looks" && m !== next)];
    const { placed, left } = place(
      oval,
      told.map((m) => ({ of: m, hour: m.when === "is" ? hour : hourOf(m.at), rank: rankOf(m, now) })),
      { top: bar + 14, bottom: ly - OVER_LINE, high: HIGH, most: h < 760 ? 4 : 5 },
    );
    return { placed, left: [...left, ...dots] };
  }, [oval, near12, hour, now, bar, ly, h]);
  const edge = Math.max(24, w * 0.066);
  const wide = oval.x - oval.rx - 58 - edge;
  const waits = view.waits_total;
  const after = useMemo(() => moments.filter((m) => m.when === "comes" && (m.day !== null || m.at - now >= HALF) && m.kind !== "forgets" && m.kind !== "looks"), [moments, now]);
  // what they were not here for is told, however long they were away
  const fresh = useMemo(() => moments.filter((m) => m.fresh && !m.yours), [moments]);
  const before = useMemo(() => fresh.filter((m) => now - m.at >= HALF).sort((a, b) => rankOf(a, now) - rankOf(b, now)), [fresh, now]);
  const all = allNews(news);
  const hours = NAMED.filter((i) => roomForClock(oval, i, placed, HIGH));
  // a time that stands close by says it as well, and so does an hour that is written out; at midnight there is no room
  const said = placed.some((p) => Math.abs(hourOf(p.of.at) - hour) < 0.6) || hours.some((i) => Math.abs(hour - i) < 0.75) || Math.abs(hour - 12) > 11.25;
  const [clockX, clockY] = onDial(oval, hour, BESIDE);

  return (
    <>
      <svg className="lm-dial" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        {/* the ground comes a little closer behind the dial, so what flies there does not write on it */}
        <path className="lm-dial__ground" d={arc(oval, hour - 12, hour - 0.01)} />
        {HOURS.map((i) => {
          const long = i % 6 === 0;
          const [x1, y1] = onDial(oval, i, 5);
          const [x2, y2] = onDial(oval, i, long ? 13 : 9);
          return <line key={i} className="lm-dial__tick" data-long={long || undefined} x1={x1} y1={y1} x2={x2} y2={y2} />;
        })}
        {hours.map((i) => {
          const [x, y] = onDial(oval, i, i === 12 ? 22 : BESIDE);
          return (
            <text key={i} className="lm-dial__hour" x={x} y={y} data-side={i === 12 ? undefined : i < 12 ? "left" : "right"}>
              {hourWord(i)}
            </text>
          );
        })}
        {/* the twelve hours that come, further and further away */}
        {[0, 3, 6, 9].map((i) => (
          <path key={i} className="lm-dial__comes" d={arc(oval, hour + i, hour + i + 3)} style={{ opacity: 0.85 - i * 0.05 }} />
        ))}
        {/* the twelve that were: the nearer to now, the brighter */}
        {Array.from({ length: 12 }, (_, i) => (
          <path key={i} className="lm-dial__was" d={arc(oval, hour - 12 + i, hour - 11 + i)} style={{ opacity: 0.34 + 0.66 * (i / 11) ** 1.4, "--lm-i": i } as CSSProperties} />
        ))}
        {placed.map((p) => (
          <Wire key={p.of.key} of={p} now={now} from={p.side === "left" ? edge : w - edge} near={near === p.of.key} />
        ))}
        <Now at={onDial(oval, hour)} />
        {said || !roomForClock(oval, hour, placed, HIGH) ? null : (
          <text className="lm-dial__hour lm-dial__time" x={clockX} y={clockY} data-side={hour < 12 ? "left" : "right"}>
            {clockOf(now)}
          </text>
        )}
      </svg>

      <ul className="lm-home__marks" aria-label={t("home.moments")}>
        {placed.map((p) => (
          <Label
            key={p.of.key}
            of={p}
            now={now}
            edge={edge}
            wide={wide}
            onNear={(on) => {
              setNear(on ? p.of.key : null);
              her?.look(on ? p.dot : "you");
            }}
          />
        ))}
      </ul>
      {left.length ? <Spots all={left} oval={oval} now={now} /> : null}

      <Say w={w} h={h} text={`${helloOf(now, name)} ${stateOf(all, waits)}`} />

      {things.length ? <Cards things={things} total={waits} now={now} /> : null}
      <Beyond before={before} unsaid={all - fresh.length} after={after} now={now} />
    </>
  );
}

/** The day passes once when it is opened: each thing comes as the hand goes over its hour. */
const comesAt = (m: Moment, now: number) => ({ "--lm-i": (12 + (m.when === "is" ? 0 : (m.at - now) / HOUR)).toFixed(2) }) as CSSProperties;

function Now({ at: [x, y] }: { at: [number, number] }) {
  return (
    <g className="lm-dial__now">
      <circle cx={x} cy={y} r="11" />
      <circle cx={x} cy={y} r="4.2" />
    </g>
  );
}

function Wire({ of, now, from, near }: { of: Placed<Moment>; now: number; from: number; near: boolean }) {
  const m = of.of;
  const [x, y] = of.dot;
  const straight = Math.abs(y - of.y) < 1.5;
  return (
    <g className="lm-dial__wire" data-when={m.when} data-yours={m.yours || undefined} data-wrong={isWrong(m) || undefined} data-near={near || undefined} style={comesAt(m, now)}>
      <path d={wire(of, from)} />
      <circle cx={x} cy={straight ? of.y : y} r={m.when === "is" ? 0 : 3.6} />
    </g>
  );
}

function Label({ of, now, edge, wide, onNear }: { of: Placed<Moment>; now: number; edge: number; wide: number; onNear(on: boolean): void }) {
  const m = of.of;
  const { deed, title } = tellOf(m, now);
  const style = { insetBlockStart: of.y - HIGH, inlineSize: wide, ...(of.side === "left" ? { left: edge } : { right: edge }), ...comesAt(m, now) };
  return (
    <li className="lm-mark" data-side={of.side} data-when={m.when} data-yours={m.yours || undefined} data-fresh={(m.fresh && !m.yours) || undefined} data-wrong={isWrong(m) || undefined} style={style}>
      <button type="button" title={wholeOf(m, now)} onClick={() => openMoment(m)} onPointerEnter={() => onNear(true)} onPointerLeave={() => onNear(false)} onFocus={() => onNear(true)} onBlur={() => onNear(false)}>
        <span className="lm-mark__when">
          {m.kind === "forgets" ? null : <time>{m.when === "is" ? t("home.now") : whenOf(m, now)}</time>}
          <span dir="auto">{placeName(m.where, inTalk(m))}</span>
        </span>
        <span className="lm-mark__what">
          {deed ? <b>{deed}</b> : null}
          {deed ? title ? <span dir="auto">{title}</span> : null : <b dir="auto">{title}</b>}
        </span>
      </button>
    </li>
  );
}

/** What there was no room to say is still on the dial, and says itself when it is asked. */
function Spots({ all, oval, now }: { all: Moment[]; oval: HomeProps["pose"]["oval"]; now: number }) {
  return (
    <ul className="lm-home__marks" aria-label={t("home.moments.more")}>
      {all.map((m) => {
        const [x, y] = onDial(oval, hourOf(m.when === "is" ? now : m.at));
        const words = [whenOf(m, now), placeName(m.where, inTalk(m))].filter(Boolean).join(" · ");
        const { deed, title } = tellOf(m, now);
        return (
          <li key={m.key} className="lm-spot" data-when={m.when} data-yours={m.yours || undefined} data-wrong={isWrong(m) || undefined} data-side={x < oval.x ? "left" : "right"} style={{ left: x, top: y }}>
            <button type="button" aria-label={`${words}: ${wholeOf(m, now)}`} onClick={() => openMoment(m)}>
              <i />
              <span className="lm-spot__tip" aria-hidden="true">
                <small dir="auto">{words}</small>
                <span>
                  {deed} <bdi>{title}</bdi>
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** The day is round, the days before and after it are straight: what came while they were away for longer than the dial
 *  goes back, now, and what comes next, in one quiet row. `unsaid`: so many of what is new the daemon counted and did not
 *  list. That she will look again is no news. */
function Beyond({ before, unsaid, after, now }: { before: Moment[]; unsaid: number; after: Moment[]; now: number }) {
  const choose = useHomeKind((s) => s.choose);
  const was = before.slice(0, Math.max(BEFORE, BEYOND - after.length));
  const comes = after.slice(0, BEYOND - was.length);
  const older = before.length + unsaid - was.length;
  const told = was.length > 0 || older > 0;
  if (!told && !comes.length) return null;
  const one = (m: Moment) => (
    <li key={m.key} data-when={m.when} data-yours={m.yours || undefined} data-fresh={(m.fresh && !m.yours) || undefined} data-wrong={isWrong(m) || undefined}>
      <button type="button" title={`${placeName(m.where, inTalk(m))}: ${wholeOf(m, now)}`} onClick={() => openMoment(m)}>
        <span>
          <time>{whenOf(m, now)}</time> <b>{deedOf(m, now)}</b>
        </span>
        <bdi>{titleOf(m)}</bdi>
      </button>
    </li>
  );
  return (
    <div className="lm-home__beyond">
      {told ? (
        <ul aria-label={t("home.before")}>
          {was.map(one)}
          {older > 0 ? (
            <li className="lm-home__rest">
              <button type="button" onClick={() => choose("far")}>
                {t("home.before.more", { n: older })}
              </button>
            </li>
          ) : null}
        </ul>
      ) : null}
      {told && comes.length ? <span className="lm-home__then">{t("home.now")}</span> : null}
      {comes.length ? <ul aria-label={t("home.later")}>{comes.map(one)}</ul> : null}
    </div>
  );
}

/** What waits, hanging from the line. A question of hers opens one step nearer, where its answers are, and so does
 *  much that is told as one. */
function Cards({ things, total, now }: { things: Wait[]; total: number; now: number }) {
  const choose = useHomeKind((s) => s.choose);
  const her = useHer((s) => s.her);
  const shown = things.slice(0, CARDS);
  const more = total - shown.length;
  // the line gives a little where a hand is on a card
  const bend = (el: HTMLElement, on: boolean) => {
    const r = el.getBoundingClientRect();
    her?.line.bump("card", r.left + r.width / 2, r.width, on ? 5 : 0);
    her?.look(on ? [r.left + r.width / 2, r.top] : "you");
  };
  return (
    <ul className="lm-home__cards" aria-label={t("home.waits")}>
      {shown.map((thing, i) => (
        <li key={thing.key} style={{ "--lm-i": i } as CSSProperties}>
          <button type="button" className="lm-hcard" data-kind={thing.kind} onClick={() => (thing.options?.length || isMany(thing) ? choose("near", thing.key) : openThing(thing))} onPointerEnter={(e) => bend(e.currentTarget, true)} onPointerLeave={(e) => bend(e.currentTarget, false)}>
            <span className="lm-hcard__kind">{kindOf(thing)}</span>
            <span className="lm-hcard__name" dir="auto">
              {thing.sealed ? t("home.mark.day.sealed") : nameOf(thing)}
            </span>
            <span className="lm-hcard__where">
              {isOfMany(thing) ? null : <bdi>{placeName(thing.where)}</bdi>}
              <span>{sinceOf(thing, now)}</span>
            </span>
          </button>
        </li>
      ))}
      {more > 0 ? (
        <li style={{ "--lm-i": shown.length } as CSSProperties}>
          <button type="button" className="lm-hcard lm-hcard--more" onClick={() => choose("near")}>
            {t("home.more", { n: more })}
          </button>
        </li>
      ) : null}
    </ul>
  );
}
