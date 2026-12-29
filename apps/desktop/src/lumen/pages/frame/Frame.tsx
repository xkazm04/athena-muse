// The closed frame a page of hers runs in, and the only way it talks to the window (docs/features/pages.md, "What holds
// a page"). It asks for a ticket, the shell opens the page with it once, and from then on they talk over the private line.
// The page is read as a stranger's: the records, what it may change and Undo stay out here, an entry counts once for a
// press the browser vouches for, and what would leave is shown on a card of the window's own (Over.tsx).

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FC } from "react";
import { flushSync } from "react-dom";
import * as api from "../../../lib/api";
import { DaemonError } from "../../../lib/daemon";
import type { OwnSet, PageActBody, PageActed, PageChange, PageRecord, PageShowBody, PageTakeBody, PageVersion, PageWord } from "../../../lib/contract";
import { somebodyHere } from "../../../lib/present";
import { semicolon } from "../../locale/format";
import { t, useLocale } from "../../locale/t";
import { refusal } from "../../locale/said";
import type { Place as Spot, Size } from "../beside";
import { hangs, pulse, type Pulse } from "./alive";
import { addressOf, dressOf, scaleNow, showBody } from "./door";
import { keepKeyboard, type Keyboard } from "./guard";
import { lineTo, Presses, type Asked, type Heard, type Leaving, type Line, type Place, type Rect, type What } from "./line";
import { Careful, Leaves, PastOf, Propose } from "./Over";
import { goesTo, secretsOn, secretWords } from "./secret";
import { tryWalls, useWalls } from "./walls";

/** What a page would like to send somebody: she shows it, and nothing leaves by itself. */
export interface Proposal {
  what: string;
  to: string;
  words: string;
  checks: string[];
  /** Written once the words were copied or kept: kind, key, fields. */
  done?: [string, string, Record<string, unknown>];
}

export interface Lit { here: boolean; seen: boolean; of: string; at?: Spot }
/** A place on the page as one of the window. */
function inWindow(at: Rect | undefined, frame: HTMLElement | null): { at?: Spot } {
  const box = frame?.getBoundingClientRect(), by = scaleNow();
  return at && box ? { at: { x: box.left + at[0] * by, y: box.top + at[1] * by, w: at[2] * by, h: at[3] * by } } : {};
}

export interface FrameProps {
  space: string;
  version: PageVersion;
  /** What the project keeps: the frame names its fields and knows which keep somebody safe. */
  own: OwnSet;
  /** The light, and on a trial which copy and which day. */
  show: PageShowBody;
  /** What changed out here since it was shown (a sentence, what she carried on, an Undo): laid in at once, or as soon as
   *  nobody types on the page. A new object each time. */
  fresh?: { rows: PageRecord[]; removed: string[] };
  /** Her words of the day, when they changed since it was shown. */
  says?: PageWord[];
  /** Today, when it changed since it was shown. */
  day?: string;
  /** Opens a view of the page ("view:key"), or goes one level back (""). A new object each time. */
  go?: { to: string };
  /** The page stands somewhere else now: "home" or "view:key". */
  onView?: (at: string, places: boolean) => void;
  /** One press on the page; rejects with the reason when it was not kept. */
  onAct: (act: PageActBody) => Promise<PageActed>;
  onUndo: () => void;
  onAsk: (words: string, about: string[]) => void;
  /** Keeps the words, as the person left them, in "To take away". The card itself, Copy and `done` are the frame's. */
  onPropose: (proposal: Proposal) => Promise<"kept" | "copied" | "not_sent">;
  onOut: (file: PageTakeBody) => Promise<void>;
  /** Takes one line of a record's past back; without it the frame asks the service itself. */
  onBack?: (change: number) => Promise<PageActed>;
  /** Filled while the page is open: whether nobody is at it and nothing on it waits, so that another may take its place. One they
   *  `wished` for may come from any view of it. */
  quiet?: { current: ((wished?: boolean) => Promise<boolean>) | null };
  /** Filled while the page is open: brings what was laid in last into sight above `until`, in the window's px. */
  sight?: { current: ((until: number, answer?: Size) => void) | null };
  /** `at`: where the answer has room beside it, in the window's px. */
  onLit?: (at: Lit) => void;
  /** Filled while the page is open: of each of these records whether it can be seen on it without scrolling, and whether no
   *  words of it stand in that place of the window. Null when the page does not say. */
  there?: { current: ((of: string[], at: Place) => Promise<{ seen: boolean[]; clear: boolean } | null>) | null };
  /** It has not answered twice: the version before is shown. */
  onStuck: () => void;
}

/** How long a page may take to open: the service puts it together and the shell brings it. */
const DOOR_MS = 15_000;
/** So long the page may take to say whether somebody is at it; one that says nothing is left alone. */
const QUIET_MS = 1000;
/** How long a line about what happened stands. */
const NOTE_MS = 9000;

/** Today as the page has it, or as this computer does. */
const today = (day?: string): string => {
  const now = new Date();
  return day ?? [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((x) => String(x).padStart(2, "0")).join("-");
};

type Card =
  | { is: "careful"; body: PageActBody; asks: Asked[]; done: (yes: boolean) => void }
  | { is: "propose"; id: number; proposal: Proposal; press: number }
  | { is: "out"; id: number; leaving: Leaving }
  | { is: "past"; of: string; title: string; x: number; y: number; last?: { field: string; day: string }; changes: PageChange[] | null };

export const Frame: FC<FrameProps> = (props) => {
  const { space, version, own, show, fresh, says, day, go } = props;
  const locale = useLocale();
  const box = useRef<HTMLDivElement>(null), at = useRef<HTMLIFrameElement>(null);
  const line = useRef<Line | null>(null), keyboard = useRef<Keyboard | null>(null);
  const [round, setRound] = useState(0);
  const [state, setState] = useState<"opening" | "open" | "closed" | "flooded">("opening");
  const [why, setWhy] = useState("");
  const [note, setNote] = useState("");
  const [cards, setCards] = useState<Card[]>([]);
  const walls = useWalls();
  const strange = version.by === "file", mayOpen = !strange || walls.state === "hold";
  const trial = show.trial !== undefined || show.later !== undefined;
  const latest = useRef(props);
  latest.current = props;

  const put = useCallback((card: Card) => setCards((all) => [...all.filter((c) => c.is !== "past"), card]), []);
  const drop = useCallback((card: Card) => {
    keyboard.current?.allow();
    setCards((all) => all.filter((c) => c !== card));
  }, []);
  const answer = useCallback((id: number, what: What, acted?: PageActed, failed = false) => line.current?.send({ type: "answer", id, what, ...(failed ? { failed } : {}), ...(acted ? { rows: acted.rows, removed: acted.removed } : {}) }), []);
  const refused = useCallback((e: unknown) => setNote(t("frame.not_kept", { reason: refusal(e, t("frame.not_kept.other")) })), []);

  useEffect(() => {
    if (!note) return;
    const gone = setTimeout(() => setNote(""), NOTE_MS);
    return () => clearTimeout(gone);
  }, [note]);

  useEffect(() => {
    if (strange) void tryWalls();
  }, [strange]);

  /** One act after the other, in the order of the presses; what keeps somebody safe is asked about first. */
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const act = useCallback((body: PageActBody, told: Asked[]): Promise<PageActed | null> => {
    // a yes is for everything in the act: the window names each careful field in it, the page only tells what they held
    const all = carefulIn(latest.current.own, body).map((a) => told.find((x) => x.of === a.of && x.field === a.field) ?? a), asks = told.length ? all : [];
    const ask = (about: Asked[]) => new Promise<boolean>((done) => put({ is: "careful", body, asks: about, done }));
    const write = async (): Promise<PageActed | null> => {
      let sure = false;
      if (asks.length) {
        if (!(await ask(asks))) return null;
        sure = true;
      }
      try {
        return await latest.current.onAct(sure ? { ...body, sure: true } : body);
      } catch (e) {
        // the service knows of a careful field the page did not name
        if (sure || !(e instanceof DaemonError) || e.status !== 409 || !all.length || !(await ask(all))) throw e;
        return latest.current.onAct({ ...body, sure: true });
      }
    };
    const next = queue.current.then(write);
    queue.current = next.catch(() => {});
    return next;
  }, [put]);

  const said = useRef<((busy: boolean, held: boolean) => void) | null>(null), stands = useRef({ state, cards });
  stands.current = { state, cards };
  const { quiet } = props;
  useEffect(() => {
    if (!quiet) return;
    quiet.current = (wished = false) => {
      const { state: now, cards: over } = stands.current;
      if (over.length || now === "opening") return Promise.resolve(false);
      if (now !== "open") return Promise.resolve(true);
      return new Promise((done) => {
        const late = setTimeout(() => done(false), QUIET_MS);
        said.current = (busy, held) => (clearTimeout(late), done(!(wished ? held : busy) && !stands.current.cards.length));
        line.current?.send({ type: "quiet" });
      });
    };
    return () => void (quiet.current = null);
  }, [quiet]);

  const { sight } = props;
  useEffect(() => {
    if (!sight) return;
    sight.current = (until, answer) => {
      const top = at.current?.getBoundingClientRect().top ?? 0, by = scaleNow();
      line.current?.send({ type: "sight", until: Math.max(80, (until - top) / by), ...(answer ? { answer: [answer.w / by, answer.h / by] as const } : {}) });
    };
    return () => void (sight.current = null);
  }, [sight]);

  const { there } = props, found = useRef<((said: { seen: boolean[]; clear: boolean }) => void) | null>(null);
  useEffect(() => {
    if (!there) return;
    there.current = (of, at_) =>
      new Promise((done) => {
        const late = setTimeout(() => done(null), QUIET_MS), box = at.current?.getBoundingClientRect(), scale = scaleNow();
        const x = (n: number) => (n - (box?.left ?? 0)) / scale, y = (n: number) => (n - (box?.top ?? 0)) / scale;
        found.current = (said) => (clearTimeout(late), done(said.seen.length === of.length ? said : null));
        line.current?.send({ type: "there", of, at: { left: x(at_.left), top: y(at_.top), right: x(at_.right), bottom: y(at_.bottom) } });
      });
    return () => void (there.current = null);
  }, [there]);

  // ---- one look at the page: a ticket, a frame, a line -------------------------------------------------------------
  const { n } = version;
  useEffect(() => {
    const frame = at.current, holder = box.current;
    if (!frame || !holder || !mayOpen) return;
    let over = false, alive: Pulse | null = null, door = 0;
    const presses = new Presses(() => (keyboard.current?.hers() ?? false) && (navigator.userActivation?.isActive ?? false));
    const closed = (reason: string) => {
      if (over) return;
      setWhy(reason);
      setState("closed");
    };
    const stuck = () => {
      if (over) return;
      if (hangs(`${space}:${n}:${trial}`)) {
        setNote(t("frame.stopped"));
        latest.current.onStuck();
      } else setNote(t("frame.again"));
      setRound((r) => r + 1); // a frame and an address of its own: the process that loops goes with the old one
    };
    const flooded = () => {
      if (over) return;
      over = true;
      clearTimeout(door);
      alive?.end();
      // its frame goes with it, and now: a page that is still there goes on calling
      flushSync(() => (setCards([]), setState("flooded")));
    };
    const wish = async (m: Heard & { press: number }, go: () => void) => {
      if (await presses.take(m.press, "wish")) go();
      else {
        answer(m.id, "not_sent");
        setNote(t("frame.not_kept", { reason: t("frame.not_kept.press") }));
      }
    };
    const hear = (m: Heard) => {
      if (over) return;
      alive?.beat();
      if (m.type === "hand") return keyboard.current?.pressed();
      if (m.type === "stray") return keyboard.current?.stray(m.key);
      if (trial) return; // nothing that is done on a trial goes anywhere
      switch (m.type) {
        case "somebody":
          return somebodyHere();
        case "press":
          return presses.heard(m.n);
        case "act":
          return void (async () => {
            try {
              if (!(await presses.take(m.press, "act"))) {
                answer(m.id, "not_sent", undefined, true);
                return setNote(t("frame.not_kept", { reason: t("frame.not_kept.press") }));
              }
              const { put: rows, keep, remove } = m;
              const acted = await act({ n, ...(m.says ? { says: m.says } : {}), ...(rows.length ? { put: rows } : {}), ...(keep.length ? { keep } : {}), ...(remove.length ? { remove } : {}) }, m.asks);
              answer(m.id, acted ? "kept" : "not_sent", acted ?? undefined);
            } catch (e) {
              answer(m.id, "not_sent", undefined, true); // what was typed stands in its field again
              refused(e);
            }
          })();
        case "undo":
          return void wish(m, () => latest.current.onUndo());
        case "ask":
          return void wish(m, () => {
            latest.current.onAsk(m.words, m.about);
            answer(m.id, "sent");
          });
        case "propose":
          return void wish(m, () => {
            const not = secretsOn(latest.current.version.promise, today(latest.current.day)).find((k) => goesTo(m.to, k.who));
            if (not) return answer(m.id, "not_sent"), setNote(t("frame.secret.refused", { why: secretWords(not) }));
            put({ is: "propose", id: m.id, press: m.press, proposal: { what: m.what, to: m.to, words: m.words, checks: m.checks, ...(m.done ? { done: m.done } : {}) } });
          });
        case "out":
          return void wish(m, () => put({ is: "out", id: m.id, leaving: m.leaving }));
        case "quiet":
          return said.current?.(m.busy, m.held);
        case "lit":
          return latest.current.onLit?.({ here: m.here, seen: m.seen, of: m.of, ...inWindow(m.at, at.current) });
        case "there":
          return found.current?.({ seen: m.seen, clear: m.clear });
        case "view":
          return latest.current.onView?.(m.at, m.places === true);
        case "past":
          return void (async () => {
            if (!(await presses.was(m.press)) || over) return;
            const card: Card = { is: "past", of: m.of, title: m.title, x: m.x, y: m.y, ...(m.last ? { last: m.last } : {}), changes: null };
            put(card);
            api.pageChanges(space, m.of).then(
              (changes) => !over && setCards((all) => all.map((c) => (c === card ? { ...card, changes } : c))),
              (e: unknown) => !over && (drop(card), refused(e)),
            );
          })();
      }
    };
    setState("opening");
    setCards([]);
    const mine = lineTo(frame, hear, () => {
      clearTimeout(door);
      alive = pulse(stuck);
      setState("open");
      for (const f of waiting.current.splice(0)) mine.send({ type: "carried", ...f });
    }, flooded);
    line.current = mine;
    const keys = keepKeyboard(frame, (yours) => mine.send({ type: "yours", yours }));
    keyboard.current = keys;
    const wanted = latest.current;
    waiting.current = [];
    void api.showPage(space, showBody(holder, wanted.show, n, wanted.own.language)).then(
      (ticket) => {
        if (over) return;
        door = window.setTimeout(() => closed(t("frame.unopened.later")), DOOR_MS);
        frame.src = addressOf(ticket);
      },
      (e: unknown) => closed(refusal(e, t("frame.not_kept.other"))),
    );
    return () => {
      over = true;
      clearTimeout(door);
      alive?.end();
      keys.end();
      mine.end();
      line.current = keyboard.current = null;
    };
    // a new light, new words or a new day are laid in without opening the page again
  }, [space, n, trial, show.trial, show.later, round, mayOpen, act, answer, drop, put, refused]);

  // ---- what changes out here while it is open ------------------------------------------------------------------------
  const waiting = useRef<{ rows: PageRecord[]; removed: string[] }[]>([]);
  /** What was laid in before this page was opened came with it, and may have changed since. */
  const older = useRef(fresh);
  useEffect(() => {
    if (!fresh || fresh === older.current) return;
    if (state === "open") line.current?.send({ type: "carried", rows: fresh.rows, removed: fresh.removed });
    else waiting.current.push(fresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each change
  }, [fresh]);
  useEffect(() => {
    if (says) line.current?.send({ type: "says", words: says });
  }, [says]);
  useEffect(() => {
    if (day) line.current?.send({ type: "day", day });
  }, [day]);
  useEffect(() => {
    if (go) line.current?.send(go.to ? { type: "open", to: go.to } : { type: "back" });
  }, [go]);
  const [scale, setScale] = useState(scaleNow);
  useLayoutEffect(() => {
    const paint = () => {
      setScale(scaleNow());
      if (box.current) line.current?.send({ type: "look", look: show.look, dress: dressOf(box.current) });
    };
    paint();
    const seen = new MutationObserver(paint);
    seen.observe(document.documentElement, { attributes: true, attributeFilter: ["data-palette", "data-type-scale", "data-motion", "data-theme", "style"] });
    return () => seen.disconnect();
  }, [show.look]);

  // ---- the cards of the window's own ------------------------------------------------------------------------------------
  const [card] = cards;
  const kept = async (c: Extract<Card, { is: "propose" }>, what: "kept" | "copied") => {
    answer(c.id, what);
    const { done, what: named } = c.proposal;
    if (!done) return;
    const [kind, key, fields] = done;
    try {
      const acted = await act({ n, says: named, put: [{ kind, key, fields }] }, []);
      if (acted) line.current?.send({ type: "records", rows: acted.rows, removed: acted.removed });
    } catch (e) {
      refused(e);
    }
  };
  const back = async (change: number) => {
    const acted = await (props.onBack ? props.onBack(change) : api.undoOnPage(space, change));
    line.current?.send({ type: "records", rows: acted.rows, removed: acted.removed });
  };

  const secrets = card?.is === "propose" || card?.is === "out" ? secretsOn(version.promise, today(props.day)).map(secretWords) : [];
  const covered = !!card && card.is !== "past";
  useLayoutEffect(() => {
    if (at.current) at.current.inert = covered;
  }, [covered, round]);
  // the browser took the keyboard from the page when it was covered: closed, the card gives it back, unless somebody else has it
  useEffect(() => {
    if (!covered) return;
    const frame = at.current;
    return () => {
      if (!frame?.isConnected || (document.activeElement && document.activeElement !== document.body)) return;
      frame.inert = false;
      keyboard.current?.allow();
      frame.focus({ preventScroll: true });
    };
  }, [covered]);

  const turned = document.documentElement.dir === "rtl";
  return (
    <div ref={box} className="lm-page" data-state={mayOpen && state !== "flooded" ? state : "closed"} data-locale={locale}>
      {mayOpen && state === "flooded" ? null : mayOpen ? (
        <iframe
          key={`${space}:${n}:${show.trial ?? ""}:${show.later ?? ""}:${round}`}
          ref={at}
          className="lm-page__in"
          title={version.promise.question}
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          style={scale === 1 ? undefined : { inlineSize: `${100 / scale}%`, blockSize: `${100 / scale}%`, transform: `scale(${scale})`, transformOrigin: turned ? "100% 0" : "0 0" }}
        />
      ) : (
        <p className="lm-page__shut" role="status">
          {walls.state === "open"
            ? t("frame.walls.open", { ways: walls.ways.map((w) => t(w === "net" ? "frame.walls.way.net" : "frame.walls.way.key")).join(semicolon()) })
            : walls.state === "unsure"
              ? t("frame.walls.unsure")
              : t("frame.walls.trying")}
        </p>
      )}
      {mayOpen && state === "opening" ? <p className="lm-page__opening" role="status">{t("frame.opening")}</p> : null}
      {mayOpen && (state === "closed" || state === "flooded") ? (
        <div className="lm-page__shut" role="alert">
          <p>{state === "flooded" ? t("frame.flooded") : t("frame.unopened", { reason: why })}</p>
          <button type="button" className="lm-btn" onClick={() => (setState("opening"), setRound((r) => r + 1))}>
            {t("frame.retry")}
          </button>
        </div>
      ) : null}
      {card?.is === "careful" ? <Careful key="c" own={own} body={card.body} asks={card.asks} onAnswer={(yes) => (drop(card), card.done(yes))} /> : null}
      {card?.is === "propose" ? (
        <Propose key={card.id} secrets={secrets} proposal={card.proposal} onKeep={props.onPropose} onDone={(what) => void kept(card, what)} onClose={(told) => (told || answer(card.id, "not_sent"), drop(card))} />
      ) : null}
      {card?.is === "out" ? (
        <Leaves key={card.id} secrets={secrets} leaving={card.leaving} region={own.region} onKeep={async (file) => (await props.onOut(file), answer(card.id, "kept"), setNote(t("frame.out.kept", { name: file.name })), drop(card))} onCopied={() => answer(card.id, "copied")} onClose={() => (answer(card.id, "not_sent"), drop(card))} />
      ) : null}
      {card?.is === "past" ? (
        <PastOf key={`${card.of}:${card.x}`} card={card} at={{ x: card.x * scale, y: card.y * scale }} own={own} onBack={back} onMove={async (says_, field, to) => {
          const [kind, ...key] = card.of.split(":");
          const acted = await act({ n, says: says_, put: [{ kind: kind!, key: key.join(":"), fields: { [field]: to } }] }, []);
          if (acted) line.current?.send({ type: "records", rows: acted.rows, removed: acted.removed });
        }} onClose={() => drop(card)} />
      ) : null}
      <p className="lm-page__note" role="status" hidden={!note}>{note}</p>
    </div>
  );
};

/** The careful fields an act touches, for when the service asks about one the page did not name. */
function carefulIn(own: OwnSet, body: PageActBody): Asked[] {
  const careful = (kind: string) => own.kinds.find((k) => k.key === kind)?.fields.filter((f) => f.careful) ?? [];
  const named = (of: string) => of.split(":").slice(1).join(":");
  return [
    ...(body.put ?? []).flatMap((r) => careful(r.kind).filter((f) => (r.fields && f.key in r.fields) || r.empty?.includes(f.key)).map((f) => ({ of: `${r.kind}:${r.key}`, title: "", field: f.key, held: undefined }))),
    ...(body.remove ?? []).flatMap((of) => careful(of.split(":")[0]!).slice(0, 1).map((f) => ({ of, title: "", field: f.key, held: undefined }))),
  ].map((a) => ({ ...a, title: a.title || (own.kinds.find((k) => a.of.startsWith(`${k.key}:`))?.name ?? named(a.of)) }));
}
