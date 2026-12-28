// What Lumen reads of the person's choices: the palette, her form, their own colour, the locale and where her
// replies appear. All but the last are settings (ADR 0082, 0109, 0127: `Look.palette`, `.form`, `.accent`,
// `SettingsView.locale`); where her replies appear is kept on this computer, as the prototype keeps it. Each is read through this adapter: the
// settings view when it carries the field, else what this window kept, else the default. A choice is kept
// here and handed to `persist`, which the shell wires to the settings routes (`persistToSettings`).

import { useEffect } from "react";
import { create } from "zustand";
import { setLocale as setLocaleSetting, setLook } from "../lib/api";
import { HUE_MAX, type AthenaForm, type LookBody, type SettingsView } from "../lib/contract";
import { localKey } from "../lib/local";
import { DEFAULT_LOCALE, isLocale, type Locale } from "./locale/t";
import { DEFAULT_FORM, isForm } from "./meeting/forms";
import { paletteAt, untilNextLight } from "./theme/clock";
import { DEFAULT_PALETTE, isPalette, type Palette } from "./theme/palette";

/** Floating (the default), an island in the header, or the dock's corner (DESIGN.md "Where Athena's replies appear"). */
export type ReplyPlacement = "float" | "header" | "corner";
export const REPLY_PLACEMENTS: readonly ReplyPlacement[] = ["float", "header", "corner"];
export const DEFAULT_REPLY: ReplyPlacement = "float";

export function isReplyPlacement(v: unknown): v is ReplyPlacement {
  return typeof v === "string" && (REPLY_PLACEMENTS as readonly string[]).includes(v);
}

/** The person's own colour, a hue (ADR 0127), or the palette's own. */
export type Accent = number | "own";

export const isAccent = (v: unknown): v is Accent => v === "own" || (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= HUE_MAX);

export interface LumenPrefs {
  palette: Palette;
  form: AthenaForm;
  accent: Accent;
  locale: Locale;
  reply: ReplyPlacement;
}

export const DEFAULT_PREFS: LumenPrefs = { palette: DEFAULT_PALETTE, form: DEFAULT_FORM, accent: "own", locale: DEFAULT_LOCALE, reply: DEFAULT_REPLY };

/** Storage keys on this computer (lib/local keeps an empty run's apart). */
export const PREF_KEYS: Record<keyof LumenPrefs, string> = {
  palette: "athena.lumen.palette",
  form: "athena.lumen.form",
  accent: "athena.lumen.accent",
  locale: "athena.lumen.locale",
  reply: "athena.lumen.reply",
};

/** Beside the palette on this computer: the person's clock decides it (ADR 0109). */
const LIGHT_BY_KEY = "athena.lumen.lightBy";

const VALID: { [K in keyof LumenPrefs]: (v: unknown) => v is LumenPrefs[K] } = {
  palette: isPalette,
  form: isForm,
  accent: isAccent,
  locale: isLocale,
  reply: isReplyPlacement,
};

/**
 * The fields the settings view carries: `look` (its palette, her form, the person's colour) and
 * `locale.locale`. Anything missing or unknown (an older daemon, a value this build does not know) is left
 * out, but for the colour: a look without one has the palette's own. Where her replies appear is not a
 * setting: it stays on this computer. When the clock decides the light, the palette is the one of `at`.
 */
export function fromSettings(view: SettingsView | null | undefined, at: Date = new Date()): Partial<LumenPrefs> {
  if (!view) return {};
  const out: Partial<LumenPrefs> = {};
  const palette: unknown = view.look?.palette;
  if (view.look?.light_by === "clock") out.palette = paletteAt(at);
  else if (isPalette(palette)) out.palette = palette;
  if (isForm(view.look?.form)) out.form = view.look.form;
  if (view.look) out.accent = isAccent(view.look.accent) ? view.look.accent : "own";
  const locale: unknown = view.locale?.locale;
  if (isLocale(locale)) out.locale = locale;
  return out;
}

/** Hands a choice to the daemon: what is seen through the look, the locale through its own route. */
export async function persistToSettings(patch: Partial<LumenPrefs>): Promise<void> {
  const look: LookBody = {
    // a palette chosen by hand holds: the clock does not change it any more
    ...(patch.palette ? { palette: patch.palette, light_by: "hand" } : {}),
    ...(patch.form ? { form: patch.form } : {}),
    ...(patch.accent === undefined ? {} : { accent: patch.accent }),
  };
  if (Object.keys(look).length) await setLook(look);
  if (patch.locale) await setLocaleSetting(patch.locale);
}

function readLocal<K extends keyof LumenPrefs>(key: K): LumenPrefs[K] | undefined {
  try {
    const raw = window.localStorage.getItem(localKey(PREF_KEYS[key]));
    const value: unknown = key === "accent" && raw && /^\d+$/.test(raw) ? Number(raw) : raw;
    return VALID[key](value) ? value : undefined;
  } catch {
    return undefined;
  }
}

function writeLocal<K extends keyof LumenPrefs>(key: K, value: LumenPrefs[K]): void {
  try {
    window.localStorage.setItem(localKey(PREF_KEYS[key]), String(value));
  } catch {
    // storage blocked: the choice holds for this session only
  }
}

/** Keeps on this computer who decides the light, so the next start wears the right one from its first picture. */
export function keepLightBy(by: "hand" | "clock"): void {
  try {
    window.localStorage.setItem(localKey(LIGHT_BY_KEY), by);
  } catch {
    // storage blocked: the settings say it a moment later
  }
}

/** Keeps the light the settings carry, for the first picture of the next start. */
export function keepLight(palette: Palette, by: "hand" | "clock"): void {
  writeLocal("palette", palette);
  keepLightBy(by);
}

/** Keeps who she is and the person's colour, for the same picture. */
export function keepHer(form: AthenaForm, accent: Accent): void {
  if (isForm(form)) writeLocal("form", form);
  writeLocal("accent", accent);
}

function byClock(): boolean {
  try {
    return window.localStorage.getItem(localKey(LIGHT_BY_KEY)) === "clock";
  } catch {
    return false;
  }
}

/** What this window kept, each field on its own. */
export function readLocalPrefs(): Partial<LumenPrefs> {
  const out: Partial<LumenPrefs> = {};
  for (const k of Object.keys(PREF_KEYS) as (keyof LumenPrefs)[]) {
    const v = readLocal(k);
    if (v !== undefined) (out as Record<string, unknown>)[k] = v;
  }
  if (byClock()) out.palette = paletteAt(new Date());
  return out;
}

/**
 * The settings view over what this window kept, over the defaults; a choice made in this session stands
 * over all three, so a setting still on its way back never undoes it.
 */
export function resolvePrefs(
  view: SettingsView | null | undefined,
  local: Partial<LumenPrefs>,
  session: Partial<LumenPrefs> = {},
): LumenPrefs {
  return { ...DEFAULT_PREFS, ...local, ...fromSettings(view), ...session };
}

type Persist = (patch: Partial<LumenPrefs>) => Promise<unknown> | void;
let persist: Persist = () => undefined;

/** The shell wires this to `persistToSettings`; tests swap in their own. */
export function setPrefsPersist(fn: Persist): void {
  persist = fn;
}

/**
 * A choice made in Settings: kept and painted at once, as `set` does, then handed to the daemon and its
 * answer awaited, so a refusal can be shown beside the control. A refused choice leaves this session, and
 * the stored one shows again.
 */
export async function choosePref<K extends keyof LumenPrefs>(key: K, value: LumenPrefs[K]): Promise<void> {
  writeLocal(key, value);
  const before = useLocalPrefs.getState().session;
  useLocalPrefs.setState({ session: { ...before, [key]: value } });
  try {
    await persist({ [key]: value } as Partial<LumenPrefs>);
  } catch (e) {
    // the one before it, when this session kept one, is what is stored now
    const session = { ...useLocalPrefs.getState().session };
    const was = before[key];
    delete session[key];
    if (was !== undefined) {
      session[key] = was;
      writeLocal(key, was);
    }
    useLocalPrefs.setState({ session });
    throw e;
  }
}

/** How often the person's clock has come to another light. Whoever shows the choices reads it (avatar/now.ts): the
 *  settings stay as they are and only mean something else from then on. */
export const useClockTurn = create<{ n: number }>()(() => ({ n: 0 }));

/** Tells when the person's clock comes to the next light, and keeps on this computer who decides it. */
export function useLightBy(by: "hand" | "clock" | undefined): void {
  useEffect(() => {
    if (by === undefined) return;
    keepLightBy(by);
    if (by !== "clock") return;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      clearTimeout(timer);
      useClockTurn.setState(({ n }) => ({ n: n + 1 }));
      timer = setTimeout(next, untilNextLight(new Date()) + 500);
    };
    next();
    // a computer that slept wakes up in another light
    const woke = () => document.visibilityState === "visible" && next();
    document.addEventListener("visibilitychange", woke);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", woke);
    };
  }, [by]);
}

/** What was chosen in this session gives way to the settings: they were just written another way. */
export function letGo(key: keyof LumenPrefs): void {
  const session = { ...useLocalPrefs.getState().session };
  delete session[key];
  useLocalPrefs.setState({ session });
}

/**
 * The colour the person is only looking at (`lumen/avatar/tried.ts`): the whole window wears it, nothing is kept, and
 * it is gone when they look away. It stands over the one that was chosen.
 */
export const useTrying = create<{ accent?: Accent }>()(() => ({}));

interface LocalPrefsState {
  /** What this window kept, read once. */
  local: Partial<LumenPrefs>;
  /** What the person chose in this session. */
  session: Partial<LumenPrefs>;
  set: <K extends keyof LumenPrefs>(key: K, value: LumenPrefs[K]) => void;
  /** Tests start from what storage holds now. */
  reread: () => void;
}

export const useLocalPrefs = create<LocalPrefsState>()((set, get) => ({
  local: typeof window === "undefined" ? {} : readLocalPrefs(),
  session: {},
  set: (key, value) => {
    writeLocal(key, value);
    set({ session: { ...get().session, [key]: value } });
    void Promise.resolve(persist({ [key]: value } as Partial<LumenPrefs>)).catch(() => undefined);
  },
  reread: () => set({ local: readLocalPrefs(), session: {} }),
}));
