// A project's own page in its place: hers in the frame, or the plain view while she has written none. The window's own
// things stand beside it: the project's name, Find, and the last thing done with its Undo.

import { useCallback, useEffect, useRef, useState, type FC, type ReactNode } from "react";
import * as api from "../../lib/api";
import type { Fill, FillAsk, FillSure, PageActBody, PageActed, PageCarried, PageRecord, PageSaid, PageVersion, PageView } from "../../lib/contract";
import { useMain } from "../../main/store";
import { useAppEvents } from "../../ui";
import { refusal } from "../locale/said";
import { t } from "../locale/t";
import { useLumen } from "../shell/api";
import { useKeepFocus } from "../shell/parts";
import { openFiles, showFile } from "./bringing";
import { Filling } from "./Filling";
import { Find } from "./Find";
import { Frame, type FrameProps } from "./frame/Frame";
import { usePageHere } from "./here";
import { Near, tellsNear } from "./Near";
import { rests, useAnswersFor } from "./quiet";
import { Plain } from "./Plain";
import { Progress } from "./Progress";
import { Say } from "./Say";
import { Take } from "./Take";
import { useTaking } from "./taking";
import { Versions } from "./Versions";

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
  /** Pressed outside the page: a record to open it at ("record:kind:key"), or "" for one that is not on it any more. */
  opens?: { to: string };
}

/** Each press is gone to once, also when the page is left and opened again. */
const gone = new WeakSet<object>();

/** So long the last thing done stands with its Undo. */
const DONE_MS = 12_000;
/** So long after a change it is looked where that stands on the page: at once, and once more for a page that opens anew. */
const SIGHT_MS = [350, 2500];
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

/** So often it is looked whether a scene that was drawn after the page can be laid into it. */
const SCENE_MS = 1500;

/** What is being put into the project, and what only the person can settle about it. */
function useFill(space: string): Fill | null {
  const [fill, setFill] = useState<Fill | null>(null);
  const read = useCallback(() => void api.pageFill(space).then(setFill, () => undefined), [space]);
  useEffect(read, [read]);
  useAppEvents((e) => {
    if (e.type === "resync" || ((e.type === "fill_changed" || e.type === "page_changed") && e.space_id === space)) read();
  });
  return fill?.space_id === space ? fill : null;
}
const settles = (fill: Fill | null) => (fill?.sure?.length ?? 0) + (fill?.asks.length ?? 0);

type Said = { words: string; undo?: number };

export const Page: FC<PageProps> = ({ space, name, view, onView, onAsk, beat = 0, opens }) => {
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
  const [nearFirst, setNearFirst] = useState(() => tellsNear(space, view.near));
  const [over, setOver] = useState<"versions" | "settle" | null>(null), [every, setEvery] = useState<PageVersion[]>([]);
  /** Where what changed last stands: the answer over the box makes room for it, or leads there. */
  const [lit, setLit] = useState<{ here: boolean; seen: boolean; of: string } | null>(null), sight = useRef<((until: number) => void) | null>(null), under = useRef<HTMLDivElement>(null), there = useRef<NonNullable<FrameProps["there"]>["current"]>(null);
  const last = useRef<number>(0), touched = useRef(0), acting = useRef(0), wished = useRef(0), inside = useRef<((wished?: boolean) => Promise<boolean>) | null>(null), box = useRef<HTMLDivElement>(null), day = useLaterDay();
  const { version } = view, fill = useFill(space), open = settles(fill);
  usePageHere();
  const quiet = async () => {
    if (takes || finds || over || acting.current || !rests(box.current, touched.current)) return false;
    return !version || stuck || !inside.current || inside.current(!!wished.current && (view.run?.ready ?? 0) >= wished.current);
  };
  useAnswersFor(space, quiet);
  useEffect(() => {
    if (!said) return;
    const gone = setTimeout(() => setSaid(null), DONE_MS);
    return () => clearTimeout(gone);
  }, [said]);
  const n = version?.n ?? 0;
  const now = useRef(n);
  now.current = n;
  useEffect(() => (setStuck(false), setStands(null)), [n]);

  // The scene is drawn beside the page and may come after it: the page is opened again with it, when nobody is at it.
  const drawn = useRef({ n, scene: !!version?.drawn }), ask = useRef(quiet);
  ask.current = quiet;
  useEffect(() => {
    if (drawn.current.n !== n || !version?.drawn) return void (drawn.current = { n, scene: !!version?.drawn });
    if (drawn.current.scene) return;
    let gone = false;
    const look = setInterval(() => void ask.current().then((free) => {
      if (!free || gone) return;
      clearInterval(look);
      drawn.current = { n, scene: true };
      setRound((r) => r + 1);
    }), SCENE_MS);
    return () => ((gone = true), clearInterval(look));
  }, [n, version?.drawn]);

  // What was pressed outside is opened once the page stands and nobody is at it, and never again by itself.
  const [led, setLed] = useState<{ to: string }>();
  useEffect(() => setLed(undefined), [led]);
  useEffect(() => {
    if (!opens || gone.has(opens) || (version && !stands)) return;
    const look = () => void ask.current().then((free) => {
      if (!free || over || gone.has(opens)) return;
      gone.add(opens);
      if (opens.to) setLed({ to: opens.to });
      else setSaid({ words: t("frame.own.left") });
    });
    let over = false;
    const again = setInterval(look, SCENE_MS);
    look();
    return () => ((over = true), clearInterval(again));
  }, [opens, version, stands]);

  const reread = useCallback(async () => onView(await api.spacePage(space)), [space, onView]);
  /** What was paid is due no more, and what was told may be due tomorrow: the corner is read again after each change. */
  const shows = useRef(view);
  shows.current = view;
  const dues = async () => {
    const got = await api.spacePage(space).catch(() => null);
    if (got && JSON.stringify(got.near) !== JSON.stringify(shows.current.near)) onView({ ...shows.current, near: got.near });
  };
  // on another day other things are due
  useEffect(() => {
    if (day) void reread().catch(() => undefined);
  }, [day, reread]);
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
    acting.current++;
    const acted = await api.actOnPage(space, body).finally(() => void acting.current--);
    if (acted.change) {
      last.current = acted.change;
      before_.current = [];
      setEntered(acted.change);
      setSaid({ words: body.says || t("frame.own.done"), undo: acted.change });
    }
    // a press on what stood here before is laid into the page that has taken its place
    if (body.n !== now.current) setFresh({ rows: acted.rows, removed: acted.removed });
    if (!body.n) await reread();
    else if (acted.change) void dues();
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
      else if (version) {
        setFresh({ rows: acted.rows, removed: acted.removed });
        void dues();
      } else await reread();
    } catch (e) {
      setSaid({ words: refusal(e, t("frame.not_kept.other")) });
    }
  };
  /** What she changed, with a sentence or behind an entry: it lights up on the open page, and Undo takes it back first. */
  const changed = async (what: PageSaid | PageCarried, beside?: string) => {
    setSaid(beside ? { words: beside, undo: what.change } : null);
    setAbout([]);
    if (what.change) {
      if (last.current) before_.current.push(last.current);
      last.current = what.change;
    }
    if ("page" in what && what.page) {
      await reread(); // it is tried first; until then the page stays
      wished.current = what.page;
    }
    if ("stands" in what && what.stands.length) await anew();
    if (!version) return reread();
    setFresh({ rows: what.rows, removed: what.removed });
    void dues();
  };
  // once it is laid in and the answer stands: what changed is brought into sight, clear of the answer
  useEffect(() => {
    setLit(null);
    if (!fresh?.rows.length) return;
    const tries = SIGHT_MS.map((ms) => setTimeout(() => sight.current?.(under.current?.getBoundingClientRect().top ?? innerHeight), ms));
    return () => tries.forEach(clearTimeout);
  }, [fresh]);
  const before = async () => {
    try {
      const older = (await api.pageVersions(space)).find((v) => v.n < n);
      if (older) onView(await api.usePageVersion(space, older.n));
      else setSaid({ words: t("frame.own.no_older") });
    } catch (e) {
      setSaid({ words: refusal(e, t("frame.not_kept.other")) });
    }
  };
  /** Asks for the page to go another way and shows how it stands then. */
  const how = async (asks: Promise<PageView>) => onView(await asks);
  const versions = async () => {
    try {
      // one that is on trial is no page to go to yet
      setEvery((await api.pageVersions(space)).filter((v) => v.used || view.run?.n !== v.n || view.run.ready === v.n || view.run.step === "done"));
      setOver("versions");
    } catch (e) {
      setSaid({ words: refusal(e, t("frame.not_kept.other")) });
    }
  };
  // one Stop for what goes on: while the page is being made, the line over it ends the filling too, and goes on with both
  const making = view.run && ["waiting", "writing", "trying", "mending"].includes(view.run.step), fills = fill?.state === "running";
  const both = making || (view.run?.step === "stopped" && fill?.state === "stopped");
  const stop = async () => {
    await how(api.stopPage(space)); // the page first: it would begin as soon as the filling ends
    if (fills) await api.stopFill(space);
  };
  const goOn = async () => {
    if (fill?.state === "stopped") await api.startFill(space);
    await how(api.writePage(space));
  };
  const filling = fill ? (
    <Filling
      fill={fill} own={view.own} onFile={openFiles} onShow={showFile}
      onValue={async (one: FillAsk, value) => void (await act({ n: 0, says: one.label, put: [{ kind: "value", key: one.value, fields: { value } }] }))}
      onSure={async (sure: FillSure, take) => void (await api.answerFill(space, sure, take))}
      onStop={both ? undefined : () => void api.stopFill(space).catch(() => undefined)} onGo={both ? undefined : () => void api.startFill(space).catch((e: unknown) => setSaid({ words: refusal(e, t("frame.not_kept.other")) }))}
    />
  ) : null;

  const progress = <Progress view={view} onVersions={() => void versions()} filling={fills} onStop={stop} onGo={goOn} onReady={(ready) => how(api.usePageVersion(space, ready))} onUndo={(line) => undo(line)} over={!!version} waits={nearFirst && !!view.near} />;

  return (
    <div ref={box} className="lm-own" data-plain={version ? undefined : ""} data-places={stands?.places ? "" : undefined} onPointerDownCapture={() => void (touched.current = Date.now())} onKeyDownCapture={() => void (touched.current = Date.now())}>
      {version ? null : progress}
      <div className="lm-own__in">
      <div className="lm-own__name">
        <button type="button" title={t("frame.own.about")} onClick={() => navigate({ view: "project", id: space })}>
          <bdi>{name}</bdi>
        </button>
      </div>
      <div className="lm-own__more">
        {version && view.near ? <Near space={space} near={view.near} stands={!!stands || stuck} there={there} onFold={() => setNearFirst(false)} onOpen={(of) => stands && setGo({ to: `record:${of}` })} /> : null}
        {version ? progress : null}
        {version && open ? <button type="button" onClick={() => setOver("settle")}>{t("pages.settle", { n: open })}</button> : null}
        {version ? <button type="button" data-versions="" onClick={() => void versions()}>{t("pages.versions.name")}</button> : null}
        {taking.files.length ? <button type="button" onClick={() => setTakes(true)}>{t("say.take")}</button> : null}
        <button type="button" onClick={() => setFinds(true)}>{t("frame.find.name")}</button>
      </div>
      {!version ? (
        <div className="lm-own__plain">
          {fill?.started && (fill.state !== "done" || open || fill.reason_code) ? filling : null}
          <Plain view={view} at={led?.to} onAct={(body) => act({ ...body, n: 0 })} />
        </div>
      ) : stuck ? (
        <div className="lm-own__stuck" role="alert">
          <p>{t("frame.own.stuck")}</p>
          <button type="button" className="lm-btn" onClick={() => setStuck(false)}>{t("frame.retry")}</button>
          <button type="button" className="lm-btn" onClick={() => void before()}>{t("frame.own.before")}</button>
        </div>
      ) : (
        <Frame
          key={`${n}:${round}`} space={space} version={version} own={view.own} show={{ look: palette === "pearl" ? "light" : "dark" }}
          fresh={fresh} day={day} go={led ?? go} quiet={inside} sight={sight} there={there} onLit={setLit} says={view.says?.words}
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
      {over === "versions" || (over === "settle" && filling) ? (
        <div className="lm-own__find" onMouseDown={(e) => e.target === e.currentTarget && setOver(null)}>
          {over === "versions" ? (
            <Versions versions={every} onUse={(one) => how(api.usePageVersion(space, one))} onClose={() => setOver(null)} onAnew={making ? undefined : () => how(api.writePage(space, true))} />
          ) : (
            <Settle onClose={() => setOver(null)}>{filling}</Settle>
          )}
        </div>
      ) : null}
      <div ref={under} className="lm-own__over" data-up={lit?.here && !lit.seen ? "" : undefined}>
        <p className="lm-own__said" role="status" hidden={!said}>
          {said ? <span dir="auto">{said.words}</span> : null}
          {said?.undo ? <button type="button" onClick={() => void undo(said.undo)}>{t("frame.own.undo")}</button> : null}
        </p>
        <Say space={space} view={view} onView={onView} about={about} entered={entered} undone={undone} onChanged={(what, beside) => void changed(what, beside)} away={stands && lit && !lit.here && lit.of && !lit.of.startsWith("value:") ? () => (setGo({ to: `record:${lit.of}` }), setLit(null)) : undefined} onUndo={(line) => void undo(line)} onTake={async (offer, sure) => setFresh(await act({ n: 0, says: offer.label, put: offer.rows, ...(sure ? { sure } : {}) }))} />
      </div>
      </div>
    </div>
  );
};

/** What only the person can settle, over a page of hers: there the plain view does not stand to carry it. */
function Settle({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useKeepFocus(box, true);
  return (
    <div ref={box} className="lm-versions" role="dialog" aria-modal="true" aria-label={t("pages.settle.title")} tabIndex={-1} onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), onClose())}>
      <header>
        <h2>{t("pages.settle.title")}</h2>
        <button type="button" className="lm-btn" onClick={onClose}>{t("pages.making.close")}</button>
      </header>
      {children}
    </div>
  );
}
