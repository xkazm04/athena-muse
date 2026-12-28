// "Rooms": six doors on one line, each with a name and how it stands. Whoever goes through one finds one calm page of
// it, the doors at the side; a word finds across all rooms.

import { type CSSProperties, useDeferredValue, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { motionStilled } from "../../../ui/look";
import { t } from "../../locale/t";
import type { StageProps } from "../../shell/types";
import { useSettings } from "./controls";
import { ARCH, DOOR, linesOf } from "./doors";
import { find, indexOf } from "./find";
import { useLately } from "./lately";
import { type Control, GROUPS, type Group, needing, shelvesOf, type Topic } from "./model";
import { BackButton, groupLine, groupName, OneThing, Row, scrollToPart, Shelves, topicName, Unread, useComesFrom, useDeep, useInSight, useSettingsPage, useWindowSize } from "./parts";
import "./settings.css";

/** The line the doors stand on, and the one a room's name stands on, as shares of the window's height. */
const LINE = { doors: 0.61, room: 0.2 };
const DOORS_MS = 620;
/** So many of what is missing are named over the doors. */
const NAMED_MAX = 2;

const PICTURES = Object.fromEntries(GROUPS.map((g) => [g, linesOf(g)])) as Record<Group, string[]>;

function Door({ group }: { group: Group }) {
  const clip = useId();
  return (
    <svg className="lm-pps-door" viewBox={`0 0 ${DOOR.w} ${DOOR.h}`} aria-hidden="true">
      <clipPath id={clip}>
        <path d={ARCH} />
      </clipPath>
      <g clipPath={`url(#${clip})`}>
        {PICTURES[group].map((d, i) => (
          <path key={i} d={`${d}V${DOOR.h}H0Z`} />
        ))}
      </g>
      <path className="lm-pps-door__arch" d={ARCH} />
    </svg>
  );
}

export default function Two({ step }: StageProps) {
  useSettingsPage();
  const s = useSettings();
  const lately = useLately(s.controls);
  const deep = useDeep(step, s);
  const { h } = useWindowSize();
  const [question, setQuestion] = useState("");
  const asked = useDeferredValue(question.trim());
  const index = useMemo(() => indexOf(s.controls, (c) => groupName(c.group)), [s.controls]);
  const hits = useMemo(() => (asked ? find(asked, index).map((x) => x.control) : null), [asked, index]);

  const { at } = deep;
  const one = s.controls.find((c) => c.id === at.id);
  const room = at.group;
  const inside = room !== null || hits !== null;
  const doors = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useDoorsMove(doors, inside, one !== undefined);
  const name = useComesFrom<HTMLHeadingElement>(deep.origin, room ?? "");
  useEffect(() => {
    if (room && !hits) name.current?.focus({ preventScroll: true });
  }, [room, hits, name]);
  // out of a room again: the keyboard stands at its door
  const was = useRef<Group | null>(null);
  useEffect(() => {
    if (was.current && !inside && (document.activeElement === document.body || !document.activeElement)) doors.current?.querySelector<HTMLElement>(`[data-room="${was.current}"] > button`)?.focus({ preventScroll: true });
    was.current = room;
  }, [room, inside]);
  useLayoutEffect(() => {
    if (!body.current) return;
    body.current.scrollTop = 0;
    scrollToPart(body.current, at);
  }, [at, asked]);
  const here = useInSight(body, "topic", hits ? null : room);

  const enter = (g: Group, topic?: Topic, from?: HTMLElement | null) => {
    setQuestion("");
    deep.open({ group: g, topic }, from);
  };
  const needs = needing(s.controls);
  const say = s.reading ? t("pp.settings.reading") : deep.unknown ? t("pp.settings.none", { name: deep.unknown }) : needs.length ? t("pp.settings.ask.need", { n: needs.length }) : t("pp.settings.ask.calm", { n: s.controls.length });

  return (
    <div className="lm-pp lm-pps" data-v="rooms" data-in={inside ? "" : undefined} style={{ "--ly": `${Math.round(h * (inside || one ? LINE.room : LINE.doors)) + 0.5}px` } as CSSProperties}>
      <i className="lm-pps-line" data-short={inside && !one ? "" : undefined} aria-hidden="true" />
      {one ? <OneThing c={one} deep={deep} /> : null}
      <div className="lm-pps-house" hidden={one !== undefined}>
        <form role="search" onSubmit={(e) => e.preventDefault()}>
          {inside ? null : (
            <p>
              {say}
              {s.reading || deep.unknown
                ? null
                : needs.slice(0, NAMED_MAX).map((c) => (
                    <button key={c.id} type="button" onClick={(e) => deep.open({ id: c.id }, e.currentTarget)}>
                      {c.title}
                    </button>
                  ))}
            </p>
          )}
          <input
            type="search"
            autoComplete="off"
            spellCheck={false}
            aria-label={t("pp.settings.rooms.search")}
            placeholder={t("pp.settings.rooms.search")}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Escape" || !question) return;
              setQuestion("");
              e.preventDefault();
              e.stopPropagation();
            }}
          />
        </form>
        {inside ? null : <Unread problems={s.problems} />}

        <nav ref={doors} aria-label={t("pp.settings.rooms")}>
          {GROUPS.map((g) => {
            const of = s.controls.filter((c) => c.group === g);
            const found = hits?.filter((c) => c.group === g).length;
            const own = of.filter((c) => c.usual !== undefined).length;
            const need = of.find((c) => c.needs);
            const shelves = shelvesOf(g, s.controls);
            const current = room === g && !hits;
            return (
              <div key={g} data-room={g} data-quiet={found === 0 || undefined}>
                <button type="button" aria-current={current ? "page" : undefined} data-light={need || own ? "" : undefined} onClick={(e) => enter(g, undefined, e.currentTarget.querySelector<HTMLElement>("b"))}>
                  <Door group={g} />
                  <b>{groupName(g)}</b>
                  <span>{found === undefined ? (groupLine(g, s.controls) ?? t("pp.settings.kind.unknown")) : t("pp.settings.rooms.in", { n: found })}</span>
                </button>
                {inside ? null : (
                  <>
                    <p>{t("pp.settings.count", { n: of.length })}</p>
                    {need ? <p data-needs="">{need.needs!.why}</p> : own ? <p data-own="">{t("pp.settings.rooms.unusual", { n: own })}</p> : null}
                  </>
                )}
                {current && shelves.length > 1 ? (
                  <ul aria-label={t("pp.settings.rooms.topics")}>
                    {shelves.map((x) => (
                      <li key={x.topic}>
                        <button type="button" aria-current={here === x.topic ? "true" : undefined} onClick={() => body.current && scrollToPart(body.current, { group: g, id: null, topic: x.topic })}>
                          {topicName(g, x.topic)}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            );
          })}
        </nav>

        {inside ? (
          <section className="lm-pps-room" aria-label={hits ? t("pp.settings.rooms.search") : groupName(room!)}>
            <header>
              <BackButton
                label={t("pp.settings.rooms.all")}
                onBack={() => {
                  setQuestion("");
                  if (room) deep.back();
                }}
              />
              <h2 ref={name} tabIndex={-1}>
                {hits ? (hits.length ? t("pp.settings.rooms.found", { n: hits.length, text: asked }) : t("pp.settings.rooms.nothing", { text: asked })) : groupName(room!)}
              </h2>
            </header>
            <div className="lm-pps-room__body" ref={body}>
              {hits ? <Found hits={hits} onOpen={(c) => deep.open({ id: c.id, group: room })} /> : <Shelves group={room!} controls={s.controls} lately={lately} onOpen={(c) => deep.open({ id: c.id, group: room })} />}
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}

/** What fits, room by room; the room with the best answer first. */
function Found({ hits, onOpen }: { hits: readonly Control[]; onOpen: (c: Control) => void }) {
  const rooms = [...new Set(hits.map((c) => c.group))];
  return (
    <>
      {rooms.map((g) => (
        <section key={g} className="lm-pps-shelf" aria-label={groupName(g)}>
          <h3>{groupName(g)}</h3>
          <ul>
            {hits
              .filter((c) => c.group === g)
              .map((c) => (
                <Row key={c.id} c={c} onOpen={onOpen} />
              ))}
          </ul>
        </section>
      ))}
    </>
  );
}

/** The doors go to the side when one goes in, and stand up again when one comes out. */
function useDoorsMove(nav: React.RefObject<HTMLElement>, inside: boolean, away: boolean) {
  const were = useRef<{ inside: boolean; at: DOMRect[] } | null>(null);
  useLayoutEffect(() => {
    const all = away ? [] : [...(nav.current?.querySelectorAll<SVGElement>(".lm-pps-door") ?? [])];
    if (!all.length) return;
    const at = all.map((el) => el.getBoundingClientRect());
    const last = were.current;
    were.current = { inside, at };
    if (!last || last.inside === inside || motionStilled() || !all[0]!.animate) return;
    all.forEach((el, i) => {
      const [a, b] = [last.at[i]!, at[i]!];
      if (!b.width) return;
      const s = a.width / b.width;
      el.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${s})` }, { transform: "none" }], { duration: DOORS_MS, delay: i * 22, easing: "cubic-bezier(0.2, 0.75, 0.15, 1)", fill: "backwards" });
    });
  });
}
