// One project of the list: the tick, its name and what it is, when something last happened, and beside it what
// one press does. Pressed, it says all that is known of it. While another one is being joined, a press on it
// is the answer.

import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { NAME_MAX, type ManyGroup, type ManyProject } from "../../lib/contract";
import { t, type MessageKey } from "../locale/t";
import { change } from "./data";
import * as icons from "./icons";
import { againOf, GROUPS, signOf, whatOf, whenOf } from "./words";

const MOVES: Record<ManyGroup, [MessageKey, ReactNode]> = {
  going: ["many.act.going", icons.going],
  asleep: ["many.act.asleep", icons.asleep],
  done: ["many.act.done", icons.done],
};

/** The keyboard stays with a project whose row has moved, or whose buttons have gone. */
function focusOn(id: string): void {
  requestAnimationFrame(() => {
    const row = [...document.querySelectorAll<HTMLElement>(".lm-mn-row")].find((x) => x.dataset.project === id);
    row?.querySelector<HTMLElement>(".lm-mn-name")?.focus({ preventScroll: true });
  });
}

export function Row({ project: p, joining, onJoin }: { project: ManyProject; joining: ManyProject | null; onJoin: (p: ManyProject) => void }) {
  const [open, setOpen] = useState(false);
  const [naming, setNaming] = useState(false);
  const name = useRef<HTMLButtonElement>(null);
  const sign = signOf(p);
  const second = sign || whatOf(p);
  const own = !sign && !!p.line; // the project's own words run in their own direction
  const undone = p.unsaved + p.listed;
  const parts = p.parts.filter((x) => x.why === "half" || x.why === "you");
  const joinable = joining !== null && joining.id !== p.id;
  const press = () => (joinable ? onJoin(p) : setOpen(!open));
  const named = (words: string | null) => {
    setNaming(false);
    if (words && words !== p.name) void change({ act: "name", ids: [p.id], name: words });
    requestAnimationFrame(() => name.current?.focus());
  };
  return (
    <li className="lm-mn-row" data-project={p.id} data-open={open ? "" : undefined} data-joining={joining?.id === p.id ? "" : undefined} data-joinable={joinable ? "" : undefined}>
      <label className="lm-mn-tick">
        <input
          type="checkbox"
          checked={p.ticked || !!p.space_id}
          disabled={!!p.space_id}
          aria-label={t("many.tick", { name: p.name })}
          onChange={(e) => void change({ act: "tick", ids: [p.id], ticked: e.target.checked })}
        />
      </label>
      {naming ? (
        <Naming name={p.name} done={named} />
      ) : (
        <button ref={name} type="button" className="lm-mn-name" aria-expanded={joinable ? undefined : open} aria-label={joinable ? t("many.join.this", { name: p.name }) : undefined} onClick={press}>
          <span className="lm-mn-title">
            <b dir="auto">{p.name}</b>
            {p.space_id ? <i>{t("many.hers")}</i> : null}
            {parts.length ? (
              <i data-guess={parts.some((x) => x.why === "half") ? "" : undefined}>
                {t("many.folders", { n: parts.length + 1 })}
                {parts.some((x) => x.why === "half") ? ` · ${t("many.guess")}` : ""}
              </i>
            ) : null}
          </span>
          <small className="lm-mn-second" dir={own ? "auto" : undefined}>
            {second}
          </small>
        </button>
      )}
      <span className="lm-mn-when">
        {whenOf(p.last)}
        {againOf(p) ? <small>{againOf(p)}</small> : null}
        {undone ? <small>{t("many.open.n", { n: undone })}</small> : null}
      </span>
      {joining || naming || p.space_id ? null : <Acts p={p} onName={() => setNaming(true)} onJoin={() => (onJoin(p), focusOn(p.id))} />}
      {open ? <More p={p} apart={parts.length > 0} /> : null}
    </li>
  );
}

/** What one press does: the two other groups, a name, a join, and out. */
function Acts({ p, onName, onJoin }: { p: ManyProject; onName: () => void; onJoin: () => void }) {
  const one = (key: MessageKey, icon: ReactNode, press: () => void) => (
    <button key={key} type="button" title={t(key)} aria-label={t("many.act.of", { act: t(key), name: p.name })} onClick={press}>
      {icon}
    </button>
  );
  return (
    <span className="lm-mn-acts">
      {GROUPS.filter((g) => g !== p.group).map((g) => one(MOVES[g][0], MOVES[g][1], () => void change({ act: "group", ids: [p.id], group: g }).then(() => focusOn(p.id))))}
      {one("many.act.name", icons.name, onName)}
      {one("many.act.join", icons.join, onJoin)}
      {one("many.act.out", icons.out, () => void change({ act: "out", ids: [p.id] }))}
    </span>
  );
}

/** Its name in a field: Enter or leaving it keeps the new one, Escape the old. */
function Naming({ name, done }: { name: string; done: (words: string | null) => void }) {
  const [words, setWords] = useState(name);
  const over = useRef(false);
  const end = (kept: string | null) => {
    if (over.current) return;
    over.current = true;
    done(kept);
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === "Enter") end(words.trim());
    if (e.key === "Escape") {
      e.stopPropagation(); // the page has its own Escape
      end(null);
    }
  };
  return (
    <input className="lm-pl-input lm-mn-naming" aria-label={t("many.name.label")} dir="auto" value={words} maxLength={NAME_MAX} autoFocus onFocus={(e) => e.target.select()} onChange={(e) => setWords(e.target.value)} onKeyDown={key} onBlur={() => end(words.trim())} />
  );
}

/** All that is known of it. */
function More({ p, apart }: { p: ManyProject; apart: boolean }) {
  const what = signOf(p) ? whatOf(p) : ""; // else it stands above already, whole
  const open = [p.unsaved ? t("many.more.unsaved", { n: p.unsaved }) : "", p.listed ? t("many.more.listed", { n: p.listed }) : ""].filter(Boolean);
  return (
    <div className="lm-mn-more">
      {what ? <p dir={p.line ? "auto" : undefined}>{what}</p> : null}
      <ul>
        {(open.length ? open : [t("many.more.nothing")]).map((x) => (
          <li key={x}>{x}</li>
        ))}
        {p.unread ? <li>{t("many.more.unread")}</li> : null}
        {p.parts.map((x) => (
          <li key={x.folder}>{t(`many.part.${x.why}`, { name: x.name })}</li>
        ))}
        <li>{t("many.more.folder", { folder: p.folder })}</li>
      </ul>
      {apart ? (
        <button type="button" className="lm-btn" onClick={() => void change({ act: "split", ids: [p.id] })}>
          {t("many.split")}
        </button>
      ) : null}
    </div>
  );
}
