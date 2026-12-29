// From two pictures to somebody who is there (ADR 0192). When both are kept the window finds eyes, mouth and pieces,
// writes the package, brings it to the daemon, and lets whoever is in it wake (waking.ts). It does so by itself when
// the second picture came while the person was here; after a step back, or when they come back later, they say when.
// What does not go together is told to the daemon, and the person has something to press: nothing here is an end.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import * as api from "../../lib/athenas";
import type { AthenaMade, Making } from "../../lib/contract";
import { lookedBody, notAlive, packageOf, type Found, type NotAlive } from "../athenas/alive";
import { tryDay } from "../athenas/files";
import { readShelf } from "../athenas/known";
import { fetchManifest } from "../athenas/shelf";
import { motionStilled } from "../../ui/look";
import { useHer } from "../her/store";
import type { Her } from "./her";
import { LOOK_MS, type Looker } from "./looks";
import { idOf, pictureBy, type Pose } from "./places";
import type { Prints } from "./prints";
import { alive as bringAlive, take, useMaking } from "./store";
import { eyesIn, laidBefore, laidCss, laidOn, settles, wakes, type EyeOf } from "./waking";
import type { Not } from "./whys";

/** What was not decided is said as most pictures are; the daemon knows better for every picture it drew. */
const USUAL = { matter: "embers", colour: "ember", pose: "front", crop: "bust", face: "matter", eyes: "iris", heart: "none" } as const;
const madeOf = (m: Making, picture: string): AthenaMade => ({ recipe: m.recipe, version: m.version, ...USUAL, ...m.chosen, ...pictureBy(m, picture)?.chosen });

/** `waits` for a second picture or a word; `works` out where everything is; `wakes`; it is `over`. */
export type WakingAt = "waits" | "works" | "wakes" | "over";
/** What cannot be: `first` and `second` name the picture it is about, `none` that something else went wrong. */
export interface NotTogether {
  why: Not | "none";
  of: NotAlive["of"];
  /** Which second picture it was. */
  lids: string;
}

/** The pictures on the page: the whole one, its eyes alone, and the eyes of the second one. */
export interface Layers {
  root: RefObject<HTMLElement>;
  picture: RefObject<HTMLImageElement>;
  over: RefObject<HTMLDivElement>;
  open: RefObject<HTMLImageElement>;
  shut: RefObject<HTMLImageElement>;
}

export interface Waking {
  at: WakingAt;
  found: Found | null;
  not: NotTogether | null;
  /** Both pictures are there, and one word is enough. */
  ready: boolean;
  wake(): void;
}

interface How {
  making: Making | null;
  /** The page is at this place. */
  here: boolean;
  her: Her | null;
  /** Where whoever wakes will stand, and where the kept picture lies until then. */
  pose: Pose;
  waits: Pose;
  layers: Layers;
  book: { print: Prints; looker: Looker } | null;
  /** The person is writing: that is finished first. */
  busy: boolean;
}

/** The window has the person's eyes. */
function useSeen(): boolean {
  const [seen, setSeen] = useState(() => document.hasFocus());
  useEffect(() => {
    const look = () => setSeen(document.hasFocus());
    addEventListener("focus", look);
    addEventListener("blur", look);
    return () => {
      removeEventListener("focus", look);
      removeEventListener("blur", look);
    };
  }, []);
  return seen;
}

export function useWaking({ making, here, her, pose, waits, layers, book, busy }: How): Waking {
  const id = making?.kept?.picture_id;
  const lids = making?.kept?.lids ? idOf(making.kept.lids) : undefined;
  const card = making?.card?.id;
  const [at, setAt] = useState<WakingAt>("waits");
  const [not, setNot] = useState<NotTogether | null>(null);
  const [there, setThere] = useState<{ id: string; found: Found | null } | null>(null);
  const run = useRef<AbortController | null>(null);
  /** The second picture was on its way while the page was open. */
  const [came, setCame] = useState(false);
  const seen = useSeen();
  const found = there && there.id === id ? there.found : null;

  useEffect(() => () => run.current?.abort(), []);
  useEffect(() => {
    if (!id || !book || !here) return;
    let open = true;
    void book.looker.found(id).then((f) => open && setThere({ id, found: f }));
    return () => {
      open = false;
    };
  }, [id, book, here]);

  const drawing = making?.doing?.what === "lids";
  const bringing = useMaking((s) => s.move === "bring" || s.move === "keep");
  useEffect(() => {
    if (drawing || (bringing && here)) {
      setCame(true);
      setNot(null);
    }
  }, [drawing, bringing, here]);
  // a step back: whoever was there is not, and waits for a word
  useEffect(() => {
    if (!card && !run.current) setAt("waits");
  }, [card]);

  // the kept picture lies where whoever is in it will stand
  const lay = useCallback(() => {
    if (!found || !layers.root.current || run.current) return;
    const laid = laidCss(laidBefore(layers.root.current, waits, found));
    for (const el of [layers.picture, layers.open, layers.shut]) if (el.current) el.current.style.transform = laid;
  }, [found, waits, layers]);
  useLayoutEffect(() => {
    lay();
    addEventListener("resize", lay);
    return () => removeEventListener("resize", lay);
  });

  const wake = useCallback(async () => {
    const now = useMaking.getState().making;
    if (run.current || !book || !now || now.card || !id || !lids) return;
    const gone = new AbortController();
    run.current = gone;
    const { signal } = gone;
    setCame(false);
    setNot(null);
    setAt("works");
    const fails = (why: NotTogether["why"], of: NotAlive["of"]) => {
      setNot({ why, of, lids });
      setAt("waits");
    };
    try {
      const looks = AbortSignal.timeout(2 * LOOK_MS);
      const where = await book.looker.found(id);
      if (!where) return fails("face", "first");
      const [first, second] = await Promise.all([book.print(id), book.print(lids)]);
      let zip: Blob;
      try {
        zip = await packageOf(first.blob, second.blob, madeOf(now, id), AbortSignal.any([signal, looks]));
      } catch (e) {
        signal.throwIfAborted();
        const no = looks.aborted ? null : notAlive(e);
        if (!no) return fails(looks.aborted ? "slow" : "none", "second");
        fails(no.why, no.of);
        // the daemon lets go of the picture that does not do, and says so
        take(await api.lookedAt(now.space_id, no.of === "first" ? lookedBody(id, no) : { picture_id: lids, fits: false }));
        return;
      }
      signal.throwIfAborted();
      if (!(await bringAlive(zip))) return setAt("waits");
      signal.throwIfAborted();
      await readShelf();
      const form = useMaking.getState().making?.card?.id;
      if (!form) return setAt("waits");
      const manifest = (await fetchManifest(form)) as { places?: { eyes?: EyeOf[] }; made?: { eyes?: string } } | null;
      signal.throwIfAborted();
      tryDay(form, true);
      const { root, picture, over, open, shut } = layers;
      const alive = her?.alive;
      const came = await alive?.bring(form);
      signal.throwIfAborted();
      if (!alive || came !== "here" || !root.current || !picture.current || !over.current || !open.current || !shut.current) return setAt("over");
      useHer.setState({ guest: form });
      setAt("wakes");
      const calm = motionStilled();
      const laid = laidOn(root.current, pose, form, where);
      for (const el of [open, shut]) el.current!.style.transform = laidCss(laid);
      await settles(picture.current, laid, calm);
      signal.throwIfAborted();
      const eyes = eyesIn(manifest?.places?.eyes ?? [], where);
      await wakes({ alive, root: root.current, pose, picture: over.current, open: open.current, shut: shut.current, eyes, closed: manifest?.made?.eyes === "lids", calm, gone: signal });
      setAt("over");
    } catch (e) {
      if (signal.aborted) return;
      console.warn("nobody woke", e);
      if (useMaking.getState().making?.card) setAt("over");
      else fails("none", "second");
    } finally {
      if (run.current === gone) run.current = null;
    }
  }, [book, id, lids, her, pose, layers]);

  const ready = !!id && !!lids && !card && at === "waits" && (!not || not.lids !== lids || not.why === "slow" || not.why === "none");
  useEffect(() => {
    if (ready && here && came && seen && !busy && found && !not) void wake();
  }, [ready, here, came, seen, busy, found, not, wake]);

  return { at: card && at === "waits" ? "over" : at, found, not, ready, wake: () => void wake() };
}
