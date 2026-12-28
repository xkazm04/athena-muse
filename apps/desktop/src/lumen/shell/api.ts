// What a stage reads and drives: `useLumen()` and four hooks. README.md beside this file is the guide.

import { createContext, useContext, useEffect, useMemo, useRef } from "react";
import type { SpaceSummary } from "../../lib/contract";
import { motionStilled } from "../../ui/look";
import { useMain } from "../../main/store";
import { t, type Locale } from "../locale/t";
import type { ReplyPlacement } from "../prefs";
import type { Palette } from "../theme/palette";
import { clearThreads, look, rest, thread } from "./attention";
import {
  back,
  closeSheet,
  drill,
  focusPanel,
  openSheet,
  setBackHandler,
  sign,
  unfocus,
  unsign,
  useHead,
  useStageHooks,
  type HeadSpec,
} from "./state";
import type { AskHandler, BackHandler, HeardHandler, KeyHandler, LookOptions, Phase, Prompt, SignItem, StageKey, Target, ThreadOptions } from "./types";
import { say, type Line } from "./words";
import type { ReactNode } from "react";

/** Where the shell stands: the open project, the stage on screen, and the reader's choices. */
export interface LumenFrame {
  project: SpaceSummary | null;
  phase: Phase | null;
  stage: StageKey;
  /** The setup's step. */
  step: string | null;
  /** The palette the person chose: every place wears it. */
  palette: Palette;
  locale: Locale;
  reply: ReplyPlacement;
}

export const LumenContext = createContext<LumenFrame | null>(null);

export interface LumenApi extends LumenFrame {
  t: typeof t;
  /** Calm motion or reduced motion: a track's own animation should land at once. */
  stilled: () => boolean;
  // attention
  look: (target: Target, label?: string, opts?: LookOptions) => Promise<void>;
  rest: () => void;
  thread: (a: Element | string, b: Element | string, opts?: ThreadOptions) => SVGGElement | null;
  clearThreads: (all?: boolean) => void;
  // her words; a `Line` carries her voice line beside its text (lumen/voice/lines.ts)
  say: (line: string | Line, opts?: { you?: string; opening?: boolean }) => Promise<void>;
  // layers
  focus: (panelId: string) => void;
  unfocus: () => void;
  drill: (title: string, body: ReactNode, from?: string) => void;
  back: () => boolean;
  // the trusted frame
  sign: (item: SignItem) => void;
  unsign: (id: string) => void;
  openSheet: (id?: string) => void;
  closeSheet: () => void;
  // the address
  go: (phase: Phase) => void;
  goSetup: (step: string) => void;
}

/** The shell, from inside a stage. */
export function useLumen(): LumenApi {
  const frame = useContext(LumenContext);
  const navigate = useMain((s) => s.navigate);
  if (!frame) throw new Error("useLumen() is for components inside the Lumen shell");
  return useMemo(
    () => ({
      ...frame,
      t,
      stilled: motionStilled,
      look,
      rest,
      thread,
      clearThreads,
      say,
      focus: (id: string) => focusPanel(id),
      unfocus,
      drill,
      back,
      sign,
      unsign,
      openSheet,
      closeSheet,
      go: (phase: Phase) => navigate({ view: "lumen", id: frame.project?.id ?? null, phase }),
      goSetup: (step: string) => navigate({ view: "setup", step }),
    }),
    [frame, navigate],
  );
}

/** The head above the panels while this stage is on screen: kicker, question, tools, sources. */
export function useStageHead(spec: HeadSpec | null): void {
  useEffect(() => {
    useHead.setState({ spec });
  }, [spec]);
  useEffect(() => () => useHead.setState({ spec: null }), []);
}

/** The suggestions above the question box while this stage is on screen; null gives the shell's own. */
export function usePrompts(list: Prompt[] | null): void {
  useEffect(() => {
    useStageHooks.setState({ prompts: list });
    return () => useStageHooks.setState({ prompts: null });
  }, [list]);
}

function useLatest<T>(value: T) {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}

/** A question reaches this handler first; true keeps it from her turn (a pointed question, a prepared one).
 *  `hint` stands in the empty box in place of the shell's own words. */
export function useAskHandler(fn: AskHandler | null, hint: string | null = null): void {
  const ref = useLatest(fn);
  const on = fn !== null;
  useEffect(() => {
    if (!on) return;
    useStageHooks.setState({ ask: (text, refs) => ref.current?.(text, refs) ?? false, hint });
    return () => useStageHooks.setState({ ask: null, hint: null });
  }, [on, ref, hint]);
}

/** What the person said aloud reaches this handler before it stands in the question box; true keeps it from there. */
export function useHeardHandler(fn: HeardHandler): void {
  const ref = useLatest(fn);
  useEffect(() => {
    useStageHooks.setState({ heard: (text, alone) => ref.current(text, alone) });
    return () => useStageHooks.setState({ heard: null });
  }, [ref]);
}

/** What stands in the question box beside its own buttons while this stage is on screen. */
export function useAskBeside(node: ReactNode): void {
  useEffect(() => {
    useStageHooks.setState({ beside: node });
    return () => useStageHooks.setState({ beside: null });
  }, [node]);
}

/** A key reaches this handler before the shell's keymap (B in a build-up opens the whole blueprint). */
export function useKeyHandler(fn: KeyHandler | null): void {
  const ref = useLatest(fn);
  const on = fn !== null;
  useEffect(() => {
    if (!on) return;
    useStageHooks.setState({ key: (e) => ref.current?.(e) ?? false });
    return () => useStageHooks.setState({ key: null });
  }, [on, ref]);
}

/** Escape inside a focused panel reaches this handler before the panel closes (a layer of the stage's own). */
export function useBackHandler(fn: BackHandler | null): void {
  const ref = useLatest(fn);
  const on = fn !== null;
  useEffect(() => {
    if (!on) return;
    setBackHandler((id) => ref.current?.(id) ?? false);
    return () => setBackHandler(null);
  }, [on, ref]);
}
