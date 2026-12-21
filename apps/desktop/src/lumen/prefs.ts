// What Lumen reads of the person's choices: the palette, the locale and where her replies appear. The
// wire contract does not carry them yet (the contract track adds `Look.palette`, a locale setting and the
// reply placement), so each is read through this adapter: the settings view when it carries the field,
// else what this window kept, else the default. A choice is kept here and handed to `persist`, which the
// Director wires to the settings routes once they exist; until then it is a no-op.

import { create } from "zustand";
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
 * The fields the settings view will carry once the contract lands, read without its types: `look.palette`,
 * `locale` and `reply` (or `look.reply`). Anything missing or unknown is left out.
 */
export function fromSettings(view: SettingsView | null | undefined): Partial<LumenPrefs> {
  if (!view) return {};
  const loose = view as unknown as { look?: Record<string, unknown>; locale?: unknown; reply?: unknown };
  const out: Partial<LumenPrefs> = {};
  const palette = loose.look?.palette;
  if (isPalette(palette)) out.palette = palette;
  if (isLocale(loose.locale)) out.locale = loose.locale;
  const reply = loose.reply ?? loose.look?.reply;
  if (isReplyPlacement(reply)) out.reply = reply;
  return out;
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

/** The Director wires this to the settings routes once the contract carries the fields. */
export function setPrefsPersist(fn: Persist): void {
  persist = fn;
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
