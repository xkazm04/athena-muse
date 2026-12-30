// A point's own page, an idea's, or that of what was taken out: what it says, whole, and in sentences what it rests on and what rests on
// it, where it comes from, and what it clashes with. Every name on it leads to that point's page.

import { Fragment, useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import type { Lab, LabChange, LabLink, LabOrigin, LabRound } from "../../lib/contract";
import { t, type MessageKey } from "../locale/t";
import { Facts } from "./Account";
import type { Room } from "./room";
import { areaOf, homeOf, ideaOf, nameOf, pointOf, tiesOf, viewOf, type Marks } from "./model";
import { AREA_STEPS, Page, readingIn } from "./Page";
import { NOT_READ, type Again, type Was } from "./views/again";
import { besides } from "./views/before";
import { dropHalf, placeOf } from "./views/half";
import { reword, takeOut } from "./views/hand";
import { Reword } from "./views/Reword";
import { reachOf } from "./views/reach";
import { HEAD, whyOf } from "./mind/walk";
import { takeOutWords, wouldWords } from "./words";

const FROM: Record<LabOrigin, MessageKey> = { person: "lab.from.person", athena: "lab.from.athena", page: "lab.from.page" };

interface Common {
  lab: Lab;
  id: string;
  room: Room | null;
  turn: string;
  onOut: () => void;
  /** The app's smallest letters, in px. */
  floor?: number;
  /** Where that leads, when it is not its card. */
  outWords?: string;
  /** Puts it into the question box, to say something about it. */
  onAbout?: (id: string) => void;
}
export interface PointPageProps extends Common {
  marks: Marks;
  onInto: (id: string) => void;
  onKeep?: (ids: string[], keep: boolean) => void;
  /** What waits for another look, and what it said before. */
  again?: Again;
  was?: Was;
  /** A change is on its way: nothing else is taken until it is back. */
  waits?: boolean;
  onHolds?: (ids: readonly string[]) => void;
  onChange?: (changes: LabChange[]) => Promise<LabRound | null>;
}

export function PointPage({ lab, id, marks, room, turn, onInto, onOut, outWords, onKeep, onAbout, again = NOT_READ, was, waits = false, onHolds, onChange, floor = 12 }: PointPageProps) {
  const [rewords, setRewords] = useState(false);
  const about = again.get(id);
  const where = placeOf(lab.space_id, id, "words");
  const reach = useMemo(() => reachOf(lab), [lab]);
  const { two, steps } = useMemo(() => readingIn(room?.width ?? 0, floor), [room?.width, floor]);
  const point = pointOf(lab, id)!;
  const area = areaOf(lab, point.area)!;
  const { on, by } = tiesOf(lab, id);
  const clashes = lab.clashes.filter((c) => c.a === id || c.b === id);
  // its neighbours in the order of the canvas
  const [before, after] = useMemo(() => {
    const all = viewOf(lab).areas.flatMap((a) => a.groups.flatMap((g) => g.points));
    const i = all.findIndex((p) => p.id === id);
    return [all[i - 1], all[i + 1]];
  }, [lab, id]);
  const turnTo = (e: KeyboardEvent<HTMLElement>) => {
    if ((e.target as Element).closest("input, textarea")) return;
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    // on to the next as the page reads: under Arabic that is to the left
    const forward = document.documentElement.dir === "rtl" ? "ArrowLeft" : "ArrowRight";
    const to = e.key === forward ? after : e.key === "ArrowLeft" || e.key === "ArrowRight" ? before : undefined;
    if (!to) return;
    e.preventDefault();
    onInto(to.id);
  };
  const draft = point.state === "draft";
  return (
    <Page
      label={point.name}
      hue={area.hue}
      kind="point"
      steps={steps}
      room={room}
      says={`${lab.rev}:${turn}:${rewords}:${about?.join() ?? ""}`}
      out={outWords ?? t("lab.out.area", { area: area.name })}
      onOut={onOut}
      onKeyDown={turnTo}
      acts={
        <>
          {about && onHolds ? (
            <button type="button" className="lm-btn" disabled={waits} onClick={() => onHolds([id])}>
              {t("lab.says.walk.holds")}
            </button>
          ) : null}
          {draft && onKeep ? (
            <>
              <button type="button" className="lm-btn" onClick={() => onKeep([id], true)}>
                {t("lab.keep")}
              </button>
              <button type="button" className="lm-btn" onClick={() => onKeep([id], false)}>
                {t("lab.leave")}
              </button>
            </>
          ) : null}
          {onAbout ? (
            <button type="button" className="lm-btn" onClick={() => onAbout(id)}>
              {t("lab.about")}
            </button>
          ) : null}
          {onChange ? (
            <>
              <button type="button" className="lm-btn" disabled={waits || rewords} onClick={() => setRewords(true)}>
                {t("lab.map.rewrite")}
              </button>
              {draft ? null : (
                <button type="button" className="lm-btn" disabled={waits} onClick={() => void onChange([takeOut(id)])}>
                  {takeOutWords(new Set(reach.by.get(id)).size, reach.weight.get(id) ?? 0)}
                </button>
              )}
            </>
          ) : null}
        </>
      }
    >
      <div className="lm-lab-one" data-two={two ? "" : undefined}>
        <article className="lm-lab-one__main">
          {about ? (
            <div className="lm-lab-one__clash">
              <b>{t(HEAD.again)}</b>
              {whyOf("again", { about, why: "" }, lab).map((w) => (
                <p key={w} dir="auto">
                  {w}
                </p>
              ))}
              {besides(lab, was, about).map((side) => (
                <p key={`${side.of}/${side.is}`} dir="auto">
                  <small>{t(`lab.list.${side.is}`)}</small>{" "}
                  {side.words.map((p, i) => (
                    <Fragment key={i}>
                      {i ? " " : null}
                      {p.own ? <b>{p.words}</b> : p.words}
                    </Fragment>
                  ))}
                </p>
              ))}
            </div>
          ) : null}
          <h2 className="lm-lab-page__name" data-asked={marks.asked.has(id) ? "" : undefined} dir="auto">
            <span className="lm-lab-point__words">{point.name}</span>
          </h2>
          {rewords ? (
            <Reword
              of={point}
              where={where}
              waits={waits}
              onDone={(words) => {
                setRewords(false);
                const change = reword(point, words);
                if (!change) return dropHalf(where);
                void onChange?.([change]).then((done) => done && dropHalf(where));
              }}
              onLeave={() => setRewords(false)}
            />
          ) : (
            <p className="lm-lab-one__says" dir="auto">
              {point.text}
            </p>
          )}
          <Facts lab={lab} point={point} />
          {clashes.map((c) => {
            const other = c.a === id ? c.b : c.a;
            return (
              <div key={c.id} className="lm-lab-one__clash">
                <Named name={t("lab.clash", { name: nameOf(lab, other) ?? "" })} onClick={() => onInto(other)} bad />
                <p dir="auto">{c.why}</p>
              </div>
            );
          })}
          {point.like ? <p className="lm-lab-one__like">{t("lab.like", { like: point.like })}</p> : null}
          <p className="lm-lab-one__from">
            {draft ? <span className="lm-lab-tag">{t("lab.draft")}</span> : null}
            {t(point.fact ? (point.origin === "person" ? "lab.fact.person" : "lab.fact.is") : FROM[point.origin])}
          </p>
          {point.sources?.length ? (
            <div className="lm-lab-one__sources">
              <h3>{t("lab.sources")}</h3>
              <ul role="list">
                {point.sources.map((s) => (
                  <li key={s.url}>
                    <a href={s.url} target="_blank" rel="noreferrer" dir="auto">
                      {s.title}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </article>
        <aside className="lm-lab-one__ties">
          <Ties title={t("lab.on")} links={on} other={(l) => l.on} lab={lab} onInto={onInto} />
          <Ties title={t("lab.by")} links={by} other={(l) => l.point} lab={lab} onInto={onInto} />
          {by.length ? null : <p className="lm-lab-none">{t(on.length ? "lab.mind.carries.none" : "lab.free")}</p>}
        </aside>
        <nav className="lm-lab-one__turn">
          {before ? <Named name={t("lab.prev", { name: before.name })} onClick={() => onInto(before.id)} /> : <span />}
          {after ? <Named name={t("lab.next", { name: after.name })} onClick={() => onInto(after.id)} /> : null}
        </nav>
      </div>
    </Page>
  );
}

function Named({ name, onClick, bad }: { name: string; onClick: () => void; bad?: boolean }) {
  return (
    <button type="button" className="lm-lab-named" data-bad={bad ? "" : undefined} dir="auto" onClick={onClick}>
      {name}
    </button>
  );
}

function Ties({ title, links, other, lab, onInto }: { title: string; links: LabLink[]; other: (l: LabLink) => string; lab: Lab; onInto: (id: string) => void }): ReactNode {
  if (!links.length) return null;
  return (
    <section className="lm-lab-ties">
      <h3>{title}</h3>
      <ul role="list">
        {links.map((l) => {
          const id = other(l);
          return (
            <li key={id}>
              <Named name={nameOf(lab, id) ?? ""} onClick={() => onInto(id)} />
              <p dir="auto">{l.why}</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export interface IdeaPageProps extends Common {
  onIdea?: (id: string, take: boolean) => void;
}

/** An idea's page: what it is, and in sentences what would change if it came in. */
export function IdeaPage({ lab, id, room, turn, onOut, outWords, onIdea, onAbout, floor = 12 }: IdeaPageProps) {
  const { two, steps } = useMemo(() => readingIn(room?.width ?? 0, floor), [room?.width, floor]);
  const idea = ideaOf(lab, id)!;
  const home = homeOf(idea, lab);
  const area = home ? areaOf(lab, home) : undefined;
  const would = [...new Set(idea.changes.flatMap((c) => wouldWords(lab, idea.changes, c) ?? []))];
  return (
    <Page
      label={idea.name}
      hue={area?.hue}
      kind="idea"
      steps={steps}
      room={room}
      says={`${lab.rev}:${turn}`}
      out={outWords ?? (area ? t("lab.out.area", { area: area.name }) : t("lab.out"))}
      onOut={onOut}
      acts={
        <>
          {onIdea ? (
            <>
              <button type="button" className="lm-btn" onClick={() => onIdea(id, true)}>
                {t("lab.idea.take")}
              </button>
              <button type="button" className="lm-btn" onClick={() => onIdea(id, false)}>
                {t("lab.idea.refuse")}
              </button>
            </>
          ) : null}
          {onAbout ? (
            <button type="button" className="lm-btn" onClick={() => onAbout(id)}>
              {t("lab.about")}
            </button>
          ) : null}
        </>
      }
    >
      <div className="lm-lab-one" data-two={two ? "" : undefined}>
        <article className="lm-lab-one__main">
          <h2 className="lm-lab-page__name" dir="auto">
            {idea.name}
          </h2>
          <p className="lm-lab-one__says" dir="auto">
            {idea.text}
          </p>
          <p className="lm-lab-one__from">{t("lab.idea.open")}</p>
        </article>
        {would.length ? (
          <aside className="lm-lab-one__ties">
            <section className="lm-lab-ties">
              <h3>{t("lab.idea.would")}</h3>
              <ul role="list">
                {would.map((w) => (
                  <li key={w}>
                    <p dir="auto">{w}</p>
                  </li>
                ))}
              </ul>
            </section>
          </aside>
        ) : null}
      </div>
    </Page>
  );
}

/** What was taken out, each with why: nothing is gone for good, and any of it can be asked back in words. */
export function OutPage({ lab, room, turn, onOut, onBack }: { lab: Lab; room: Room | null; turn: string; onOut: () => void; onBack?: (id: string) => void }) {
  return (
    <Page label={t("lab.taken.title")} kind="out" steps={AREA_STEPS} room={room} says={`${lab.rev}:${turn}`} out={t("lab.out")} onOut={onOut}>
      <header className="lm-lab-page__head">
        <h2 className="lm-lab-page__name">{t("lab.taken.title")}</h2>
      </header>
      <ul className="lm-lab-texts" role="list">
        {lab.out.map((o) => (
          <li key={o.id} className="lm-lab-gone">
            <p className="lm-lab-text__name" dir="auto">
              {o.name}
            </p>
            <p className="lm-lab-text__says" dir="auto">
              {o.why}
            </p>
            {onBack ? (
              <button type="button" className="lm-link" aria-label={t("lab.taken.back.name", { name: o.name })} onClick={() => onBack(o.id)}>
                {t("lab.taken.back")}
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </Page>
  );
}
