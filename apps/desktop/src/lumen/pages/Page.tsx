// A project's own page in its place: hers in the frame, or the plain view while she has written none. The window's own
// things stand beside it: the project's name, Find, and the last thing done with its Undo.

import { useCallback, useEffect, useRef, useState, type FC } from "react";
import * as api from "../../lib/api";
import type { PageActBody, PageActed, PageCarried, PageRecord, PageSaid, PageView } from "../../lib/contract";
import { useMain } from "../../main/store";
import { refusal } from "../locale/said";
import { t } from "../locale/t";
import { useLumen } from "../shell/api";
import { Find } from "./Find";
import { Frame } from "./frame/Frame";
import { usePageHere } from "./here";
import { Plain } from "./Plain";
import { Say } from "./Say";
import { Take } from "./Take";
import { useTaking } from "./taking";

export interface PageProps {
  space: string;
  name: string;
  view: PageView;
  /** A newer view came with an answer; an event brings one too. */
  onView: (view: PageView) => void;
  /** Words for her conversation: what was typed here and does not belong to the page. */
  onAsk: (words: string) => void;
  /** Goes up when something outside the page put records into the project. */
  beat?: number;
}

/** So long the last thing done stands with its Undo. */
const DONE_MS = 12_000;
/** So often the window looks whether it is another day. */
const DAY_MS = 60_000;

const dayNow = () => {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((x) => String(x).padStart(2, "0")).join("-");
};

/** Today while the page stays open, once it is no more the day it was opened on. */
function useLaterDay(): string | undefined {
  const first = useRef(dayNow());
  const [day, setDay] = useState<string>();
  useEffect(() => {
    const look = setInterval(() => dayNow() !== (day ?? first.current) && setDay(dayNow()), DAY_MS);
    return () => clearInterval(look);
  }, [day]);
  return day;
}

type Said = { words: string; undo?: number };

export const Page: FC<PageProps> = ({ space, name, view, onView, onAsk, beat = 0 }) => {
  const { palette } = useLumen();
  const navigate = useMain((s) => s.navigate);
  const [said, setSaid] = useState<Said | null>(null);
  const [finds, setFinds] = useState(false), [takes, setTakes] = useState(false), taking = useTaking(space);
  const [go, setGo] = useState<{ to: string }>();
  const [fresh, setFresh] = useState<{ rows: PageRecord[]; removed: string[] }>();
  const [round, setRound] = useState(0);
  const [stuck, setStuck] = useState(false);
  /** Said by the page when it stands somewhere: it opens a record by its name, and the corners of its line of places are free. */
  const [stands, setStands] = useState<{ places: boolean } | null>(null);
  /** What the person had pointed at when a page put words into the box, and the lines before the last one. */
  const [about, setAbout] = useState<string[]>([]), [entered, setEntered] = useState(0), [undone, setUndone] = useState(0), before_ = useRef<number[]>([]);
  const last = useRef<number>(0), box = useRef<HTMLDivElement>(null), day = useLaterDay();
  const { version } = view;
  usePageHere();
  useEffect(() => {
    if (!said) return;
    const gone = setTimeout(() => setSaid(null), DONE_MS);
    return () => clearTimeout(gone);
  }, [said]);
  const n = version?.n ?? 0;
  useEffect(() => (setStuck(false), setStands(null)), [n]);

  const reread = useCallback(async () => onView(await api.spacePage(space)), [space, onView]);
  /** Rules or the page itself changed: it is read and opened again. */
  const anew = useCallback(async () => {
    await reread();
    setRound((r) => r + 1);
  }, [reread]);

  // What was put in from outside is on the page when it is opened again: at once, unless somebody is at it.
  const seen = useRef(beat);
  useEffect(() => {
    if (seen.current === beat || !version) return void (seen.current = beat);
    const open = () => {
      if (box.current?.contains(document.activeElement)) return;
      seen.current = beat;
      setRound((r) => r + 1);
    };
    open();
    window.addEventListener("focus", open);
    return () => window.removeEventListener("focus", open);
  }, [beat, version]);

  const act = async (body: PageActBody): Promise<PageActed> => {
    const acted = await api.actOnPage(space, body);
    if (acted.change) {
      last.current = acted.change;
      before_.current = [];
      setEntered(acted.change);
      setSaid({ words: body.says || t("frame.own.done"), undo: acted.change });
    }
    if (!version) await reread();
    return acted;
  };
  const undo = async (line = last.current) => {
    if (!line) return setSaid({ words: t("frame.own.nothing") });
    try {
      const acted = await api.undoOnPage(space, line);
      setUndone(line);
      if (last.current === line) last.current = before_.current.pop() ?? 0;
      setSaid({ words: t("frame.own.undone") });
      if (acted.anew) await anew();
      else if (version) setFresh({ rows: acted.rows, removed: acted.removed });
      else await reread();
    } catch (e) {
      setSaid({ words: refusal(e, t("frame.not_kept.other")) });
    }
  };
  /** What she changed, with a sentence or behind an entry: it lights up on the open page, and Undo takes it back first. */
  const changed = async (what: PageSaid | PageCarried) => {
    setSaid(null);
    setAbout([]);
    if (what.change) {
      if (last.current) before_.current.push(last.current);
      last.current = what.change;
    }
    if ("page" in what && what.page) await reread(); // it is tried first; until then the page stays
    if ("stands" in what && what.stands.length) await anew();
    else if (version) setFresh({ rows: what.rows, removed: what.removed });
    else await reread();
  };
  const before = async () => {
    try {
      const older = (await api.pageVersions(space)).find((v) => v.n < n);
      if (older) onView(await api.usePageVersion(space, older.n));
      else setSaid({ words: t("frame.own.no_older") });
    } catch (e) {
      setSaid({ words: refusal(e, t("frame.not_kept.other")) });
    }
  };

  return (
    <div ref={box} className="lm-own" data-plain={version ? undefined : ""} data-places={stands?.places ? "" : undefined}>
      <div className="lm-own__name">
        <button type="button" title={t("frame.own.about")} onClick={() => navigate({ view: "project", id: space })}>
          <bdi>{name}</bdi>
        </button>
      </div>
      <div className="lm-own__more">
        {taking.files.length ? <button type="button" onClick={() => setTakes(true)}>{t("say.take")}</button> : null}
        <button type="button" onClick={() => setFinds(true)}>{t("frame.find.name")}</button>
      </div>
      {!version ? (
        <Plain view={view} onAct={(body) => act({ ...body, n: 0 })} />
      ) : stuck ? (
        <div className="lm-own__stuck" role="alert">
          <p>{t("frame.own.stuck")}</p>
          <button type="button" className="lm-btn" onClick={() => setStuck(false)}>{t("frame.retry")}</button>
          <button type="button" className="lm-btn" onClick={() => void before()}>{t("frame.own.before")}</button>
        </div>
      ) : (
        <Frame
          key={`${n}:${round}`} space={space} version={version} own={view.own} show={{ look: palette === "pearl" ? "light" : "dark" }}
          fresh={fresh} day={day} go={go} says={view.says?.words}
          onAct={act} onUndo={() => void undo()} onAsk={(words, of) => (setAbout(of), onAsk(words))} onStuck={() => setStuck(true)} onView={(_, places) => setStands((was) => (was?.places === places ? was : { places }))}
          onPropose={async (p) => (await taking.keep({ name: p.what, kind: "text", body: t("say.take.message", { to: p.to, words: p.words }) }), "kept")} onOut={taking.keep}
        />
      )}
      {finds ? (
        <div className="lm-own__find" onMouseDown={(e) => e.target === e.currentTarget && setFinds(false)}>
          <Find space={space} onOpen={(to) => stands && setGo({ to })} onClose={() => setFinds(false)} plain={!version || !stands} />
        </div>
      ) : null}
      {takes ? (
        <div className="lm-own__find" onMouseDown={(e) => e.target === e.currentTarget && setTakes(false)}>
          <Take files={taking.files} onOpen={taking.save} onLeave={taking.leave} onClose={() => setTakes(false)} />
        </div>
      ) : null}
      <Say space={space} view={view} onView={onView} about={about} entered={entered} undone={undone} onChanged={(what) => void changed(what)} onUndo={(line) => void undo(line)} onTake={async (offer, sure) => setFresh(await act({ n: 0, says: offer.label, put: offer.rows, ...(sure ? { sure } : {}) }))} />
      <p className="lm-own__said" role="status" hidden={!said}>
        {said ? <span dir="auto">{said.words}</span> : null}
        {said?.undo ? <button type="button" onClick={() => void undo(said.undo)}>{t("frame.own.undo")}</button> : null}
      </p>
    </div>
  );
};
