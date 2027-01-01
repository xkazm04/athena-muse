// A project added from a folder that has a page of its own: the page, or the work view, one press apart (ADR 0240). Which of the
// two it opens on is the person's to say, for each project. Which app the page is from stands quietly beside it, with the one
// before. What a press in the page leads to opens here: a signature's card, a run, a goal. A page that does not open, or stops,
// leaves the work view, and a line says why.

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import * as api from "../../lib/api";
import type { FrontFirst, FrontKind, FrontTicket, FrontView, SpaceSummary } from "../../lib/contract";
import { refusal, said } from "../locale/said";
import { t } from "../locale/t";
import type { Led } from "../openwork/model";
import { usePageHere } from "../pages/here";
import { since, stamp as moment } from "../places/load";
import { useLumen } from "../shell/api";
import { openSheet } from "../shell/state";
import { FrontFrame, type Failed } from "./FrontFrame";
import { useOther } from "./read";
import "./front.css";

/** So long a line about what happened stands. */
const NOTE_MS = 9000;

export interface FrontStageProps {
  project: SpaceSummary;
  view: FrontView;
  onView: (view: FrontView) => void;
  /** The work view. `ways`: what stands in its head to come to the page; `line`: what is said above it. */
  work: (ways: ReactNode, line: ReactNode, led: Led | null) => ReactNode;
}

export function FrontStage({ project, view, onView, work }: FrontStageProps) {
  const [at, setAt] = useState<FrontFirst>(view.first), [failed, setFailed] = useState<Failed | null>(null), [led, setLed] = useState<Led | null>(null);
  const [note, setNote] = useState(""), [undo, setUndo] = useState<number | null>(null);
  const { id } = project, closed = project.phase === "closed", version = view.version, n = version?.n ?? 0;
  const standing = useRef(n);
  standing.current = n;
  useEffect(() => setFailed(null), [n]); // another page is tried anew
  useEffect(() => {
    if (!note) return;
    const gone = setTimeout(() => setNote(""), NOTE_MS);
    return () => clearTimeout(gone);
  }, [note]);

  const change = useCallback(async (doing: Promise<FrontView>, then?: () => void) => {
    try {
      onView(await doing);
      then?.();
    } catch (e) {
      setNote(refusal(e, t("front.problem")));
    }
  }, [onView]);
  const go = (to: FrontFirst) => (setLed(null), setFailed(null), setAt(to));
  /** The one before, or none at all. What stood can be had again while nothing else was done. */
  const back = (to?: number) => {
    const was = version?.back_to ?? version?.n ?? view.taken_off?.n ?? null;
    void change(api.frontBack(id, to), () => setUndo(undo === null ? was : null));
  };
  const ask = async (kind: FrontKind, of: string) => {
    if (kind === "work") return go("work");
    try {
      const to = await api.frontLeads(id, kind, of);
      if (to.kind === "card") return openSheet(to.id);
      setLed(to.kind === "work" ? null : { kind: to.kind, id: to.id });
      setAt("work");
    } catch (e) {
      setNote(refusal(e, t("front.problem")));
    }
  };

  const page = !!version && at === "page" && !failed;
  const first = at !== view.first && version ? (
    <button type="button" className="lm-front__quiet" onClick={() => void change(api.frontFirst(id, at))}>
      {t("front.first")}
    </button>
  ) : null;
  const again = undo !== null && undo !== (version?.back_to ?? version?.n) ? (
    <button type="button" className="lm-front__quiet" onClick={() => back(undo)}>{t("front.undo")}</button>
  ) : null;

  if (!page) {
    const ways = version ? (
      <span className="lm-front__ways">{first}<Switch at="work" onGo={go} /></span>
    ) : view.taken_off && !closed ? (
      <button type="button" className="lm-front__quiet" onClick={() => back(view.taken_off!.n)}>{t("front.putBack")}</button>
    ) : null;
    const line = failed ? (
      <p className="lm-front__line" role="alert">
        <span dir="auto">{t(`front.failed.${failed.why}`, { why: failed.words ?? "" })}</span>
        <button type="button" onClick={() => go("page")}>{t("front.again")}</button>
        {view.before && !closed ? <button type="button" onClick={() => back()}>{t("front.before")}</button> : null}
      </p>
    ) : note ? (
      <p className="lm-front__line" role="status" dir="auto">{note}</p>
    ) : null;
    return work(ways, line, led);
  }
  return (
    <FrontPage
      key={id} project={project} view={view} note={note} onAsk={(kind, of) => void ask(kind, of)} onFailed={setFailed}
      switcher={<Switch at="page" onGo={go} />} first={first} again={again}
      onBack={closed ? undefined : () => back(view.before ? undefined : 0)}
    />
  );
}

/** Page and work view, side by side in the same order wherever the person is. */
function Switch({ at, onGo }: { at: FrontFirst; onGo: (to: FrontFirst) => void }) {
  return (
    <span className="lm-seg lm-front__switch" role="group" aria-label={t("front.switch")}>
      {(["page", "work"] as const).map((one) => (
        <button key={one} type="button" aria-pressed={one === at} onClick={() => one !== at && onGo(one)}>{t(`front.switch.${one}`)}</button>
      ))}
    </span>
  );
}

interface FrontPageProps {
  project: SpaceSummary;
  view: FrontView;
  note: string;
  onAsk: (kind: FrontKind, of: string) => void;
  onFailed: (failed: Failed) => void;
  switcher: ReactNode;
  first: ReactNode;
  again: ReactNode;
  onBack?: () => void;
}

function FrontPage({ project, view, note, onAsk, onFailed, switcher, first, again, onBack }: FrontPageProps) {
  usePageHere(); // the shell draws no head over it
  const { palette } = useLumen();
  const version = view.version!, { id, name } = project;
  /** The looks at it that stand over each other: the one that is seen, and one with newer data that is still opening. */
  const [looks, setLooks] = useState<{ key: string; n: number }[]>([{ key: `${version.n}:0`, n: version.n }]);
  const [given, setGiven] = useState<FrontTicket | null>(null), [newer, setNewer] = useState(false), [left, setLeft] = useState(false);
  const touched = useRef(false), count = useRef(0);
  const open = useCallback((n: number) => setLooks((all) => [...all.slice(0, 1), { key: `${n}:${++count.current}`, n }]), []);
  const ready = (key: string, ticket: FrontTicket) => {
    setLooks((all) => (all.some((l) => l.key === key) ? all.filter((l) => l.key === key) : all));
    setGiven(ticket);
    setNewer(false);
    touched.current = false;
  };
  const shown = useRef(version.n);
  useEffect(() => {
    if (shown.current === version.n) return;
    shown.current = version.n;
    setLooks([{ key: `${version.n}:${++count.current}`, n: version.n }]); // another page: nothing of the one before is left
    setGiven(null);
  }, [version.n]);
  // what it was given is another by now: laid in at once while nobody has touched the page, else offered
  useOther(id, given?.stamp, () => (touched.current ? setNewer(true) : open(version.n)));

  const from = t(version.back_to ? "front.from.back" : "front.from", { app: version.by, when: since(version.made) });
  const gone = given?.left_out ?? [], more = (given?.left_out_n ?? gone.length) - gone.length;
  return (
    <div className="lm-front">
      <div className="lm-front__bar">
        <span className="lm-front__told">
          <span className="lm-front__from" title={`${from} ${moment(version.made)}`}>{from}</span>
          {again ?? (onBack ? <button type="button" className="lm-front__quiet" onClick={onBack}>{t(view.before ? "front.before" : "front.off")}</button> : null)}
          {newer ? <button type="button" className="lm-front__new" onClick={() => open(version.n)}>{t("front.newer")}</button> : null}
          {given?.problem ? <span className="lm-front__warn" title={said(given.problem, given.problem_code)}>{t("front.unread")}</span> : null}
          {gone.length && !given?.problem ? (
            <button type="button" className="lm-front__quiet" aria-expanded={left} onClick={() => setLeft(!left)}>{t("front.left", { n: gone.length + more })}</button>
          ) : null}
        </span>
        {first}
        {switcher}
      </div>
      {left && gone.length ? (
        <ul className="lm-front__left" onKeyDown={(e) => e.key === "Escape" && setLeft(false)}>
          {gone.map((one) => (
            <li key={one.path}><bdi dir="ltr">{one.path}</bdi> <span>{said(one.why, one.why_code)}</span></li>
          ))}
          {more > 0 ? <li>{t("front.left.more", { n: more })}</li> : null}
        </ul>
      ) : null}
      <div className="lm-front__in">
        {looks.map((look) => (
          <FrontFrame
            key={look.key} space={id} n={look.n} title={t("front.title", { name })} look={palette === "pearl" ? "light" : "dark"}
            onReady={(ticket) => ready(look.key, ticket)} onTouched={() => void (touched.current = true)} onAsk={onAsk} onFailed={onFailed}
          />
        ))}
        <p className="lm-page__note" role="status" dir="auto" hidden={!note}>{note}</p>
      </div>
    </div>
  );
}
