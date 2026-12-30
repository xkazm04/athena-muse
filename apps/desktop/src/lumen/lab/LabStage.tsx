// Think lab's stage: one design on the whole window, drawn from a `Lab` alone (ADR 0101). The canvas, the
// page of a card or a point over it, the line under it, and beside it the place for the question's panel. It
// keeps where the person stands and nothing else: every act is a callback, and every change comes back as a
// new lab. Escape steps back through the shell's own layers, so it closes a sheet or a popover first.

import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode, type WheelEvent } from "react";
import type { Lab, LabAsk, LabChange, LabOption, LabRound } from "../../lib/contract";
import { t, useLocale } from "../locale/t";
import { useBackHandler } from "../shell/api";
import { focusPanel, unfocus, useLayers } from "../shell/state";
import { AboveView } from "./above/AboveView";
import type { Shown } from "./above/shown";
import { AreaPage } from "./AreaPage";
import { Canvas } from "./Canvas";
import type { Room } from "./fit";
import { Foot } from "./Foot";
import { useWalking, walk } from "./mind/walk";
import { PageButton } from "./HerTurn";
import { LooksPage } from "./LooksPage";
import { ALL, OUT, SHEET, areaOf, ideaOf, intoFrom, levelKey, marksOf, outOf, pictured, standing, type Level, BESIDE } from "./model";
import type { PictureLoader } from "./Picture";
import { IdeaPage, OutPage, PointPage } from "./PointPage";
import { BesidePage } from "./BesidePage";
import { SheetPage } from "./SheetPage";
import { useAgain } from "./views/again";
import { Beginning } from "./views/Beginning";
import { Guard } from "./views/Guard";
import { hold } from "./views/hand";
import type { ListOf } from "./views/names";
import { NamesPage } from "./views/NamesPage";
import { reachOf } from "./views/reach";
import { show, Switch, useView } from "./views/Switch";
import { wouldOf } from "./views/would";
import { roundWords } from "./words";
import "./lab.css";

/** Ms the pointer rests on the line about drafts before those that gave way come back: passing over it moves nothing. */
const DWELL = 200;
const NOTHING: readonly string[] = [];
const NOBODY = () => undefined;
const REFUSED = async () => null;
/** Read when they are first shown: the cards need neither. */
const CanvasView = lazy(() => import("./views/CanvasView").then((m) => ({ default: m.CanvasView })));
/** The shell's layer an open page stands on. */
const LAYER = "lab";
/** Px of the question's panel: a need's own (needs.css `--lm-dc-dock`), so a question looks the same in both. */
export const DOCK = 372;
/** The page beside its card on the canvas: its part of what is free, and the least and most px of it. */
const PAGE = { part: 0.5, least: 470, most: 640 };
/** Px of a wheel's turn that make one step in or out, and ms before the next: one flick is one step. */
const WHEEL_STEP = 60;
const WHEEL_REST = 420;

export interface LabStageProps {
  lab: Lab;
  /** The question's panel and the pill that stands for it while it is small. Without them the canvas has the
   *  whole width. Until the person opens or closes it, it closes by itself where the names need its room.
   *  `looks` opens the page of a question's pictures, `page` the one she writes. */
  panel?: (fold: () => void, looks: () => void, page: () => void) => ReactNode;
  pill?: (open: () => void) => ReactNode;
  /** The panel as the person last left it, open or small; null (the default) while they never chose. */
  start?: boolean | null;
  onPanel?: (open: boolean) => void;
  /** The question on show; the first one ready when not given, null for none. */
  ask?: LabAsk | null;
  /** The round the person just made, lit until they do something, and the lab before it, which holds the
   *  names of what it took away. The lab's last round when not given. */
  last?: LabRound | null;
  before?: Lab;
  /** The points the option pointed at would change; null while none is. */
  offer?: readonly string[] | null;
  /** The person is answering part by part: the panel does not make itself small for the cards' names meanwhile. */
  stays?: boolean;
  /** She talks in her panel: it stays open on the map too, until the person makes it small. */
  talks?: boolean;
  /** The option pointed at, in the panel or among its pictures. */
  over?: string | null;
  onOver?: (option: string | null, focused?: boolean) => void;
  /** Answers with a picture. `picked` is the option on its way, and nothing else is taken while `waits`. */
  onPick?: (e: MouseEvent, option: LabOption) => void;
  picked?: string | null;
  waits?: boolean;
  /** The questions whose pictures have opened by themselves: each does so once. */
  looked?: Set<string>;
  /** Reads a picture's bytes; without it no picture is shown. */
  picture?: PictureLoader;
  /** Keeps drafts, or leaves them out. */
  onKeep?: (ids: string[], keep: boolean) => void;
  /** Takes an idea in, or says no to it. */
  onIdea?: (id: string, take: boolean) => void;
  /** Puts a point or an idea into the question box. */
  onAbout?: (id: string) => void;
  onPlaces?: (ids: readonly string[]) => void;
  /** Changes the design by hand; null when they were refused. Without it nothing can be changed there. */
  onChange?: (changes: LabChange[]) => Promise<LabRound | null>;
  /** Her question, answered in the person's own words in the panel, or put away for now. */
  onOwn?: () => void;
  onLater?: () => void;
  onPart?: (part: string, take: boolean) => void;
  /** Several of them at once. */
  onParts?: (take: readonly string[], leave: readonly string[]) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  /** Asks for something back that was taken out. */
  onBack?: (id: string) => void;
  /** Before anything is drawn: what she is on, in place of its bare words. */
  begin?: ReactNode;
  /** Under the canvas: what the panel says while it is open, and what it does not say at all. */
  brief?: (panel: boolean) => ReactNode;
  /** What other models say about her question, beside it. Given whether her panel has it, and how to open that. */
  voices?: (panel: boolean, open: () => void) => ReactNode;
  /** Her answer in writing, over that line and under the map, while the panel that has it is small. */
  answer?: ReactNode;
}

/** The size of the stage, of the line under the canvas and of the app's letters, as they change. */
function useSizes() {
  const root = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const em = useRef<HTMLElement>(null);
  const face = useRef<HTMLElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0, gap: 0, floor: 12, face: 0, fonts: 0 });
  useLayoutEffect(() => {
    const [r, f, e, h] = [root.current, foot.current, em.current, face.current];
    if (!r || !f || !e || !h) return;
    const read = () => {
      const style = getComputedStyle(r);
      const next = { width: r.clientWidth, height: r.clientHeight - f.offsetHeight, gap: parseFloat(style.columnGap) || 0, floor: e.getBoundingClientRect().width / 10 || 12, face: h.getBoundingClientRect().width };
      setSize((s) => (s.width === next.width && s.height === next.height && s.gap === next.gap && s.floor === next.floor && s.face === next.face ? s : { ...s, ...next }));
    };
    read();
    const came = () => setSize((s) => ({ ...s, fonts: s.fonts + 1 }));
    document.fonts?.addEventListener?.("loadingdone", came);
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read);
    for (const el of [r, f, e, h]) ro?.observe(el);
    return () => {
      document.fonts?.removeEventListener?.("loadingdone", came);
      ro?.disconnect();
    };
  }, []);
  return { root, foot, em, face, size };
}

export function LabStage({ lab, panel, pill, start = null, stays = false, talks = false, onPanel, ask = lab.asks[0] ?? null, last: made = lab.last ?? null, before, offer = null, over = null, onOver, onPick, picked = null, waits = false, looked, picture, onKeep, onIdea, onAbout, onPlaces, onChange, onOwn, onLater, onPart, onParts, onUndo, onRedo, onBack, begin, brief, answer, voices }: LabStageProps) {
  const locale = useLocale();
  const { root, foot, em, face, size } = useSizes();
  const turn = `${locale}:${size.floor}:${size.face}:${size.fonts}`;

  // ---------- the question's panel ----------
  const [open, setOpen] = useState<boolean | null>(start);
  const [besideFits, setBesideFits] = useState(true);
  // the cards need the whole width for their names; on the map her question has its own branch, and the map the width.
  // Before anything is drawn there is no such branch, and she asks in her panel
  const view = useView((s) => s.view);
  const cards = view === "cards";
  const above = view === "above" && lab.areas.length > 0;
  // what is lit from above goes out with that view
  const [shown, setShown] = useState<Shown | null>(null);
  useEffect(() => {
    if (!above) setShown(null);
  }, [above]);
  // what something new would touch is shown where all of it is in sight, once, and never over words that are being written
  const said = lab.offer?.says ? lab.offer.id : null;
  const showed = useRef(said);
  useEffect(() => {
    if (said === showed.current) return;
    showed.current = said;
    const on = document.activeElement;
    const writes = (on instanceof HTMLTextAreaElement || on instanceof HTMLInputElement) && !!on.value.trim();
    if (said && !writes && view === "canvas") show("above");
  }, [said, view]);
  // from above the window belongs to the design: her panel comes only when it is asked for there
  const [overAbove, setOverAbove] = useState(false);
  useEffect(() => {
    if (!above) setOverAbove(false);
  }, [above]);
  const docked = !!panel && (above ? overAbove : open ?? (lab.areas.length && !talks ? cards && (besideFits || stays) : true));
  const roomOf = (width: number): Room | null => (size.width && size.height > 0 && width > 0 ? { width, height: size.height } : null);
  const beside = roomOf(size.width - DOCK - size.gap);
  const room = docked ? beside : roomOf(size.width);

  // ---------- where the person stands ----------
  const [level, setLevel] = useState<Level>(ALL);
  // the pictures go with their question
  const at = level.at === "looks" && level.id !== ask?.id ? ALL : standing(lab, level);
  const back = useRef<string | null>(null);
  const listed = useRef<Element | null>(null);
  // the pages stepped through since the canvas: each one goes back to the one it was opened from
  const [trail, setTrail] = useState<readonly Level[]>([]);
  // the last round is lit until the next thing the person does
  const [seen, setSeen] = useState<number | null>(null);
  const [pointed, setPointed] = useState<string | null>(null);
  const [picks, setPicks] = useState<string | null>(null);
  // every draft: lit while the line that counts them is pointed at, and shown for as long as it is pressed
  const [drafts, setDrafts] = useState(false);
  const [held, setHeld] = useState(false);
  const [rests, setRests] = useState(false);
  useEffect(() => {
    if (!drafts) return setRests(false);
    const id = setTimeout(() => setRests(true), DWELL);
    return () => clearTimeout(id);
  }, [drafts]);
  const last = made?.n ?? null;
  const go = useCallback(
    (to: Level) => {
      setLevel(to);
      setPointed(null);
      setSeen(last);
      if (to.at === "all") unfocus();
      else focusPanel(LAYER);
    },
    [last],
  );
  const onward = useCallback(
    (to: Level) => {
      // the same page again is no step, or Escape would have to leave it twice
      if (levelKey(to) === levelKey(at)) return;
      // from one point's page to another's, or from list to list, is a step aside: the way back stays where the reading began
      if (!(at.at === to.at && (to.at === "point" || to.at === "list"))) setTrail((t) => (at.at === "all" ? [] : [...t.slice(-20), at]));
      go(to);
    },
    [at, go],
  );
  useEffect(() => {
    if (level.at === "all") setTrail((t) => (t.length ? [] : t));
  }, [level.at]);
  const into = useCallback(
    (id: string) => {
      const to = intoFrom(lab, at, id.replace(/^more:/, ""));
      if (levelKey(to) === levelKey(at)) return;
      back.current = id;
      onward(to);
    },
    [lab, at, onward],
  );
  // from the cards a page steps out to its card; from the other views, and from a list, to where it was opened
  const from_ = cards && !trail.some((l) => l.at === "list") ? outOf(lab, at) : standing(lab, trail[trail.length - 1] ?? ALL);
  const out = useCallback(() => {
    setTrail((t) => t.slice(0, -1));
    go(from_);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a level is what its key says
  }, [levelKey(from_), go]);

  // ---------- the pictures of a question about looks ----------
  // where the keyboard goes back to: null when the page opened by itself
  const from = useRef<HTMLElement | null>(null);
  const looks = useCallback(() => {
    if (!ask || at.at === "looks") return;
    from.current = document.activeElement as HTMLElement | null;
    back.current = null;
    go({ at: "looks", id: ask.id });
  }, [ask, at.at, go]);
  const own = useRef(new Set<string>());
  const once = looked ?? own.current;
  const shows = picture && docked && pictured(ask).length ? ask!.id : null;
  useEffect(() => {
    if (!shows || once.has(shows)) return;
    once.add(shows);
    // never over a page the person opened: from there it is one click away, in the panel
    if (level.at !== "all") return;
    from.current = null;
    back.current = null;
    setLevel({ at: "looks", id: shows });
    setPointed(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each question, as its first picture comes
  }, [shows]);
  const large = at.at === "looks";
  // as it stands, not before: the shell clears its layers once a stage has come, and Escape would pass this one by
  useEffect(() => {
    if (large) focusPanel(LAYER);
  }, [large]);
  const wasLarge = useRef(large);
  useEffect(() => {
    // closed, by Escape or by an answer: the keyboard goes on from what opened it, else from the question
    if (wasLarge.current && !large && document.activeElement === document.body) {
      const find = (sel: string) => root.current?.querySelector<HTMLElement>(sel);
      const to = from.current?.isConnected ? from.current : (find(".lm-lab-dock .lm-dc-q__ask") ?? find(".lm-lab-panel"));
      to?.focus({ preventScroll: true });
    }
    wasLarge.current = large;
  }, [large, root]);
  const page = useCallback(() => onward(SHEET), [onward]);
  // Escape comes through the shell's layers: a page to its card here, a card to the canvas as the layer closes
  useBackHandler((id) => {
    if (id !== LAYER || from_.at === "all") return false;
    out();
    return true;
  });
  const layered = useLayers((s) => s.focused === LAYER);
  const under = at.at !== "all";
  const wasLayered = useRef(layered);
  useEffect(() => {
    if (wasLayered.current && !layered) setLevel(ALL);
    wasLayered.current = layered;
  }, [layered]);
  // what the open page showed is gone from the lab: the layer goes with it
  const gone = level.at !== "all" && !under;
  useEffect(() => {
    if (gone) go(ALL);
  }, [gone, go]);
  useEffect(() => () => void (useLayers.getState().focused === LAYER && unfocus()), []);

  // the panel makes itself small on Escape too, and may hear the key before the shell: with a page open the
  // key is the page's, unless it was pressed in the panel
  const stepping = useRef(false);
  useEffect(() => {
    if (!under) return;
    const down = (e: globalThis.KeyboardEvent) => {
      stepping.current = e.key === "Escape" && !(e.target instanceof Element && e.target.closest(".lm-lab-dock"));
      if (stepping.current) setTimeout(() => (stepping.current = false));
    };
    window.addEventListener("keydown", down, true);
    return () => window.removeEventListener("keydown", down, true);
  }, [under]);
  const fold = useCallback(() => {
    if (stepping.current) return;
    if (above) return setOverAbove(false);
    setOpen(false);
    onPanel?.(false);
  }, [above, onPanel]);
  const unfold = () => {
    if (above) return setOverAbove(true);
    setOpen(true);
    onPanel?.(true);
  };

  const wheel = useRef({ turned: 0, until: 0, at: 0 });
  const onWheel = (e: WheelEvent<HTMLElement>) => {
    if (e.ctrlKey || e.metaKey || !e.deltaY || (e.target as HTMLElement).closest(".lm-lab-dock")) return;
    if (!cards && !under) return; // the other views have their own use for it
    // a page too long for its place scrolls first
    if ((e.target as HTMLElement).closest("[data-scroll]")) return;
    const w = wheel.current;
    if (e.timeStamp < w.until) return;
    if (e.timeStamp - w.at > WHEEL_REST || Math.sign(w.turned) !== Math.sign(e.deltaY)) w.turned = 0;
    w.at = e.timeStamp;
    w.turned += e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    if (Math.abs(w.turned) < WHEEL_STEP) return;
    w.until = e.timeStamp + WHEEL_REST;
    const turnedIn = w.turned < 0;
    w.turned = 0;
    if (!turnedIn) {
      if (under) out();
      return;
    }
    const on = e.target as HTMLElement;
    const id = on.closest<HTMLElement>("[data-rove]")?.dataset.rove ?? on.closest<HTMLElement>("[data-card]")?.dataset.card;
    if (id && id !== "ideas") into(id);
  };

  // ---------- what is marked ----------
  // an idea pointed at, or read, underlines what it would change as an option does
  const idea = at.at === "idea" ? ideaOf(lab, at.id) : pointed ? ideaOf(lab, pointed) : undefined;
  const would = idea?.touches ?? (docked || !cards ? offer : null);
  const asking = docked || !cards ? (ask?.touches ?? null) : null;
  const fresh = made && last !== seen ? made.changed : null;
  const marks = useMemo(() => marksOf(lab, { asking, offer: would, fresh }), [lab, asking, would, fresh]);

  // ---------- for the other views: the links followed all the way, and what a choice would do ----------
  const reach = useMemo(() => reachOf(lab), [lab]);
  const { again, was } = useAgain(lab, reach, !cards || at.at === "point");
  const holds = useCallback((ids: readonly string[]) => void onChange?.(ids.map(hold)), [onChange]);
  const list = useCallback(
    (of: ListOf) => {
      if (level.at === "all") listed.current = document.activeElement;
      onward({ at: "list", of });
    },
    [onward, level.at],
  );
  // closed, the keyboard is where it was when the list was opened: on the map at least on the name it stood on
  useEffect(() => {
    if (level.at !== "all" || !listed.current) return;
    const was = listed.current;
    listed.current = null;
    if (document.activeElement !== document.body) return;
    const to = was !== document.body && was.isConnected && !was.closest("[inert]") ? was : root.current?.querySelector('[data-twig] > [role="treeitem"][tabindex="0"]');
    if (to instanceof HTMLElement) to.focus({ preventScroll: true });
  }, [level.at, root]);
  const changes = idea?.changes ?? (docked || !cards ? ask?.options.find((o) => o.id === over)?.changes : undefined);
  // an answer without a change is shown too: that nothing follows from it is worth knowing before it is pressed
  const does = useMemo(() => (changes ? wouldOf(lab, reach, changes) : null), [lab, reach, changes]);
  const chosen = picks && (lab.points.some((p) => p.id === picks) || lab.areas.some((a) => a.id === picks) || lab.ideas.some((i) => i.id === picks)) ? picks : null;
  const opened = useCallback(
    (id: string) => {
      // on the map every way to one ends at the same card
      if (!cards && at.at === "list" && useWalking.getState().card?.(id, at.of)) {
        listed.current = null;
        return go(ALL);
      }
      back.current = id;
      const point = lab.points.some((p) => p.id === id);
      onward(point ? { at: "point", id } : ideaOf(lab, id) ? { at: "idea", id } : { at: "area", id });
    },
    [lab, onward, cards, go, at],
  );
  const outWords = from_.at === "all" ? (cards ? undefined : t("lab.out.view")) : from_.at === "list" ? t("lab.out.list") : from_.at === "area" ? t("lab.out.area", { area: areaOf(lab, from_.id)?.name ?? "" }) : t("lab.out.view");

  // one line after each round, heard and not seen: what changed, with names
  const [heard, setHeard] = useState("");
  const told = useRef(last);
  useEffect(() => {
    if (made && made.n !== told.current) setHeard([made.reply, roundWords(lab, made, before)].filter(Boolean).join(" "));
    told.current = last;
  }, [lab, made, before, last]);

  // the line that counts the drafts goes with the last of them, without the pointer leaving it
  const waiting = marks.drafts.size > 0;
  useEffect(() => {
    if (waiting) return;
    setDrafts(false);
    setHeld(false);
  }, [waiting]);

  const empty = !lab.areas.length;
  // on the canvas a page about one thing stands beside it; the others have all of what is free
  const free = docked ? beside : roomOf(size.width);
  const about = !cards && (at.at === "point" || at.at === "area" || at.at === "idea") ? at.id : null;
  const [side, setSide] = useState<"left" | "right">("right");
  const pageWide = free ? Math.round(Math.min(free.width, PAGE.most, Math.max(PAGE.least, free.width * PAGE.part))) : 0;
  const paged = about && free ? { width: pageWide, height: free.height } : room;
  const place = docked ? size.width - DOCK - size.gap : size.width;
  return (
    <div ref={root} className="lm-lab" data-docked={docked ? "" : undefined} data-canvas={cards ? undefined : ""} data-above={above ? "" : undefined} data-empty={empty ? "" : undefined} data-page={about ? side : undefined} style={{ "--lm-lab-dock": `${DOCK}px`, "--lm-lab-page": `${pageWide}px`, "--lm-lab-free": `${free?.width ?? 0}px`, "--lm-lab-high": `${size.height}px` } as CSSProperties} onWheel={onWheel}>
      <i ref={em} className="lm-lab-em" aria-hidden="true" />
      <i ref={face} className="lm-lab-face" aria-hidden="true">
        0123456789
      </i>
      <div className="lm-lab-place" data-under={under ? "" : undefined} style={{ inlineSize: place > 0 ? `${place}px` : undefined }}>
        {empty ? (
          <Beginning on={view} lab={lab} width={panel ? undefined : beside?.width} now={begin} asked={!!ask || talks} />
        ) : !cards ? (
          // the map stays as it was left while it is seen from above
          <Guard key={view === "above" ? "canvas" : view} onBroken={() => show("cards")}>
            <Suspense fallback={null}>
              <CanvasView
                lab={lab}
                reach={reach}
                marks={marks}
                ask={ask}
                answering={picked}
                over={over ?? null}
                onOver={onOver ?? NOBODY}
                onAnswer={onPick ?? NOBODY}
                onOwn={() => {
                  onOwn?.();
                  if (!docked) unfold();
                }}
                onLater={onLater ?? NOBODY}
                onPart={onPart ?? NOBODY}
                would={does}
                fresh={fresh}
                before={before}
                again={again}
                was={was}
                room={room}
                floor={size.floor}
                turn={turn}
                docked={docked}
                under={under || above}
                page={about}
                pageWide={pageWide}
                onSide={setSide}
                waits={waits}
                drafts={waiting && (drafts || held)}
                back={back}
                pointed={pointed}
                onPoint={setPointed}
                picked={chosen}
                onPick={setPicks}
                onOpen={opened}
                onChange={onChange ?? REFUSED}
                onUndo={onUndo ?? NOBODY}
                onRedo={onRedo ?? NOBODY}
                onKeep={onKeep ?? NOBODY}
                onIdea={onIdea ?? NOBODY}
                onAbout={onAbout ?? NOBODY}
                onPlaces={onPlaces ?? NOBODY}
                onHolds={holds}
                onList={list}
              />
            </Suspense>
            {above ? <AboveView lab={lab} again={again} shown={shown} onShown={setShown} onParts={onParts ?? NOBODY} onAbout={onAbout ?? NOBODY} free={size.height} dock={docked ? DOCK + size.gap : 0} under={under} /> : null}
          </Guard>
        ) : (
          <Canvas
            lab={lab}
            marks={marks}
            asked={ask?.touches ?? NOTHING}
            offered={!!would}
            room={room}
            beside={panel && open === null ? beside : null}
            onBeside={setBesideFits}
            floor={size.floor}
            turn={turn}
            pointed={pointed}
            onPoint={setPointed}
            drafts={waiting && (drafts || held)}
            all={waiting && (rests || held)}
            onInto={into}
            under={under}
            picture={picture}
            back={back}
          />
        )}
        {at.at === "area" ? (
          <AreaPage key={levelKey(at)} lab={lab} id={at.id} marks={marks} room={paged} turn={turn} focus={back.current ?? undefined} onInto={into} onOut={out} outWords={outWords} onKeep={onKeep} picture={picture} />
        ) : at.at === "list" ? (
          <NamesPage key={levelKey(at)} lab={lab} reach={reach} again={again} was={was} of={at.of} room={room} turn={turn} waits={waits} focus={back.current ?? undefined} onInto={opened} onOut={out} outWords={outWords} onHolds={holds} onKeep={onKeep} onIdea={onIdea} onChange={onChange} />
        ) : at.at === "point" ? (
          <PointPage key={levelKey(at)} lab={lab} floor={size.floor} id={at.id} marks={marks} room={paged} turn={turn} onInto={into} onOut={out} outWords={outWords} onKeep={onKeep} onAbout={onAbout} again={again} was={was} waits={waits} onHolds={holds} onChange={onChange} />
        ) : at.at === "idea" ? (
          <IdeaPage key={levelKey(at)} lab={lab} floor={size.floor} id={at.id} room={paged} turn={turn} onOut={out} outWords={outWords} onIdea={onIdea} onAbout={onAbout} />
        ) : at.at === "out" ? (
          <OutPage key={levelKey(at)} lab={lab} room={room} turn={turn} onOut={out} onBack={onBack} />
        ) : at.at === "sheet" ? (
          <SheetPage lab={lab} room={room} turn={turn} floor={size.floor} onOut={out} outWords={outWords} />
        ) : at.at === "beside" ? (
          <BesidePage lab={lab} room={room} turn={turn} onInto={opened} onOut={out} outWords={outWords} />
        ) : at.at === "looks" && picture ? (
          <LooksPage key={levelKey(at)} lab={lab} ask={ask!} room={room} turn={turn} asks={!docked} calm={from.current === null} over={over} onOver={onOver ?? NOBODY} onPick={onPick} picked={picked} waits={waits} onOut={out} picture={picture} />
        ) : null}
      </div>
      <div ref={foot} className="lm-lab-under">
        {docked ? null : answer}
        <Foot
          lab={lab}
          marks={marks}
          offered={!!would}
          pointed={pointed}
          empty={empty}
          quiet={under}
          view={<Switch />}
          plain={!cards}
          onDrafts={setDrafts}
          held={held}
          again={again.size}
          loose={reach.alone.size}
          onList={cards ? undefined : (of) => (above && typeof of === "string" ? setShown((had) => ({ of, nth: had?.of === "open" && of === "open" ? had.nth + 1 : 0 }) as Shown) : (under || walk(of) === false) && list(of))}
          onHold={() => {
            // let go, they go at once, though the pointer or the focus still rests on the line
            if (held) setDrafts(false);
            setHeld(!held);
          }}
          onOut={at.at === "out" ? undefined : () => go(OUT)}
          onBeside={at.at === "beside" ? undefined : () => go(BESIDE)}
          said={brief?.(docked)}
          pill={
            panel && !docked ? (
              <>
                <PageButton lab={lab} onPage={page} />
                {pill?.(unfold)}
              </>
            ) : null
          }
        />
      </div>
      {docked && panel ? <aside className="lm-lab-dock">{panel(fold, looks, page)}</aside> : null}
      {voices?.(docked, unfold)}
      <p className="lm-lab-sr" role="status">
        {heard}
      </p>
    </div>
  );
}
