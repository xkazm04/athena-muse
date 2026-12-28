// A project's own page in its place: hers in the frame, or the plain view while she has written none. The window's own
// things stand beside it: the project's name, Find, and the last thing done with its Undo.

import { useCallback, useEffect, useRef, useState, type FC } from "react";
import * as api from "../../lib/api";
import { DaemonError } from "../../lib/daemon";
import type { PageActBody, PageActed, PageRecord, PageView } from "../../lib/contract";
import { useMain } from "../../main/store";
import { refusal } from "../locale/said";
import { t } from "../locale/t";
import { useLumen } from "../shell/api";
import { Find } from "./Find";
import { Frame } from "./frame/Frame";
import { usePageHere } from "./here";
import { Plain } from "./Plain";
import { Say } from "./Say";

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
  const [finds, setFinds] = useState(false);
  const [go, setGo] = useState<{ to: string }>();
  const [fresh, setFresh] = useState<{ rows: PageRecord[]; removed: string[] }>();
  const [round, setRound] = useState(0);
  const [stuck, setStuck] = useState(false);
  /** Said by the page when it stands somewhere: it opens a record by its name, and the corners of its line of places are free. */
  const [stands, setStands] = useState<{ places: boolean } | null>(null);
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
      setSaid({ words: body.says || t("frame.own.done"), undo: acted.change });
    }
    if (!version) await reread();
    return acted;
  };
  const undo = async (line = last.current) => {
    if (!line) return setSaid({ words: t("frame.own.nothing") });
    try {
      const acted = await api.undoOnPage(space, line);
      if (last.current === line) last.current = 0;
      setSaid({ words: t("frame.own.undone") });
      if (acted.anew) await anew();
      else if (version) setFresh({ rows: acted.rows, removed: acted.removed });
      else await reread();
    } catch (e) {
      setSaid({ words: refusal(e, t("frame.not_kept.other")) });
    }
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
  const notYet = (what: "frame.own.no_files" | "frame.own.no_messages") => Promise.reject(new DaemonError(501, "not_built", t(what)));

  return (
    <div ref={box} className="lm-own" data-plain={version ? undefined : ""} data-places={stands?.places ? "" : undefined}>
      <div className="lm-own__name">
        <button type="button" title={t("frame.own.about")} onClick={() => navigate({ view: "project", id: space })}>
          <bdi>{name}</bdi>
        </button>
      </div>
      <div className="lm-own__more">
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
          onAct={act} onUndo={() => void undo()} onAsk={onAsk} onStuck={() => setStuck(true)} onView={(_, places) => setStands((was) => (was?.places === places ? was : { places }))}
          onPropose={() => notYet("frame.own.no_messages")} onOut={() => notYet("frame.own.no_files")}
        />
      )}
      {finds ? (
        <div className="lm-own__find" onMouseDown={(e) => e.target === e.currentTarget && setFinds(false)}>
          <Find space={space} onOpen={(to) => stands && setGo({ to })} onClose={() => setFinds(false)} plain={!version || !stands} />
        </div>
      ) : null}
      <Say space={space} view={view} onView={onView} />
      <p className="lm-own__said" role="status" hidden={!said}>
        {said ? <span dir="auto">{said.words}</span> : null}
        {said?.undo ? <button type="button" onClick={() => void undo(said.undo)}>{t("frame.own.undo")}</button> : null}
      </p>
    </div>
  );
};
