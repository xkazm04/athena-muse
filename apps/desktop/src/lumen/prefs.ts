// What Lumen reads of the person's choices: the palette, the locale and where her replies appear. The
// palette and the locale are settings (ADR 0082: `Look.palette`, `SettingsView.locale`); where her replies
// appear is kept on this computer, as the prototype keeps it. Each is read through this adapter: the
// settings view when it carries the field, else what this window kept, else the default. A choice is kept
// here and handed to `persist`, which the shell wires to the settings routes (`persistToSettings`).

import { create } from "zustand";
import { setLocale as setLocaleSetting, setLook } from "../lib/api";
import type { SettingsView } from "../lib/contract";
import { localKey } from "../lib/local";
import { DEFAULT_LOCALE, isLocale, type Locale } from "./locale/t";
import { DEFAULT_PALETTE, isPalette, type Palette } from "./theme/palette";

/** Floating (the default), an island in the header, or the dock's corner (DESIGN.md "Where Athena's replies appear"). */
export type ReplyPlacement = "float" | "header" | "corner";
export const REPLY_PLACEMENTS: readonly ReplyPlacement[] = ["float", "header", "corner"];
export const DEFAULT_REPLY: ReplyPlacement = "float";

export function isReplyPlacement(v: unknown): v is ReplyPlacement {
  return typeof v === "string" && (REPLY_PLACEMENTS as readonly string[]).includes(v);
}

export interface LumenPrefs {
  palette: Palette;
  locale: Locale;
  reply: ReplyPlacement;
}

export const DEFAULT_PREFS: LumenPrefs = { palette: DEFAULT_PALETTE, locale: DEFAULT_LOCALE, reply: DEFAULT_REPLY };

/** Storage keys on this computer (lib/local keeps an empty run's apart). */
export const PREF_KEYS: Record<keyof LumenPrefs, string> = {
  palette: "athena.lumen.palette",
  locale: "athena.lumen.locale",
  reply: "athena.lumen.reply",
};

const VALID: { [K in keyof LumenPrefs]: (v: unknown) => v is LumenPrefs[K] } = {
  palette: isPalette,
  locale: isLocale,
  reply: isReplyPlacement,
};

/**
 * The fields the settings view carries: `look.palette` and `locale.locale` (ADR 0082). Anything missing or
 * unknown (an older daemon, a value this build does not know) is left out. Where her replies appear is not
 * a setting: it stays on this computer.
 */
export function fromSettings(view: SettingsView | null | undefined): Partial<LumenPrefs> {
  if (!view) return {};
  const out: Partial<LumenPrefs> = {};
  const palette: unknown = view.look?.palette;
  if (isPalette(palette)) out.palette = palette;
  const locale: unknown = view.locale?.locale;
  if (isLocale(locale)) out.locale = locale;
  return out;
}

/** Hands a choice to the daemon: the palette through the look, the locale through its own route. */
export async function persistToSettings(patch: Partial<LumenPrefs>): Promise<void> {
  if (patch.palette) await setLook({ palette: patch.palette });
  if (patch.locale) await setLocaleSetting(patch.locale);
}

function readLocal<K extends keyof LumenPrefs>(key: K): LumenPrefs[K] | undefined {
  try {
    const raw = window.localStorage.getItem(localKey(PREF_KEYS[key]));
    return raw !== null && VALID[key](raw) ? (raw as LumenPrefs[K]) : undefined;
  } catch {
    return undefined;
  }
}

function writeLocal<K extends keyof LumenPrefs>(key: K, value: LumenPrefs[K]): void {
  try {
    window.localStorage.setItem(localKey(PREF_KEYS[key]), value);
  } catch {
    // storage blocked: the choice holds for this session only
  }
}

/** What this window kept, each field on its own. */
export function readLocalPrefs(): Partial<LumenPrefs> {
  const out: Partial<LumenPrefs> = {};
  for (const k of Object.keys(PREF_KEYS) as (keyof LumenPrefs)[]) {
    const v = readLocal(k);
    if (v !== undefined) (out as Record<string, unknown>)[k] = v;
  }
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
    const session = { ...useLocalPrefs.getState().session };
    delete session[key];
    useLocalPrefs.setState({ session });
    throw e;
  }
}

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
