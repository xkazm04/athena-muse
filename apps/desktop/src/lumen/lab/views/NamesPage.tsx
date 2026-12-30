// The page behind a number: every name it counts, by area, with its reason and what can be done about it, over the
// view as every page is. The names are one Tab stop and the arrows walk them; what can be done stands behind each.

import { Fragment, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import type { Lab, LabChange, LabRound } from "../../../lib/contract";
import { t } from "../../locale/t";
import { halves } from "../AreaPage";
import type { Room } from "../room";
import { ideaOf, nameOf, pointOf } from "../model";
import { LIST_STEPS, Page } from "../Page";
import { useRoving } from "../roving";
import { useSettled } from "../mind/settled";
import { takeOutWords } from "../words";
import type { Again, Was } from "./again";
import { besides } from "./before";
import { reword, takeOut } from "./hand";
import { listKey, rowsOf, type ListOf, type Row } from "./names";
import { titleOf, WHY } from "./names.words";
import type { Reach } from "./reach";
import { dropHalf, placeOf } from "./half";
import { Reword } from "./Reword";
import "./names.css";


export interface NamesPageProps {
  lab: Lab;
  reach: Reach;
  again: Again;
  was?: Was;
  of: ListOf;
  room: Room | null;
  turn: string;
  /** A change is on its way: nothing else is taken until it is back. */
  waits: boolean;
  focus?: string;
  onInto: (id: string) => void;
  onOut: () => void;
  outWords?: string;
  onHolds: (ids: readonly string[]) => void;
  onKeep?: (ids: string[], keep: boolean) => void;
  onIdea?: (id: string, take: boolean) => void;
  onChange?: (changes: LabChange[]) => Promise<LabRound | null>;
}

export function NamesPage({ lab, reach, again, was, of, room, turn, waits, focus, onInto, onOut, outWords, onHolds, onKeep, onIdea, onChange }: NamesPageProps) {
  const areas = useMemo(() => rowsOf(lab, reach, again, of), [lab, reach, again, of]);
  const all = useMemo(() => areas.flatMap((a) => a.rows), [areas]);
  const ids = useMemo(() => all.map((r) => r.id), [all]);
  const list = useRef<HTMLDivElement>(null);
  const { tab, onKeyDown, onFocus } = useRoving(list, ids);
  const [rewords, setRewords] = useState<string | null>(null);
  const title = titleOf(of, all.length);
  // the list opens over the map, and rows move up as others go: what has just come under a resting hand takes no press
  const meant = useSettled(ids.join());
  const act = (does: () => void) => (e: MouseEvent) => void (!waits && meant(e) && does());
  const out = new Set(lab.out.map((o) => o.id));
  const names = (of_: readonly string[]) => of_.flatMap((id) => nameOf(lab, id) ?? []);
  const why = (row: Row): string[] => {
    if (of === "again") {
      const gone = names(row.about.filter((id) => out.has(id)));
      const changed = names(row.about.filter((id) => !out.has(id)));
      return [...(gone.length ? [WHY.gone(gone)] : []), ...(changed.length ? [WHY.changed(changed)] : [])];
    }
    if (of === "clash") return [WHY.against(names(row.about)), ...lab.clashes.filter((c) => c.a === row.id || c.b === row.id).map((c) => c.why)];
    const text = ideaOf(lab, row.id)?.text ?? pointOf(lab, row.id)?.text ?? "";
    return [halves(text)[0]];
  };
  /** The old words beside the new ones: whether a decision still holds hangs on them. They are long, so they open when asked for. */
  const became = (row: Row) => (of === "again" ? besides(lab, was, row.about) : []);
  const acts = (row: Row): ReactNode => {
    if (of === "again")
      return (
        <>
          <Act of={row} tab={tab(row.id)} words={t("lab.list.holds")} main waits={waits} onAct={act(() => onHolds([row.id]))} />
          <Act of={row} tab={tab(row.id)} words={t("lab.list.reword")} waits={waits} onAct={act(() => setRewords(row.id))} />
          <Act of={row} tab={tab(row.id)} words={takeOutWords(new Set(reach.by.get(row.id)).size, reach.weight.get(row.id) ?? 0)} waits={waits} onAct={act(() => void onChange?.([takeOut(row.id)]))} />
        </>
      );
    if (row.kind === "idea")
      return onIdea ? (
        <>
          <Act of={row} tab={tab(row.id)} words={t("lab.list.take")} main waits={waits} onAct={act(() => onIdea(row.id, true))} />
          <Act of={row} tab={tab(row.id)} words={t("lab.list.no")} waits={waits} onAct={act(() => onIdea(row.id, false))} />
        </>
      ) : null;
    if (row.draft && of === "drafts")
      return onKeep ? (
        <>
          <Act of={row} tab={tab(row.id)} words={t("lab.list.keep")} main waits={waits} onAct={act(() => onKeep([row.id], true))} />
          <Act of={row} tab={tab(row.id)} words={t("lab.list.leave")} waits={waits} onAct={act(() => onKeep([row.id], false))} />
        </>
      ) : null;
    return null;
  };
  // what was done takes its row away: the keyboard goes on from the next name, where the arrows left it
  const kept = useRef(false);
  useEffect(() => {
    if (kept.current && document.activeElement === document.body) list.current?.querySelector<HTMLElement>('[data-rove][tabindex="0"]')?.focus({ preventScroll: false });
  }, [ids]);
  /** Never where the map under the list has its own buttons: a second press meant for one of those would land here. */
  const atOnce =
    all.length > 1 && of === "again" ? (
      <button type="button" className="lm-btn" disabled={waits} onClick={act(() => onHolds(ids))}>
        {t("lab.list.holds.all", { n: all.length })}
      </button>
    ) : all.length > 1 && of === "drafts" && onKeep ? (
      <button type="button" className="lm-btn" disabled={waits} onClick={act(() => onKeep([...ids], true))}>
        {t("lab.list.keep.all", { n: all.length })}
      </button>
    ) : null;
  return (
    <Page
      label={title}
      kind="list"
      steps={LIST_STEPS}
      room={room}
      says={`${lab.rev}:${turn}:${listKey(of)}:${rewords ?? ""}`}
      out={outWords ?? t("lab.out")}
      onOut={onOut}
      focus={focus ?? ids[0]}
    >
      <header className="lm-lab-page__head">
        <h2 className="lm-lab-page__name">{title}</h2>
        {atOnce}
      </header>
      <div
        ref={list}
        className="lm-lab-texts lm-names"
        onKeyDown={(e: KeyboardEvent) => ((e.target as HTMLElement).tagName === "TEXTAREA" ? undefined : onKeyDown(e))}
        onFocus={(e) => {
          kept.current = true;
          onFocus(e);
        }}
      >
        {areas.map(({ area, rows }) => (
          <Fragment key={area?.id ?? ""}>
            <h3 className="lm-lab-texts__group" data-hue={area ? "" : undefined} style={area ? ({ "--lm-hue": area.hue } as React.CSSProperties) : undefined} dir="auto">
              {area?.name ?? t("lab.list.elsewhere")}
              <small>{rows.length}</small>
            </h3>
            <ul className="lm-lab-texts__list" role="list">
              {rows.map((row) => (
                <li key={row.id} className="lm-names__row">
                  <button type="button" className="lm-lab-text" data-rove={row.id} data-ref={row.name} data-idea={row.kind === "idea" ? "" : undefined} data-draft={row.draft ? "" : undefined} tabIndex={tab(row.id)} onClick={() => onInto(row.id)}>
                    <span className="lm-lab-text__name">
                      <i className="lm-lab-dot" aria-hidden="true" />
                      <span className="lm-lab-point__words" dir="auto">
                        {row.name}
                      </span>
                      {row.draft && of !== "drafts" ? <small className="lm-lab-tag">{t("lab.draft")}</small> : null}
                    </span>
                    {why(row).map((line) => (
                      <span key={line} className="lm-lab-text__says" dir="auto">
                        {line}
                      </span>
                    ))}
                  </button>
                  {became(row).length ? (
                    <details className="lm-names__was">
                      <summary tabIndex={tab(row.id)}>{t("lab.list.whatChanged")}</summary>
                      {became(row).map((side) => (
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
                    </details>
                  ) : null}
                  {rewords === row.id ? (
                    <Reword
                      of={pointOf(lab, row.id)!}
                      where={placeOf(lab.space_id, row.id, "words")}
                      waits={waits}
                      onDone={(words) => {
                        setRewords(null);
                        const change = reword(pointOf(lab, row.id)!, words);
                        if (!change) return dropHalf(placeOf(lab.space_id, row.id, "words"));
                        void onChange?.([change]).then((done) => done && dropHalf(placeOf(lab.space_id, row.id, "words")));
                      }}
                      onLeave={() => setRewords(null)}
                    />
                  ) : (
                    <span className="lm-names__acts">{acts(row)}</span>
                  )}
                </li>
              ))}
            </ul>
          </Fragment>
        ))}
        {all.length ? null : <p className="lm-lab-none">{t("lab.list.none")}</p>}
      </div>
    </Page>
  );
}

/** `tab`: only the name the arrows stand on has its acts in the Tab order, so a long list is no long way. */
function Act({ of, tab, words, main, waits, onAct }: { of: Row; tab: 0 | -1; words: string; main?: boolean; waits: boolean; onAct: (e: MouseEvent) => void }) {
  return (
    <button type="button" className="lm-link" tabIndex={tab} data-main={main ? "" : undefined} aria-disabled={waits ? true : undefined} aria-label={`${words}: ${of.name}`} onClick={onAct}>
      {words}
    </button>
  );
}
