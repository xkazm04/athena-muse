// Every single thing that can be changed, made out of the items (lumen/settings) and of the daemon's catalogue (ADR
// NEXT-sp). An item's own controls are drawn as they are; what is only on or off, one of a few, or a number is given as
// that, so each version draws it its own way. An item nobody took apart here still is there, as a whole.

import { useCallback, useEffect, useMemo } from "react";
import * as api from "../../../lib/api";
import type { Connection, Look, UsageSetting } from "../../../lib/contract";
import { useMain } from "../../../main/store";
import { applyLook, DEFAULT_LOOK, EFFECTS_CHOICES, MOTION_CHOICES, THEME_CHOICES, TYPE_SCALES } from "../../../ui/look";
import { useByClock, useKept } from "../../avatar/now";
import { WhoElse } from "../../consult/WhoElse";
import { andList, clockOf, dateFormat, numberFormat, wholeUsdOf } from "../../locale/format";
import { en, type MessageKey } from "../../locale/en";
import { t, type Locale } from "../../locale/t";
import { FORMS } from "../../meeting/forms";
import { inOtherLight } from "../../motion/light";
import { choosePref, letGo, REPLY_PLACEMENTS, useLocalPrefs, type ReplyPlacement } from "../../prefs";
import { AccountRow, NAME, STATUS, useConnections } from "../../settings/accounts";
import { Erase, Export, Folder, Retention } from "../../settings/data";
import { EngineList, engineFact, engineName, hasKey, Keys } from "../../settings/engine";
import { useItems } from "../../settings/items";
import { useLabSettings } from "../../settings/lab";
import { useLinks } from "../../settings/links";
import { CHECKINS, Name, Style } from "../../settings/manner";
import { inIt, useProjects } from "../../settings/people/item";
import type { Item, ItemDef } from "../../settings/types";
import { sideLine, VoiceSide } from "../../settings/voice";
import { CALM, toneName } from "../../setup/tone";
import { PALETTES, PALETTE_INFO, type Palette } from "../../theme/palette";
import { useVoiceStatus } from "../../voice/status";
import { type Control, GROUP_OF, isHour, isMoved, isShare, MOVED, type Option, orderOf, placeOf, type Value, type Way } from "./model";

/** The words of `key`, or none where there are none: a setting this window does not know yet has none. */
export const maybe = (key: string): string | undefined => (key in en ? t(key as MessageKey) : undefined);
const everyday = (id: string) => maybe(`pp.settings.f.${id}`) ?? "";

// ---------- the catalogue ----------

const LONG: Record<string, string> = { minutes: "minute", hours: "hour", days: "day", seconds: "second" };

/** A value of the catalogue in words: with its unit, unless the setting's own name says what is counted. */
export function valueWords(s: UsageSetting, value: Value | undefined): string {
  if (value === undefined) return t("pp.settings.notSet");
  if (typeof value === "boolean") return t(value ? "pp.settings.on" : "pp.settings.off");
  if (typeof value === "string") return maybe(`pp.settings.c.${value}`) ?? value;
  if (isHour(s.unit)) return clockOf(new Date(2000, 0, 1, value)).replace(/\s/g, "\u00a0"); // an hour is not broken off its half of the day
  if (s.unit === "USD") return wholeUsdOf(value);
  if (isShare(s.unit)) return numberFormat({ style: "percent" }).format(value);
  if (s.unit === "percent") return numberFormat({ style: "percent", maximumFractionDigits: 1 }).format(value / 100);
  if (s.unit === "KB" || s.unit === "MB") return numberFormat({ style: "unit", unit: s.unit === "KB" ? "kilobyte" : "megabyte", unitDisplay: "short" }).format(value);
  if (s.unit === "milliseconds") return numberFormat({ style: "unit", unit: "second", unitDisplay: "long", maximumFractionDigits: 2 }).format(value / 1000);
  const unit = s.unit ? LONG[s.unit] : undefined;
  return unit ? numberFormat({ style: "unit", unit, unitDisplay: "long" }).format(value) : numberFormat().format(value);
}

async function keep(key: string, value: Value | null): Promise<void> {
  useLabSettings.getState().put(await api.setUsageSetting(key, value));
  if (key === "projects_max") useMain.getState().putSettings(await api.settings());
}

function catalogued(s: UsageSetting): Control {
  const { group, topic } = placeOf(s.key);
  const set = (value: Value | null) => keep(s.key, value);
  const way: Way =
    s.kind === "flag"
      ? { kind: "flag", on: s.value === true, set }
      : s.kind === "choice"
        ? { kind: "choice", value: String(s.value), options: (s.choices ?? []).map((c) => ({ value: c, label: valueWords(s, c) })), set }
        : { kind: "number", setting: s, set };
  const own = s.default === undefined ? s.value !== undefined : s.value !== s.default;
  return {
    id: s.key,
    group,
    topic,
    item: topic === "lab" ? "lab" : null,
    title: maybe(`pp.settings.s.${s.key}`) ?? s.label,
    // the daemon's own words find it too, whatever language is read
    words: `${everyday(s.key)} ${s.label} ${s.key.replace(/[._]/g, " ")}`,
    value: valueWords(s, s.value),
    raw: JSON.stringify(s.value ?? null),
    ...(own ? { usual: valueWords(s, s.default), reset: () => set(null) } : {}),
    way,
  };
}

// ---------- the look ----------

const REPLY: Record<ReplyPlacement, MessageKey> = { float: "replies.float", header: "replies.header", corner: "replies.corner" };
const LANGUAGES: readonly { value: Locale; label: string; hint?: MessageKey }[] = [
  { value: "en", label: "English" },
  { value: "ar", label: "العربية", hint: "locale.ar.draft" },
];

function useLook(): Control[] {
  const view = useMain((s) => s.settings);
  const prefs = useKept();
  const byClock = useByClock();
  return useMemo(() => {
    const look = view?.look ?? DEFAULT_LOOK;
    const known = view !== null;
    const { putSettings, loadSettings } = useMain.getState();
    const put = async (patch: Partial<Look>) => {
      applyLook({ ...look, ...patch }); // seen before it is written: the person is looking at the result
      try {
        putSettings(await api.setLook(patch));
      } catch (e) {
        void loadSettings();
        throw e;
      }
    };
    const of = (id: string, title: string, value: string, options: readonly Option[], set: (v: string) => Promise<unknown>): Control => ({
      id,
      group: "look",
      topic: "own",
      item: "look",
      title,
      words: everyday(id),
      value: known ? (options.find((o) => o.value === value)?.label ?? value) : null,
      raw: known ? value : null,
      way: { kind: "choice", value, options, set },
    });
    // each choice's words are named for it, so one that is added to the look is here as soon as it has words
    const row = (id: "type_scale" | "theme" | "motion" | "effects", part: "scale" | "theme" | "motion" | "effects", title: MessageKey, choices: readonly string[]) =>
      of(
        id,
        t(title),
        look[id],
        choices.map((v) => ({ value: v, label: maybe(`settings.look.${part}.${v}`) ?? v, hint: maybe(`settings.look.${part}.${v}.hint`) })),
        (v) => put({ [id]: v } as Partial<Look>),
      );
    return [
      row("type_scale", "scale", "settings.look.scale", TYPE_SCALES),
      of(
        "palette",
        t("settings.look.palette"),
        byClock ? "clock" : prefs.palette,
        [...PALETTES.map((p) => ({ value: p, label: t(PALETTE_INFO[p].name), hint: t(PALETTE_INFO[p].sub) })), { value: "clock", label: t("settings.look.palette.clock"), hint: t("settings.look.palette.clock.hint") }],
        async (v) => {
          if (v !== "clock") return inOtherLight(() => choosePref("palette", v as Palette));
          const settings = await api.setLook({ light_by: "clock" });
          return inOtherLight(() => {
            putSettings(settings);
            letGo("palette");
          });
        },
      ),
      of(
        "locale",
        t("settings.look.lang"),
        prefs.locale,
        LANGUAGES.map(({ hint, ...l }) => ({ ...l, ...(hint ? { hint: t(hint) } : {}) })),
        async (v) => choosePref("locale", v as Locale),
      ),
      row("motion", "motion", "settings.look.motion", MOTION_CHOICES),
      row("effects", "effects", "settings.look.effects", EFFECTS_CHOICES),
      of(
        "reply",
        t("pp.settings.t.reply"),
        prefs.reply,
        REPLY_PLACEMENTS.map((v) => ({ value: v, label: t(REPLY[v]), hint: maybe(`replies.${v}.sub`) })),
        async (v) => useLocalPrefs.getState().set("reply", v as ReplyPlacement),
      ),
      row("theme", "theme", "pp.settings.t.theme", THEME_CHOICES),
      {
        id: "form",
        group: "look",
        topic: "own",
        item: "look",
        title: t("pp.settings.t.form"),
        hint: t("pp.settings.h.form"),
        words: everyday("form"),
        value: t(FORMS[prefs.form].name),
        raw: prefs.form,
        way: { kind: "away", go: () => useMain.getState().navigate({ view: "avatar", step: null }) },
      },
    ];
  }, [view, prefs, byClock]);
}

// ---------- the items ----------

type Part = Pick<Control, "id" | "title" | "way"> & Partial<Control>;

const accountNeeds = (c: Connection): Control["needs"] =>
  c.problem || c.status === "needs_sign_in" ? { standing: "missing", why: c.problem || t("pp.settings.why.signin", { name: t(NAME[c.kind]) }) } : undefined;

export interface Settings {
  controls: Control[];
  items: ItemDef[];
  /** What could not be read, each reason once, and how it is tried again. */
  problems: { why: string; again: () => void }[];
  /** Something is still being read for the first time. */
  reading: boolean;
}

export function useSettings(): Settings {
  const items = useItems();
  const look = useLook();
  const view = useMain((s) => s.settings);
  const navigate = useMain((s) => s.navigate);
  const projects = useMain((s) => s.spaces.length);
  const catalogue = useLabSettings();
  const voice = useVoiceStatus((s) => s.status);
  const accounts = useConnections((s) => s.value);
  const links = useLinks((s) => s.value);
  const shared = useProjects((s) => s.value);

  const def = useCallback((id: Item) => items.find((i) => i.id === id), [items]);
  const list = catalogue.value;
  // what belongs together stands together; one the window does not know comes last
  const chosen = useMemo(() => (list ?? []).map(catalogued).sort((a, b) => orderOf(a.id) - orderOf(b.id)), [list]);

  // the items are made anew with every drawing; what they say is told by these
  const said = items.map((i) => `${i.id}:${i.state}:${i.standing ?? ""}:${i.word ?? ""}:${i.title}`).join("|");
  const own = useMemo<Control[]>(() => {
    const panel = (draw: () => React.ReactNode): Way => ({ kind: "panel", draw });
    const missing = (id: Item): Control["needs"] => (def(id)?.standing === "missing" ? { standing: "missing", why: def(id)!.word ?? t("settings.standing.missing") } : undefined);
    const make = (item: Item, part: Part): Control => ({ group: GROUP_OF[item], topic: "own", item, words: everyday(part.id), value: null, raw: null, ...part });
    const out: Control[] = [];

    const fact = engineFact(view);
    const keys = view ? Object.values(view.keys ?? {}).filter(hasKey).length : 0;
    out.push(
      make("engine", {
        id: "engine",
        title: t("pp.settings.t.engine"),
        hint: view ? fact.line : undefined,
        value: view ? engineName(view.engine) : null,
        raw: view ? `${view.engine} ${view.model ?? ""}` : null,
        needs: fact.standing === "missing" || fact.standing === "todo" ? { standing: fact.standing, why: fact.line } : undefined,
        way: panel(() => <EngineList />),
      }),
      make("engine", { id: "keys", title: t("pp.settings.t.keys"), value: view ? (keys ? t("pp.settings.keys", { n: keys }) : t("pp.settings.keys.none")) : null, raw: view ? `${keys} ${JSON.stringify(view.keys ?? {})}` : null, way: panel(() => <Keys />) }),
      make("engine", {
        id: "local",
        title: t("settings.local.label"),
        hint: t("settings.local.hint"),
        value: view ? t(view.local_only ? "pp.settings.on" : "pp.settings.off") : null,
        raw: view ? String(view.local_only) : null,
        way: { kind: "flag", on: view?.local_only === true, set: async (on) => useMain.getState().putSettings(await api.setLocalOnly(on)) },
      }),
      make("engine", { id: "others", title: t("pp.settings.t.others"), hint: t("pp.settings.h.others"), way: panel(() => <WhoElse />) }),
    );

    const tone = view?.tone?.writing ?? CALM;
    const name = view?.person?.name ?? "";
    out.push(
      make("manner", { id: "style", title: t("pp.settings.t.style"), value: view ? toneName(tone) : null, raw: view ? JSON.stringify(tone) : null, way: panel(() => <Style />) }),
      make("manner", {
        id: "name",
        title: t("settings.manner.name"),
        value: view ? name || t("pp.settings.notTold") : null,
        raw: view ? name : null,
        needs: view && !name ? { standing: "todo", why: t("pp.settings.why.name") } : undefined,
        way: panel(() => <Name />),
      }),
      make("manner", {
        id: "checkins",
        title: t("pp.settings.t.checkins"),
        hint: t("settings.manner.checkins.hint"),
        value: view ? t(CHECKINS[view.manner.checkins][0]) : null,
        raw: view?.manner.checkins ?? null,
        way: {
          kind: "choice",
          value: view?.manner.checkins ?? "",
          options: Object.entries(CHECKINS).map(([value, [label, hint]]) => ({ value, label: t(label), hint: t(hint) })),
          set: async (v) => useMain.getState().putSettings(await api.setManner({ checkins: v as keyof typeof CHECKINS })),
        },
      }),
    );
    for (const side of ["speak", "hear"] as const) {
      const s = voice?.[side];
      const stuck = s && s.engine !== "off" && (s.state === "broken" || s.state === "refused" || s.state === "absent");
      out.push(
        make("voice", {
          id: side,
          title: t(side === "speak" ? "pp.settings.t.speak" : "pp.settings.t.hear"),
          hint: t(side === "speak" ? "pp.settings.h.speak" : "settings.voice.hear.hint"),
          value: s ? sideLine(side, s) : null,
          raw: s ? `${s.engine} ${s.state}` : null,
          needs: stuck ? { standing: "missing", why: s.reason ?? sideLine(side, s) } : undefined,
          way: panel(() => (voice ? <VoiceSide side={side} status={voice} /> : null)),
        }),
      );
    }

    for (const c of accounts ?? [])
      out.push(
        make("accounts", {
          id: `account.${c.kind}`,
          title: t(NAME[c.kind]),
          hint: c.account ?? maybe(`settings.accounts.how.${c.kind}`),
          value: t(STATUS[c.status][0]),
          raw: c.status,
          needs: accountNeeds(c),
          way: panel(() => (
            <ul className="lm-st-list">
              <AccountRow c={c} />
            </ul>
          )),
        }),
      );
    const apps = (links ?? []).filter((l) => l.state !== "revoked");
    const between = (shared ?? []).filter(inIt).length;
    out.push(
      make("links", { id: "links", title: t("settings.links.title"), hint: t("pp.settings.h.links"), value: links ? (apps.length ? andList(apps.map((l) => l.label)) : t("pp.settings.noApp")) : null, raw: links ? apps.map((l) => `${l.id} ${l.state}`).join() : null, needs: missing("links"), way: panel(() => def("links")?.detail()) }),
      make("people", { id: "people", title: t("pp.settings.t.people"), hint: t("pp.settings.h.people"), value: shared ? t("pp.settings.shared", { n: between }) : null, raw: shared ? String(between) : null, needs: missing("people"), way: panel(() => def("people")?.detail()) }),
    );

    const days = view?.memory?.episode_days;
    out.push(
      make("data", { id: "retention", title: t("pp.settings.t.retention"), value: view ? (days ? t("settings.data.days", { n: days }) : t("pp.settings.keepAll")) : null, raw: view ? String(days ?? "") : null, way: panel(() => <Retention />) }),
      make("data", { id: "export", title: t("settings.data.export"), hint: t("settings.data.export.hint"), way: panel(() => <Export />) }),
      make("data", { id: "folder", title: t("settings.data.where"), value: view ? t(view.data_dir ? "pp.settings.here" : "pp.settings.nowhere") : null, raw: view?.data_dir ?? null, way: panel(() => <Folder />) }),
      make("data", { id: "erase", title: t("settings.data.erase"), value: t("settings.data.projects", { n: projects }), way: panel(() => <Erase />) }),
    );

    for (const i of items) {
      if (isMoved(i.id)) {
        const view = MOVED[i.id];
        out.push(make(i.id, { id: i.id, title: i.title, hint: t(`pp.settings.h.${i.id}` as MessageKey), way: { kind: "away", go: () => navigate({ view }) } }));
      } else if (i.id !== "lab" && i.id !== "look" && i.id !== "accounts" && !out.some((c) => c.item === i.id)) {
        // an item that nobody took apart: it is there as it is
        out.push(make(i.id, { id: i.id, title: i.title, hint: i.sub, words: `${everyday(i.id)} ${i.question}`, needs: missing(i.id), way: panel(i.detail) }));
      }
    }
    return out;
    // `def` and `items` are new with every drawing; `said` is what of them is used
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [said, view, voice, accounts, links, shared, projects, navigate]);

  const controls = useMemo(() => [...own, ...look, ...chosen], [own, look, chosen]);
  const problems = useMemo(() => {
    const out = new Map<string, () => void>();
    for (const i of items) if ((i.state === "error" || i.state === "partial") && !isMoved(i.id)) out.set(i.problem ?? "", i.retry ?? (() => undefined));
    return [...out].map(([why, again]) => ({ why: why || t("settings.problem.unknown"), again }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [said, catalogue.problem]);

  const loadSettings = useMain((s) => s.loadSettings);
  useEffect(() => void loadSettings(), [loadSettings]);
  return { controls, items, problems, reading: !view || (list === null && catalogue.state !== "error") };
}

/** "28 December", as a change is told. */
export const dayWords = (at: number) => dateFormat({ day: "numeric", month: "long" }).format(new Date(at));

/** How a thing stood before it was changed, in words, and the way back there; null where it cannot be told. */
export function before(c: Control, from: string): { words: string; undo: () => Promise<unknown> } | null {
  const w = c.way;
  let v: unknown = from;
  try {
    v = JSON.parse(from);
  } catch {
    // a choice kept as it is written
  }
  if (w.kind === "flag" && typeof v === "boolean") return { words: t(v ? "pp.settings.on" : "pp.settings.off"), undo: () => w.set(v) };
  if (w.kind === "number") return v === null || typeof v === "number" ? { words: valueWords(w.setting, v ?? undefined), undo: () => w.set(v) } : null;
  if (w.kind !== "choice") return null;
  const option = w.options.find((o) => o.value === String(v));
  return option ? { words: option.label, undo: () => w.set(option.value) } : null;
}
