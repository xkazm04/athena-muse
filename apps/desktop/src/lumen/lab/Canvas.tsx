// The canvas of Think lab: every area as a card with its points by name. Without an order the cards stand in
// the grid they came in; with one, the same cards stand under the parts of one sentence, and what runs
// through everything lies below them all. fit.ts places them; this file only says what is on each card, and
// what is marked. Nothing on it is a picture of anything: position, letter size, and words.

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import type { Lab, LabIdea, LabPoint } from "../../lib/contract";
import { motionStilled } from "../../ui/look";
import { comma } from "../locale/format";
import { t, wordsDir } from "../locale/t";
import { Reading, UNSET, type Fit, type Room } from "./fit";
import { fly, land, type Spots } from "./flight";
import { belongs, viewOf, type AreaView, type CanvasView, type Marks } from "./model";
import { Picture, type PictureLoader } from "./Picture";
import { memberOf, useRoving } from "./roving";
import { stateWords } from "./words";

export interface CanvasProps {
  lab: Lab;
  marks: Marks;
  /** What the question on show can change. */
  asked: readonly string[];
  /** The marks come from the option pointed at, not from the whole question. */
  offered: boolean;
  /** The canvas's place, in px; null until it is measured. */
  room: Room | null;
  /** The place it would have beside the question's panel, while nobody has said whether that stays open. */
  beside: Room | null;
  /** Answers whether the names fit in `beside`. */
  onBeside: (fits: boolean) => void;
  /** The smallest letters the app allows, in px (12, or 14 with large text). */
  floor: number;
  /** Changes with the letters under the page: a font came, another language, large text. */
  turn: string;
  /** The point, area or idea pointed at; what belongs to it is lit. */
  pointed: string | null;
  onPoint: (id: string | null) => void;
  /** Lights every draft (the line under the canvas is pointed at); with `all` those that gave way stand here again. */
  drafts: boolean;
  all: boolean;
  onInto: (id: string) => void;
  /** Under an open page: seen, not reachable. */
  under: boolean;
  picture?: PictureLoader;
  /** Where the focus returns to when a page closes. */
  back: RefObject<string | null>;
}

/** The members in reading order, as the arrows and a screen reader go through them. */
export function readingOrder(view: CanvasView, fit: Fit): string[] {
  const ideas = (list: LabIdea[]) => list.map((i) => i.id);
  return [
    ...view.areas.flatMap((a) => [
      a.area.id,
      ...a.groups.flatMap((g) => g.points.filter((p) => !fit.hidden.has(p.id)).map((p) => p.id)),
      ...(fit.more[a.area.id] ? [`more:${a.area.id}`] : []),
      ...(fit.counted ? [] : ideas(a.ideas)),
    ]),
    ...ideas(view.ideas),
  ];
}

export function Canvas(props: CanvasProps) {
  const { lab, asked, marks, offered, room, beside, onBeside, floor, turn, pointed, onPoint, drafts, all, onInto, under, picture, back } = props;
  const view = useMemo(() => viewOf(lab), [lab]);
  const host = useRef<HTMLDivElement>(null);
  const spots = useRef<Spots>(new Map());
  const was = useRef<Fit | undefined>(undefined);
  const [fit, setFit] = useState<Fit>(UNSET);
  const clash = useMemo(() => new Set(lab.clashes.flatMap((c) => [c.a, c.b])), [lab]);
  // what stays on a card that cannot show everything: never what is only pointed at, so pointing moves no card
  const keep = useMemo(() => new Set([...clash, ...(lab.last?.changed ?? []).map((c) => c.id), ...asked]), [lab, clash, asked]);

  const width = room?.width ?? 0;
  const height = room?.height ?? 0;
  const besideWidth = beside?.width ?? 0;
  // one reading holds for every size of the window, until the lab or the letters change
  const reading = useRef<{ of: string; view: CanvasView; read: Reading } | null>(null);
  useLayoutEffect(() => {
    const el = host.current;
    if (!el || !width || !height) return;
    const of = `${floor}:${turn}`;
    if (reading.current?.view !== view || reading.current.of !== of) reading.current = { of, view, read: new Reading(el, view, floor, clash, t("lab.ideas")) };
    const { read } = reading.current;
    land(el);
    if (besideWidth) onBeside(read.namesFit({ width: besideWidth, height }, keep));
    let next = read.set({ width, height }, keep, was.current);
    was.current = next;
    // seen for as long as they are asked for; then the canvas stands as it did
    if (all && Object.keys(next.more).length) next = read.set({ width, height }, keep, next, true);
    setFit(next);
    spots.current = fly(el, spots.current, motionStilled());
  }, [view, width, height, besideWidth, onBeside, floor, turn, keep, clash, all]);

  const ids = useMemo(() => readingOrder(view, fit), [view, fit]);
  const { tab, onKeyDown, onFocus, put } = useRoving(host, ids);

  // a page closed: the focus stands where the person stepped in, or where they stepped to inside it
  const wasUnder = useRef(under);
  useEffect(() => {
    if (wasUnder.current && !under && back.current) {
      const id = ids.includes(back.current) ? back.current : (lab.points.find((p) => p.id === back.current)?.area ?? null);
      // what was open is gone, an idea taken in or a draft left out: the one that has its place in the order
      const el = (id ? memberOf(host.current, id) : null) ?? host.current?.querySelector<HTMLElement>('[data-rove][tabindex="0"]');
      if (id) put(id);
      el?.focus({ preventScroll: true });
    }
    wasUnder.current = under;
  }, [under, back, ids, lab, put]);
  // React 18 writes no `inert`: under an open page nothing here is reached by Tab, by touch or by a reader
  useLayoutEffect(() => {
    host.current?.toggleAttribute("inert", under);
  }, [under]);

  const lit = useMemo(() => (pointed ? belongs(lab, pointed) : drafts ? marks.drafts : null), [lab, pointed, drafts, marks.drafts]);
  const over = useCallback((e: { target: EventTarget }) => onPoint((e.target as HTMLElement).closest<HTMLElement>("[data-rove]")?.dataset.rove ?? null), [onPoint]);

  // why each is marked, in words: read once for each round, not at every point the pointer passes
  const said = useMemo(() => new Map([...lab.points, ...lab.ideas].map((p) => [p.id, stateWords(lab, p.id, marks, offered).join(comma())])), [lab, marks, offered]);
  const card = (a: AreaView, across: boolean) => {
    const own = [a.area.id, ...a.points.map((p) => p.id), ...a.ideas.map((i) => i.id)];
    const on = lit ? own.filter((id) => lit.has(id)) : [];
    return (
      <Card
        key={a.area.id}
        view={a}
        across={across}
        marks={marks}
        said={said}
        on={on.join(" ")}
        far={!!lit && !on.length}
        fit={fit}
        tabbed={[...own, `more:${a.area.id}`].find((id) => tab(id) === 0) ?? null}
        onInto={onInto}
        picture={picture}
      />
    );
  };
  const name = t("lab.canvas", { name: lab.name, areas: t("lab.areas", { n: lab.areas.length }), points: t("lab.points", { n: lab.points.length }) });
  return (
    <div
      ref={host}
      className="lm-lab-canvas"
      role="group"
      aria-label={name}
      data-order={view.columns ? "sentence" : "came"}
      data-lit={lit ? "" : undefined}
      data-set={room ? "" : undefined}
      onKeyDown={onKeyDown}
      onFocus={(e) => {
        onFocus(e);
        if ((e.target as HTMLElement).matches(":focus-visible")) over(e);
      }}
      onBlur={() => onPoint(null)}
      onPointerOver={over}
      onPointerLeave={() => onPoint(null)}
    >
      {/* one flat list in reading order, each by its own key: a card that gets a new place is moved, not made again */}
      {view.columns
        ? [
            <i key="rule" className="lm-lab-rule" data-item="rule" aria-hidden="true" />,
            ...view.columns.flatMap((c, i) => [
              <h2 key={`part:${i}`} className="lm-lab-part" data-item={`part:${i}`} data-fly={`part:${i}`}>
                <span dir={wordsDir(c.words)}>{c.words}</span>
              </h2>,
              ...c.areas.map((a) => card(a, false)),
            ]),
            ...view.under.map((a) => card(a, true)),
          ]
        : [
            <h2 key="lead" className="lm-lab-lead" data-item="lead" title={lab.sentence}>
              <span className="lm-lab-lead__said" dir={wordsDir(lab.sentence)}>
                {lab.sentence}
              </span>
              <span className="lm-lab-lead__name" dir={wordsDir(lab.name)}>
                {lab.name}
              </span>
            </h2>,
            ...view.areas.map((a) => card(a, false)),
          ]}
      {view.ideas.length ? (
        <section key="ideas" className="lm-lab-card lm-lab-card--ideas" role="group" aria-label={t("lab.ideas")} data-item="ideas" data-card="ideas" data-across={view.columns ? "" : undefined}>
          <i className="lm-lab-card__ground" data-fly="ground:ideas" data-ground="" aria-hidden="true" />
          <h3 className="lm-lab-card__head">
            <span className="lm-lab-card__name">{t("lab.ideas")}</span>
          </h3>
          <Ideas ideas={view.ideas} marks={marks} said={said} lit={lit} tab={tab} onInto={onInto} />
        </section>
      ) : null}
    </div>
  );
}

interface CardProps {
  view: AreaView;
  /** Below all columns, over the whole width: its title stands beside its points. */
  across: boolean;
  marks: Marks;
  /** Why each point and idea is marked, in words. */
  said: ReadonlyMap<string, string>;
  /** What is lit on this card, its ids in one string: pointing at another card leaves this one as it is. */
  on: string;
  /** Something is lit, and nothing of it here. */
  far: boolean;
  fit: Fit;
  /** The one on this card that Tab comes to. */
  tabbed: string | null;
  onInto: (id: string) => void;
  picture?: PictureLoader;
}

const Card = memo(function Card({ view, across, marks, said, on, far, fit, tabbed, onInto, picture }: CardProps) {
  const { area, groups, ideas } = view;
  const more = fit.more[area.id];
  const left = more ? { n: more.n } : { n: 0 };
  const lit = new Set(on.split(" "));
  const tab = (id: string) => (id === tabbed ? 0 : -1);
  return (
    <section
      className="lm-lab-card"
      role="group"
      aria-labelledby={`lm-lab-${area.id}`}
      data-item={`area:${area.id}`}
      data-card={area.id}
      data-across={across ? "" : undefined}
      data-drawn={picture && area.picture ? "" : undefined}
      data-hue=""
      data-far={far ? "" : undefined}
      style={{ "--lm-hue": area.hue } as CSSProperties}
    >
      <i className="lm-lab-card__ground" data-fly={`ground:${area.id}`} data-ground="" aria-hidden="true" />
      {picture && area.picture ? <Picture className="lm-lab-card__picture" picture={area.picture} load={picture} /> : null}
      <h3 className="lm-lab-card__head">
        <button
          type="button"
          id={`lm-lab-${area.id}`}
          className="lm-lab-card__name"
          data-rove={area.id}
          data-fly={`name:${area.id}`}
          data-ref={area.name}
          data-draft={area.state === "draft" ? "" : undefined}
          data-new={marks.lit.has(area.id) ? "" : undefined}
          data-on={lit.has(area.id) ? "" : undefined}
          tabIndex={tab(area.id)}
          dir="auto"
          onClick={() => onInto(area.id)}
        >
          {area.name}
          {area.state === "draft" ? <Heard words={t("lab.is.draft")} /> : null}
        </button>
      </h3>
      <div className="lm-lab-card__body">
        {groups.map((g) => (
          <div key={g.name ?? ""} className="lm-lab-group" role={g.name ? "group" : undefined} aria-label={g.name ?? undefined}>
            {g.name ? (
              <span className="lm-lab-group__name" data-fly={`group:${area.id}:${g.name}`} dir="auto" aria-hidden="true">
                {g.name}
              </span>
            ) : null}
            <ul className="lm-lab-points" role="list">
              {g.points.map((p) => (
                <Point key={p.id} point={p} hidden={fit.hidden.has(p.id)} on={lit.has(p.id)} clash={marks.clash.has(p.id)} fresh={marks.lit.has(p.id)} asked={marks.asked.has(p.id)} said={said.get(p.id) ?? ""} tab={tab(p.id)} onInto={onInto} />
              ))}
            </ul>
          </div>
        ))}
        <button type="button" className="lm-lab-more" data-more="" data-rove={`more:${area.id}`} hidden={!more} tabIndex={tab(`more:${area.id}`)} onClick={() => onInto(area.id)}>
          {view.points.length === left.n ? t(more?.drafts ? "lab.drafts.n" : "lab.points", left) : t(more?.drafts ? "lab.more.drafts" : "lab.more", left)}
        </button>
        {ideas.length ? (
          <>
            <Ideas ideas={ideas} marks={marks} said={said} lit={lit} tab={tab} onInto={onInto} />
            <span className="lm-lab-count" data-idea="" data-new={ideas.some((i) => marks.lit.has(i.id)) ? "" : undefined}>
              <i className="lm-lab-dot" aria-hidden="true" />
              <span>{t("lab.ideas.n", { n: ideas.length })}</span>
            </span>
          </>
        ) : null}
      </div>
    </section>
  );
});

const Point = memo(function Point({ point, hidden, on, clash, fresh, asked, said, tab, onInto }: { point: LabPoint; hidden: boolean; on: boolean; clash: boolean; fresh: boolean; asked: boolean; said: string; tab: 0 | -1; onInto: (id: string) => void }) {
  return (
    <li data-cut={point.id} hidden={hidden}>
      <button
        type="button"
        className="lm-lab-point"
        data-rove={point.id}
        data-fly={point.id}
        data-ref={point.name}
        data-draft={point.state === "draft" ? "" : undefined}
        data-clash={clash ? "" : undefined}
        data-new={fresh ? "" : undefined}
        data-asked={asked ? "" : undefined}
        data-on={on ? "" : undefined}
        tabIndex={tab}
        onClick={() => onInto(point.id)}
      >
        <i className="lm-lab-dot" aria-hidden="true" />
        <span className="lm-lab-point__name" dir="auto">
          <span className="lm-lab-point__words">{point.name}</span>
          {clash ? <Bang /> : null}
        </span>
        {said ? <Heard words={said} /> : null}
      </button>
    </li>
  );
});

/** A mark in words, after the name it belongs to, for whoever does not see it. */
const Heard = ({ words }: { words: string }) => (
  <span className="lm-lab-sr">
    {comma()}
    {words}
  </span>
);

/** The mark of a clash, kept on the line of the name's last word. */
export const Bang = () => (
  <>
    {"\u00a0"}
    <b className="lm-lab-bang" aria-hidden="true">
      !
    </b>
  </>
);

function Ideas({ ideas, marks, said, lit, tab, onInto }: { ideas: LabIdea[]; marks: Marks; said: ReadonlyMap<string, string>; lit: ReadonlySet<string> | null; tab: (id: string) => 0 | -1; onInto: (id: string) => void }) {
  return (
    <ul className="lm-lab-points lm-lab-points--ideas" role="list">
      {ideas.map((i) => (
        <li key={i.id}>
          <button type="button" className="lm-lab-point" data-idea="" data-rove={i.id} data-fly={i.id} data-ref={i.name} data-new={marks.lit.has(i.id) ? "" : undefined} data-on={lit?.has(i.id) ? "" : undefined} tabIndex={tab(i.id)} onClick={() => onInto(i.id)}>
            <i className="lm-lab-dot" aria-hidden="true" />
            <span className="lm-lab-point__name" dir="auto">
              <span className="lm-lab-point__words">{i.name}</span>
            </span>
            <Heard words={[t("lab.is.idea"), said.get(i.id)].filter(Boolean).join(comma())} />
          </button>
        </li>
      ))}
    </ul>
  );
}
