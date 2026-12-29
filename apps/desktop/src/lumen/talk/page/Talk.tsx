// A talk of hers, where it was put: her words above a line, what can be chosen hanging from it, the person's own words
// at the foot (lumen/talk/play.ts plays it). It fills the place it is given and measures that, not the window: the
// whole of it, one half beside a page, or a panel. Load it through lumen/talk (index.ts), which is lazy.

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { motionStilled } from "../../../ui/look";
import { follow, joined, written } from "../../her/written";
import { t } from "../../locale/t";
import { createLine, type DrawnLine } from "../../meeting/stage/line";
import type { Box, EarsNow, Light } from "../../meeting/types";
import "../../theme/palette";
import { onKey } from "../keys";
import { createTalk, type Course, type Talk as Playing, type Voice } from "../play";
import type { Turn } from "../steps";
import { createTalkView } from "../view";
import { Deck } from "./Decks";
import { Said, Yours } from "./Said";
import { Foot, Note, Understood } from "./Strips";
import { useTalk } from "./use";
import "./talk.css";

export interface TalkProps extends Course {
  /** The answers there are already: the talk goes on after them. Read when it is put up. */
  turns?: readonly Turn[];
  /** The light the place stands in; the colours themselves come from the palette around it. */
  light: Light;
  /** Her voice and her ears, where the place has them. Whoever made them gives them back. */
  voice?: Voice | null;
  /** What the talk is called for somebody who cannot see it. */
  label?: string;
  /** Where its line lies now, as a share of its height: she may stand there. */
  onLine?(share: number): void;
  /** Where her words and yours stand now, in points of the window, and how high her sentence is: what is drawn behind
   *  them makes room. */
  onWords?(box: Box | null, high: number): void;
  /** Where it is said what she understood, when the place has a better one than over her. */
  understood?: HTMLElement | null;
}

/** The line is drawn for so long after the last thing that could move it. */
const AWAKE_MS = 2600;
const NO_EARS: EarsNow = { on: false, level: 0, wave: null };

export default function Talk({ turns = [], light, voice = null, label, onLine, onWords, understood, ...course }: TalkProps) {
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const line = useRef<DrawnLine | null>(null);
  const wake = useRef(() => {});
  const [idle] = useState(createTalkView);
  const [talk, setTalk] = useState<Playing | null>(null);
  // what decides the next step may be a new function with every drawing: the talk always asks the last one
  const now = useRef(course);
  now.current = course;
  const first = useRef({ turns, light });

  useEffect(() => {
    const el = root.current!;
    let undo = () => {};
    // React runs an effect twice while the app is developed: she is made once, for the one that stays
    const soon = setTimeout(() => {
      const calm = motionStilled();
      const drawn = createLine(canvas.current!, { calm, light: first.current.light });
      line.current = drawn;
      const cards = () => [...el.querySelectorAll<HTMLElement>('[data-hang="down"] [data-card]:enabled')];
      const step = (by: 1 | -1) => {
        const all = cards();
        const at = all.indexOf(document.activeElement as HTMLElement);
        all[at < 0 ? (by > 0 ? 0 : all.length - 1) : (at + by + all.length) % all.length]?.focus();
      };
      const input = {
        focus: () => field.current?.focus({ preventScroll: true }),
        // the keyboard stays in the talk
        blur: () => el.focus({ preventScroll: true }),
        text: () => field.current?.value ?? "",
        set(text: string) {
          if (field.current) field.current.value = text;
        },
      };
      const made = createTalk(
        {
          line: drawn,
          voice,
          box(card) {
            const at = [...el.querySelectorAll<HTMLElement>("[data-card]")].find((c) => c.dataset.card === card)?.getBoundingClientRect();
            const from = el.getBoundingClientRect();
            return at && at.width ? { left: at.left - from.left, right: at.right - from.left, top: at.top - from.top, bottom: at.bottom - from.top } : null;
          },
          field: input,
          step,
          now: () => new Date(),
          calm: motionStilled,
        },
        {
          next: (turns, how) => now.current.next(turns, how),
          onTurns: (turns) => now.current.onTurns?.(turns),
          onOver: (turns) => now.current.onOver?.(turns),
          ...(now.current.read ? { read: (text, around) => now.current.read!(text, around) } : {}),
          get thinks() {
            return now.current.thinks;
          },
        },
      );

      // ---------- the line moves only while something moves it ----------
      let frame = 0;
      let was = 0;
      let until = 0;
      const draw = (at: number) => {
        const dt = was ? (at - was) / 1000 : 1 / 60;
        was = at;
        drawn.frame(dt, voice?.sound.frame() ?? null, voice?.live.now() ?? NO_EARS);
        const goes = made.busy || made.view.getState().at === "thinks" || made.view.getState().reads || voice?.live.mic;
        frame = goes || at < until ? requestAnimationFrame(draw) : 0;
      };
      wake.current = () => {
        until = performance.now() + AWAKE_MS;
        if (frame) return;
        was = 0;
        frame = requestAnimationFrame(draw);
      };
      const off = made.view.subscribe(() => wake.current());

      const measure = () => {
        const { clientWidth: w, clientHeight: h } = el;
        if (!w || !h) return;
        drawn.size(w, h, Math.min(2, window.devicePixelRatio || 1));
        made.resize(w, h);
        wake.current();
      };
      const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
      watch?.observe(el);
      measure();

      const keys = (e: KeyboardEvent) => onKey(e, made, { field: input, step });
      el.addEventListener("keydown", keys);
      setTalk(made);
      made.start(first.current.turns);
      undo = () => {
        cancelAnimationFrame(frame);
        el.removeEventListener("keydown", keys);
        watch?.disconnect();
        off();
        made.dispose();
        drawn.dispose();
        line.current = null;
        wake.current = () => {};
        setTalk(null);
      };
    }, 0);
    return () => {
      clearTimeout(soon);
      undo();
    };
  }, [voice]);

  useEffect(() => {
    line.current?.light(light);
    wake.current();
  }, [light, talk]);

  const view = talk?.view ?? idle;
  const room = useTalk(view, (v) => v.room);
  const at = useTalk(view, (v) => v.at);
  const drawnAt = useRef(onLine);
  drawnAt.current = onLine;
  const share = room.h ? room.line / room.h : 0;
  useEffect(() => {
    if (talk && share) drawnAt.current?.(share);
  }, [talk, share]);
  const wordsAt = useRef(onWords);
  wordsAt.current = onWords;
  const told = !!onWords;
  useEffect(() => {
    if (!talk || !told) return;
    const el = root.current!;
    const say = () => el.querySelector<HTMLElement>(".lm-tl-say:not([data-off])");
    const end = follow(
      () => joined(written(say()), written(el.querySelector<HTMLElement>(".lm-tl-you[data-on]"))),
      (box) => wordsAt.current?.(box, say()?.offsetHeight ?? 0),
    );
    return () => {
      end();
      wordsAt.current?.(null, 0);
    };
  }, [talk, told]);
  const byKeys = useTalk(view, (v) => v.keys);
  const n = useTalk(view, (v) => v.hanging?.n ?? 0);

  // the keyboard stays in the talk: what it stood on goes with the question it belonged to
  useLayoutEffect(() => {
    const el = root.current;
    const on = document.activeElement;
    if (talk && el && (on === document.body || on === null)) el.focus({ preventScroll: true });
  }, [talk, n, at]);

  const local = (e: PointerEvent) => {
    const from = root.current!.getBoundingClientRect();
    return [e.clientX - from.left, e.clientY - from.top] as const;
  };

  return (
    <section
      ref={root}
      className="lm-tl"
      aria-label={label ?? t("talk.title")}
      tabIndex={-1}
      data-room={room.as}
      data-at={at}
      data-keys={byKeys ? "" : undefined}
      data-calm={motionStilled() ? "" : undefined}
      style={{ "--lm-tl-z": room.z, "--lm-tl-ly": `${room.line}px` } as CSSProperties}
      onPointerMove={(e) => {
        talk?.moved();
        const [x, y] = local(e);
        const off = (e.target as Element).closest("[data-apart]") !== null;
        if (off) line.current?.leave();
        else line.current?.pointer(x, y, e.buttons > 0);
        wake.current();
      }}
      onPointerLeave={() => {
        line.current?.leave();
        talk?.over(null);
      }}
      onPointerDown={(e) => {
        view.setState({ keys: false });
        if (e.button === 0 && !(e.target as Element).closest("[data-apart]")) talk?.hush();
      }}
    >
      <canvas ref={canvas} className="lm-tl-line" aria-hidden="true" />
      {understood === undefined ? <Understood view={view} talk={talk} /> : understood && createPortal(<Understood view={view} talk={talk} />, understood)}
      <Said view={view} />
      <Yours view={view} />
      <Deck view={view} talk={talk} />
      <Note view={view} />
      <Foot view={view} talk={talk} field={field} />
    </section>
  );
}
