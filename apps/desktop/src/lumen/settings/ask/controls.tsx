// Every single thing that can be changed, made out of the items (lumen/settings) and of the daemon's catalogue (ADR
// 0197). An item's own controls are drawn as they are; what is only on or off, one of a few, or a number is given as
// that. An item nobody took apart here still is there, as a whole.

import { useCallback, useEffect, useMemo } from "react";
import * as api from "../../../lib/api";
import { TIDY_CALLS_A_DAY, type Connection, type Look, type UsageSetting } from "../../../lib/contract";
import { openExternal, toggleAthena } from "../../../lib/windows";
import { isClosed, useMain } from "../../../main/store";
import { applyLook, DEFAULT_LOOK, EFFECTS_CHOICES, MOTION_CHOICES, TYPE_SCALES } from "../../../ui/look";
import { useEveryone, useStand, whyNot } from "../../athenas/known";
import { useByClock, useKept } from "../../avatar/now";
import { WhoElse } from "../../consult/WhoElse";
import { andList, clockOf, dateFormat, numberFormat, wholeUsdOf } from "../../locale/format";
import { en, type MessageKey } from "../../locale/en";
import { t, type Locale } from "../../locale/t";
import { inOtherLight } from "../../motion/light";
import { readBehind } from "../../motion/turns";
import { choosePref, letGo, REPLY_PLACEMENTS, useLocalPrefs, type ReplyPlacement } from "../../prefs";
import { AccountRow, NAME, STATUS, useConnections, WhatsAppRow } from "../accounts";
import { Erase, Export, Folder, Retention } from "../data";
import { TrialSettings, trialValue } from "../../trial/Settings";
import { kindOf, trialName } from "../../trial/words";
import { useTrial } from "../../trial/store";
import { EngineList, engineFact, engineName, EngineNow, hasKey, Keys } from "../engine";
import { useItems } from "../items";
import { setLimit, useLabSettings } from "../lab";
import { useLinks } from "../links";
import { Swatch } from "../look";
import { when } from "../parts";
import { inIt, useProjects } from "../people/item";
import type { Item, ItemDef } from "../types";
import { QUIET, renewable, renews, says } from "../version";
import { Renewal } from "../../renewal/Renewal";
import { useRenewal } from "../../renewal/read";
import { sideLine, VoiceSide } from "../voice";
import { keysLabel, chooseShortcut, readShortcut, ShortcutPanel, useShortcut } from "../shortcut";
import { Who } from "../who/Who";
import { filesLine, useVoiceFiles, VoiceFiles, watchVoiceFiles } from "../voicefiles";
import { CALM, toneName } from "../../setup/tone";
import { lookNow, readUpdates, useUpdates } from "../../shell/updates";
import { PALETTES, PALETTE_INFO, type Palette } from "../../theme/palette";
import { useVoiceStatus } from "../../voice/status";
import { type Control, GROUP_OF, isHour, isShare, MOVED, type Option, orderOf, placeOf, type Value, type Way } from "./model";

/** The words of `key`, or none where there are none: a setting this window does not know yet has none. */
export const maybe = (key: string): string | undefined => (key in en ? t(key as MessageKey) : undefined);
const everyday = (id: string) => maybe(`settings.f.${id}`) ?? "";

// ---------- the catalogue ----------

const LONG: Record<string, string> = { minutes: "minute", hours: "hour", days: "day", seconds: "second" };

/** A value of the catalogue in words: with its unit, unless the setting's own name says what is counted. */
export function valueWords(s: UsageSetting, value: Value | undefined): string {
  if (value === undefined) return t("settings.notSet");
  if (typeof value === "boolean") return t(value ? "settings.on" : "settings.off");
  if (typeof value === "string") return maybe(`settings.c.${value}`) ?? value;
  if (isHour(s.unit)) return clockOf(new Date(2000, 0, 1, value)).replace(/\s/g, "\u00a0"); // an hour is not broken off its half of the day
  if (s.unit === "USD") return wholeUsdOf(value);
  if (isShare(s.unit)) return numberFormat({ style: "percent" }).format(value);
  if (s.unit === "percent" || s.unit === "%") return numberFormat({ style: "percent", maximumFractionDigits: 1 }).format(value / 100);
  if (s.unit === "KB" || s.unit === "MB") return numberFormat({ style: "unit", unit: s.unit === "KB" ? "kilobyte" : "megabyte", unitDisplay: "short" }).format(value);
  if (s.unit === "milliseconds") return numberFormat({ style: "unit", unit: "second", unitDisplay: "long", maximumFractionDigits: 2 }).format(value / 1000);
  const unit = s.unit ? LONG[s.unit] : undefined;
  return unit ? numberFormat({ style: "unit", unit, unitDisplay: "long" }).format(value) : numberFormat().format(value);
}

/** Said only while pictures are drawn on the person's own key: they cost money there and nowhere else. */
const ON_KEY: Readonly<Record<string, string>> = { pictures_openai_month_max: "openai", pictures_openai_quality: "openai", pictures_leonardo_month_max: "leonardo" };

async function keep(key: string, value: Value | null): Promise<void> {
  await setLimit(key, value);
  if (key === "update_check") await readUpdates(); // whether she looks is what the version says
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
    item: topic === "lab" || topic === "version" ? topic : null,
    title: maybe(`settings.s.${s.key}`) ?? s.label,
    words: everyday(s.key),
    label: `${s.label} ${s.key.replace(/[._]/g, " ")}`,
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
  const forms = useEveryone();
  const { who, why } = useStand(prefs.form);
  return useMemo(() => {
    const look = view?.look ?? DEFAULT_LOOK;
    const known = view !== null;
    const { putSettings, loadSettings } = useMain.getState();
    const put = async (patch: Partial<Look>) => {
      // on the look as it is by then: a row is not drawn again because another choice was made
      applyLook({ ...(useMain.getState().settings?.look ?? DEFAULT_LOOK), ...patch }); // seen before it is written: the person is looking at the result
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
    const row = (id: "type_scale" | "motion" | "effects", part: "scale" | "motion" | "effects", title: MessageKey, choices: readonly string[]) =>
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
        [...PALETTES.map((p) => ({ value: p, label: t(PALETTE_INFO[p].name), hint: t(PALETTE_INFO[p].sub), mark: <Swatch palette={p} /> })), { value: "clock", label: t("settings.look.palette.clock"), hint: t("settings.look.palette.clock.hint"), mark: <Swatch palette={prefs.palette} /> }],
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
        t("settings.t.reply"),
        prefs.reply,
        REPLY_PLACEMENTS.map((v) => ({ value: v, label: t(REPLY[v]), hint: maybe(`replies.${v}.sub`) })),
        async (v) => useLocalPrefs.getState().set("reply", v as ReplyPlacement),
      ),
      {
        id: "form",
        group: "look",
        topic: "own",
        item: "look",
        title: t("settings.t.form"),
        hint: (why && whyNot(prefs.form, { who, why })) || t("settings.h.form"),
        words: everyday("form"),
        value: forms.find((f) => f.id === who)?.name ?? null,
        raw: prefs.form,
        way: { kind: "away", go: () => useMain.getState().navigate({ view: "avatar", step: null }) },
      },
    ];
  }, [view, prefs, byClock, forms, who, why]);
}

// ---------- the items ----------

type Part = Pick<Control, "id" | "title" | "way"> & Partial<Control>;
const MOVED_NAMES = [
  ["spend", "settings.spend.title"],
  ["costs", "settings.costs.title"],
] as const satisfies readonly (readonly [keyof typeof MOVED, MessageKey])[];

const accountNeeds = (c: Connection): Control["needs"] =>
  c.problem || c.status === "needs_sign_in" ? { standing: "missing", why: c.problem || t("settings.why.signin", { name: t(NAME[c.kind]) }) } : undefined;

export interface Settings {
  controls: Control[];
  items: ItemDef[];
  /** What could not be read, each reason once, and how it is tried again. */
  problems: { why: string; again: () => void }[];
  /** Something is still being read for the first time. */
  reading: boolean;
}

export function useSettings(): Settings {
  const drawn = useItems();
  const look = useLook();
  const view = useMain((s) => s.settings);
  const navigate = useMain((s) => s.navigate);
  const projects = useMain((s) => s.spaces.length);
  const open = useMain((s) => s.spaces.filter((x) => !isClosed(x)).length);
  const update = useUpdates((s) => s.value);
  const renewal = useRenewal();
  const catalogue = useLabSettings();
  const voice = useVoiceStatus((s) => s.status);
  const voiceFiles = useVoiceFiles((s) => filesLine(s.files, s.deleted));
  useEffect(watchVoiceFiles, []);
  const shortcut = useShortcut((s) => s.now);
  useEffect(() => void readShortcut(), []);
  const accounts = useConnections((s) => s.value);
  const links = useLinks((s) => s.value);
  const shared = useProjects((s) => s.value);
  const trial = useTrial();
  const trialHint = trial?.left_usd === undefined ? t("trial.take.what") : undefined;

  const list = catalogue.value;
  // what belongs together stands together; one the window does not know comes last
  const chosen = useMemo(
    () =>
      (list ?? [])
        .filter((s) => !ON_KEY[s.key] || list!.some((x) => x.key === "pictures_generator" && x.value === ON_KEY[s.key]))
        .map(catalogued)
        .map((c) => (c.id === "projects_max" ? { ...c, hint: t("settings.h.projects_max", { n: open }) } : c.id === "memory_tidy" ? { ...c, hint: t("settings.h.memory_tidy", { n: TIDY_CALLS_A_DAY }) } : c))
        .sort((a, b) => orderOf(a.id) - orderOf(b.id)),
    [list, open],
  );

  // the items are made anew with every drawing; what they say is told by these
  const said = drawn.map((i) => `${i.id}:${i.state}:${i.standing ?? ""}:${i.word ?? ""}:${i.title}:${i.problem ?? ""}`).join("|");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const items = useMemo(() => drawn, [said]);
  const def = useCallback((id: Item) => items.find((i) => i.id === id), [items]);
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
        title: t("settings.t.engine"),
        hint: view ? fact.line : undefined,
        value: view ? engineName(view.engine) : null,
        raw: view ? `${view.engine} ${view.model ?? ""}` : null,
        needs: fact.standing === "missing" || fact.standing === "todo" ? { standing: fact.standing, why: fact.line } : undefined,
        way: panel(() => (
          <>
            <EngineNow />
            <EngineList />
          </>
        )),
      }),
      make("engine", { id: "keys", title: t("settings.t.keys"), value: view ? (keys ? t("settings.keys", { n: keys }) : t("settings.keys.none")) : null, raw: view ? `${keys} ${JSON.stringify(view.keys ?? {})}` : null, way: panel(() => <Keys />) }),
      make("engine", {
        id: "local",
        title: t("settings.local.label"),
        hint: t("settings.local.hint"),
        value: view ? t(view.local_only ? "settings.on" : "settings.off") : null,
        raw: view ? String(view.local_only) : null,
        way: { kind: "flag", on: view?.local_only === true, set: async (on) => useMain.getState().putSettings(await api.setLocalOnly(on)) },
      }),
      ...(trial
        ? [make("engine", { id: "trial", title: trialName(kindOf(trial)), hint: trialHint, value: trialValue(trial), raw: JSON.stringify(trial), way: panel(() => <TrialSettings />) })]
        : []),
      make("engine", { id: "others", title: t("settings.t.others"), hint: t("settings.h.others"), way: panel(() => <WhoElse />) }),
      make("who", { id: "who", title: t("settings.who.title"), hint: t("settings.h.who"), way: panel(() => <Who />) }),
    );

    const tone = view?.tone?.writing ?? CALM;
    const name = view?.person?.name ?? "";
    // how the two of them speak stands on Athena's page alone (ADR 0224): found here, and changed there
    out.push(
      make("manner", {
        id: "manner",
        title: t("settings.t.manner"),
        hint: t("settings.h.manner"),
        value: view ? toneName(tone) : null,
        needs: view && !name ? { standing: "todo", why: t("settings.why.name") } : undefined,
        way: { kind: "away", go: () => navigate({ view: "athena", in: "us" }) },
      }),
    );
    for (const side of ["speak", "hear"] as const) {
      const s = voice?.[side];
      const stuck = s && s.engine !== "off" && (s.state === "broken" || s.state === "refused" || s.state === "absent");
      out.push(
        make("voice", {
          id: side,
          title: t(side === "speak" ? "settings.t.speak" : "settings.t.hear"),
          hint: t(side === "speak" ? "settings.h.speak" : "settings.voice.hear.hint"),
          value: s ? sideLine(side, s) : null,
          raw: s ? `${s.engine} ${s.state}` : null,
          needs: stuck ? { standing: "missing", why: s.reason ?? sideLine(side, s) } : undefined,
          way: panel(() => (voice ? <VoiceSide side={side} status={voice} /> : null)),
        }),
      );
    }

    if (voiceFiles) out.push(make("voice", { id: "voice_files", title: t("settings.t.voice_files"), hint: t("settings.voice.files.what"), value: voiceFiles, raw: voiceFiles, way: panel(() => <VoiceFiles />) }));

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
    if (accounts)
      out.push(
        make("accounts", {
          id: "account.whatsapp",
          title: t(NAME.whatsapp),
          value: t("settings.accounts.nothing"),
          way: panel(() => (
            <ul className="lm-st-list">
              <WhatsAppRow />
            </ul>
          )),
        }),
      );
    const apps = (links ?? []).filter((l) => l.state !== "revoked");
    const between = (shared ?? []).filter(inIt).length;
    out.push(
      make("links", { id: "links", title: t("settings.links.title"), hint: t("settings.h.links"), value: links ? (apps.length ? andList(apps.map((l) => l.label)) : t("settings.noApp")) : null, raw: links ? apps.map((l) => `${l.id} ${l.state}`).join() : null, needs: missing("links"), way: panel(() => def("links")?.detail?.()) }),
      make("people", { id: "people", title: t("settings.t.people"), hint: t("settings.h.people"), value: shared ? t("settings.shared", { n: between }) : null, raw: shared ? String(between) : null, needs: missing("people"), way: panel(() => def("people")?.detail?.()) }),
    );

    const days = view?.memory?.episode_days;
    out.push(
      make("data", { id: "retention", title: t("settings.t.retention"), value: view ? (days ? t("settings.data.days", { n: days }) : t("settings.keepAll")) : null, raw: view ? String(days ?? "") : null, way: panel(() => <Retention />) }),
      make("data", { id: "export", title: t("settings.data.export"), hint: t("settings.data.export.hint"), way: panel(() => <Export />) }),
      make("data", { id: "folder", title: t("settings.data.where"), value: view ? t(view.data_dir ? "settings.here" : "settings.nowhere") : null, raw: view?.data_dir ?? null, way: panel(() => <Folder />) }),
      make("data", { id: "erase", title: t("settings.data.erase"), value: t("settings.data.projects", { n: projects }), way: panel(() => <Erase />) }),
    );

    const herself = renewal.value;
    if (renewal.state !== "none" && (herself ? renewable(herself) : renewal.state === "error"))
      out.push(
        make("version", {
          id: "renewal",
          topic: "version",
          title: t("renewal.title"),
          hint: t("renewal.hint"),
          value: herself ? t(`renewal.is.${herself.state}`) : null,
          raw: herself?.state ?? null,
          way: panel(() => <Renewal />),
        }),
      );

    if (update) {
      const { url } = update;
      const last = update.checked_at ? t("settings.version.when", { when: when(update.checked_at) }) : undefined;
      out.push(
        make("version", {
          id: "version",
          topic: "version",
          title: t("settings.version.this"),
          hint: update.state === "development" && renews(herself) ? undefined : last ? `${says(update)} ${last}.` : says(update),
          value: update.version,
          way: update.state === "newer" && url ? { kind: "act", label: t("update.open"), does: () => openExternal(url) } : { kind: "fact" },
        }),
      );
      // where nobody is asked there is nothing to press; the line above says why
      if (!QUIET.includes(update.state)) out.push(make("version", { id: "update_now", topic: "version", title: t("settings.t.update_now"), hint: t("settings.version.newer.hint"), way: { kind: "act", label: t("settings.version.now"), does: lookNow } }));
    }

    // what has a page of its own: found here, and changed there
    for (const [id, title] of MOVED_NAMES) out.push(make(id, { id, title: t(title), hint: t(`settings.h.${id}`), way: { kind: "away", go: () => navigate({ view: MOVED[id] }) } }));
    out.push(
      make("links", { id: "devices", item: null, title: t("settings.devices.title"), hint: t("settings.h.devices"), way: { kind: "away", go: () => navigate({ view: "devices" }) } }),
      make("accounts", { id: "twins", item: null, title: t("settings.prompt.twins"), hint: t("settings.h.twins"), way: { kind: "away", go: () => navigate({ view: "projects" }) } }),
      make("manner", { id: "welcome", item: null, title: t("settings.t.welcome"), hint: t("settings.h.welcome"), way: { kind: "away", go: () => navigate({ view: "meet" }) } }),
      make("manner", {
        id: "window",
        item: null,
        title: t("settings.t.window"),
        ...(shortcut
          ? {
              value: shortcut.keys ? keysLabel(shortcut.keys) : t("small.keys.none"),
              raw: String(shortcut.keys),
              ...(shortcut.keys === shortcut.usual ? {} : { usual: keysLabel(shortcut.usual), reset: () => chooseShortcut(shortcut.usual) }),
              ...(shortcut.taken && shortcut.keys ? { needs: { standing: "missing" as const, why: t("small.keys.taken", { keys: keysLabel(shortcut.keys) }) } } : {}),
              way: panel(() => <ShortcutPanel />),
            }
          : { way: { kind: "act", label: t("settings.prompt.her"), does: toggleAthena } as const }),
      }),
    );

    for (const i of items) {
      const { detail } = i;
      // an item that nobody took apart: it is there as it is
      if (detail && !out.some((c) => c.item === i.id)) out.push(make(i.id, { id: i.id, title: i.title, needs: missing(i.id), way: panel(detail) }));
    }
    return out;
  }, [def, items, view, voice, voiceFiles, shortcut, accounts, links, shared, projects, update, renewal, navigate, trial, trialHint]);

  const controls = useMemo(() => [...own, ...look, ...chosen], [own, look, chosen]);
  const problems = useMemo(() => {
    const out = new Map<string, () => void>();
    for (const i of items) if (i.state === "error" || i.state === "partial") out.set(i.problem ?? "", i.retry ?? (() => undefined));
    return [...out].map(([why, again]) => ({ why: why || t("settings.problem.unknown"), again }));
  }, [items]);

  const loadSettings = useMain((s) => s.loadSettings);
  useEffect(() => {
    const read = () => void loadSettings();
    const off = readBehind(useMain.getState().settings !== null, read);
    // back from a terminal, where a program may have been signed in or out: the daemon asks it behind this read
    window.addEventListener("focus", read);
    return () => {
      off();
      window.removeEventListener("focus", read);
    };
  }, [loadSettings]);
  const reading = !view || (list === null && catalogue.state !== "error");
  return useMemo(() => ({ controls, items, problems, reading }), [controls, items, problems, reading]);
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
  if (w.kind === "flag" && typeof v === "boolean") return { words: t(v ? "settings.on" : "settings.off"), undo: () => w.set(v) };
  if (w.kind === "number") return v === null || typeof v === "number" ? { words: valueWords(w.setting, v ?? undefined), undo: () => w.set(v) } : null;
  if (w.kind !== "choice") return null;
  const option = w.options.find((o) => o.value === String(v));
  return option ? { words: option.label, undo: () => w.set(option.value) } : null;
}
