// The bar: the brand and her seal, which lead home (on home itself she stands there instead, ADR 0123); the person's projects, the open one named, the rest
// under "N more" with every project at its foot; her island when replies stand in the header; and the
// chips: Simulated whenever the engine is scripted, Setup, Blueprint, Replies, Look (only while the setup
// is on the stage, as in the prototype), her page beside Setup, and Pages: the twins, devices and Settings, each a place of its own.

import { memo, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { AthenaForm, SpaceSummary } from "../../lib/contract";
import { lumenRoute, type Route } from "../../main/route";
import { byUse, isClosed, useMain } from "../../main/store";
import { dateFormat } from "../locale/format";
import { dirOf, LOCALES, t, useLocale, type Locale, type MessageKey } from "../locale/t";
import { REPLY_PLACEMENTS, useLocalPrefs, type ReplyPlacement } from "../prefs";
import { inOtherLight } from "../motion/light";
import { PALETTES, PALETTE_INFO, type Palette } from "../theme/palette";
import { Portrait } from "../avatar/Portrait";
import { ARABIC } from "../setup/arabic";
import { Icon, Seal, type SealState, useKeepFocus } from "./parts";
import { closePop, setBlueprint, togglePop, useLayers, usePop, type PopName } from "./state";
import { PLACE_KEYS, type StageKey } from "./types";
import { Island } from "./Voice";

/** How many projects stand in the rail before the rest go to "More". */
export const RAIL_MAX = 5;

const REPLY_WORDS: Record<ReplyPlacement, [MessageKey, MessageKey]> = {
  float: ["replies.float", "replies.float.sub"],
  header: ["replies.header", "replies.header.sub"],
  corner: ["replies.corner", "replies.corner.sub"],
};

export interface BarProps {
  project: SpaceSummary | null;
  stage: StageKey;
  reply: ReplyPlacement;
  palette: Palette;
  form: AthenaForm;
  seal: SealState;
  /** What the Blueprint chip does on this stage. */
  blueprint: "panels" | "key" | "none";
  onBlueprintKey: () => void;
}

export const Bar = memo(function Bar({ project, stage, reply, palette, form, seal, blueprint, onBlueprintKey }: BarProps) {
  const engine = useMain((s) => s.engine);
  const locale = useLocale();
  const navigate = useMain((s) => s.navigate);
  const bpOn = useLayers((s) => s.blueprint);
  const setup = stage === "setup";
  const home = stage === "home";
  const hers = stage === "avatar";
  const bpDisabled = blueprint === "none";

  return (
    <header className="lm-bar" data-strip="" data-lm-bar="">
      {home ? (
        <a className="lm-bar__her" href="#avatar" title={t("brand.her.title")} aria-label={t("brand.her")}>
          <Portrait form={form} palette={palette} state={seal} />
        </a>
      ) : null}
      <a className="lm-brand" href="#home" title={t("brand.home")}>
        {home ? null : <Seal state={seal} />}
        <span>{t("brand.name")}</span>
        {setup && locale !== "ar" ? (
          <span className="lm-brand__ar" lang="ar" dir="rtl">
            {ARABIC.brand}
          </span>
        ) : null}
      </a>
      {/* on her page she stands there herself, up to the edge of the window */}
      {hers ? <span className="lm-bar__free" /> : <Projects project={project} />}
      {reply === "header" ? <Island /> : <span className="lm-bar__gap" />}
      <div className="lm-status">
        {engine?.simulated ? (
          <span className="lm-chip" title={t("chip.simulated.title")}>
            <span className="lm-dot" aria-hidden="true" />
            {t("chip.simulated")}
          </span>
        ) : null}
        <button
          type="button"
          className="lm-chip lm-chip--setup"
          aria-pressed={setup}
          title={t("chip.setup.title")}
          onClick={() => !setup && navigate({ view: "setup", step: null })}
        >
          {Icon.gear}
          <span>{t("chip.setup")}</span>
        </button>
        <button
          type="button"
          className="lm-chip lm-chip--her"
          aria-pressed={hers}
          aria-label={t("chip.her")}
          title={t("chip.her.title")}
          onClick={() => !hers && navigate({ view: "avatar", step: null })}
        >
          {Icon.avatar}
          <span>{t("chip.her")}</span>
        </button>
        <button
          type="button"
          className="lm-chip lm-chip--bp"
          aria-pressed={blueprint === "panels" ? bpOn : false}
          disabled={bpDisabled}
          title={
            bpDisabled
              ? (PLACE_KEYS as readonly string[]).includes(stage)
                ? t("places.blueprint.none")
                : t("chip.blueprint.none")
              : blueprint === "key"
                ? t("chip.blueprint.key")
                : t("chip.blueprint.title")
          }
          onClick={() => (blueprint === "panels" ? setBlueprint(!bpOn) : onBlueprintKey())}
        >
          {Icon.layers}
          <span>{t("chip.blueprint")}</span>
        </button>
        <Replies reply={reply} />
        {setup ? <Look palette={palette} /> : null}
        <Pages />
        <Clock />
      </div>
    </header>
  );
});

function Projects({ project }: { project: SpaceSummary | null }) {
  const spaces = useMain((s) => s.spaces);
  const spacesLoad = useMain((s) => s.spacesLoad);
  const navigate = useMain((s) => s.navigate);
  const setActive = useMain((s) => s.setActive);
  const open = usePop((s) => s.open === "projects");
  const openId = project?.id ?? null;
  // The open project always stands in the rail; the other open ones fill it, the last used first, and the
  // rest go to More. A closed one stands here only while it is the one on screen.
  const ordered = [...spaces].sort(byUse);
  const rest = ordered.filter((s) => s.id !== openId && !isClosed(s));
  const shown = new Set([...(openId ? [openId] : []), ...rest.map((s) => s.id)].slice(0, RAIL_MAX));
  const order = ordered.filter((s) => shown.has(s.id));
  const more = rest.filter((s) => !shown.has(s.id));
  // The other projects' names step aside only when the rail would not fit whole (their dots stay).
  const nav = useRef<HTMLElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);
  const fitKey = order.map((s) => s.id).join(",") + (openId ?? "");
  useLayoutEffect(() => {
    const [n, r] = [nav.current, rail.current];
    if (!n || !r || typeof ResizeObserver === "undefined") return;
    const fit = () => {
      r.removeAttribute("data-compact");
      const over = r.scrollWidth > n.clientWidth + 1;
      if (over) r.setAttribute("data-compact", "");
      setCompact(over);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(n);
    return () => ro.disconnect();
  }, [fitKey]);
  const go = (s: SpaceSummary) => {
    closePop();
    if (s.id === openId) return;
    navigate(lumenRoute(s.id));
    // refused while Athena works: the page opens, and its own "Work here" says why
    setActive(s.id).catch(() => undefined);
  };
  return (
    <nav ref={nav} className="lm-projects" aria-label={t("bar.projects")}>
      <div ref={rail} className="lm-rail" data-compact={compact ? "" : undefined}>
        {order.map((s) => (
          <button
            key={s.id}
            type="button"
            className="lm-proj"
            aria-current={s.id === openId ? "page" : undefined}
            title={s.brief ? `${s.name} · ${s.brief}` : s.name}
            aria-label={s.pending?.total ? t("use.bar.waiting", { name: s.name, n: s.pending.total }) : s.name}
            data-hue=""
            style={{ "--lm-hue": s.hue } as CSSProperties}
            onClick={() => go(s)}
          >
            <i aria-hidden="true" />
            <span className="lm-proj__nm" dir="auto">
              {s.name}
            </span>
            {s.pending?.total ? (
              <b className="lm-proj__n" aria-hidden="true">
                {s.pending.total}
              </b>
            ) : null}
            {s.id === openId && s.phase ? <span className="lm-proj__rl">{t(s.phase === "closed" ? "project.closed" : "project.delivered")}</span> : null}
          </button>
        ))}
        {more.length ? (
          <span className="lm-popwrap">
            <button type="button" className="lm-proj lm-proj--more" aria-expanded={open} onClick={() => togglePop("projects")}>
              {t("bar.more", { n: more.length })}
            </button>
            {open ? (
              <Pop name="projects" label={t("bar.more.label")}>
                {more.map((s) => (
                  <button key={s.id} type="button" className="lm-popitem" data-hue="" style={{ "--lm-hue": s.hue } as CSSProperties} onClick={() => go(s)}>
                    <i aria-hidden="true" />
                    <b dir="auto">{s.name}</b>
                    {s.brief ? <small dir="auto">{s.brief}</small> : null}
                  </button>
                ))}
                <button
                  type="button"
                  className="lm-popitem lm-popitem--all"
                  onClick={() => {
                    closePop();
                    navigate({ view: "projects" });
                  }}
                >
                  <b>{t("places.projects.all")}</b>
                  <small>{t("places.projects.all.sub", { n: spaces.length })}</small>
                </button>
              </Pop>
            ) : null}
          </span>
        ) : null}
        {spacesLoad === "ready" && !spaces.length ? (
          <button type="button" className="lm-rail__none" onClick={() => navigate({ view: "buildup", id: null })}>
            {t("places.start")}
          </button>
        ) : null}
      </div>
    </nav>
  );
}

/** A popover under its chip; Escape and a click elsewhere close it (keys.ts, LumenShell). */
function Pop({ name, label, children }: { name: PopName; label: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useKeepFocus(ref, true);
  return (
    <div ref={ref} className="lm-pop" role="dialog" aria-label={label} data-lm-pop={name} tabIndex={-1}>
      <div className="lm-pop__head">
        <h4>{label}</h4>
        <button type="button" className="lm-x" aria-label={t("pop.close")} onClick={closePop}>
          {Icon.x}
        </button>
      </div>
      {children}
    </div>
  );
}

function Replies({ reply }: { reply: ReplyPlacement }) {
  const open = usePop((s) => s.open === "replies");
  const set = useLocalPrefs((s) => s.set);
  const [name] = REPLY_WORDS[reply];
  return (
    <span className="lm-popwrap">
      <button
        type="button"
        className="lm-chip lm-chip--reply"
        aria-expanded={open}
        aria-label={t("chip.replies.label", { name: t(name) })}
        title={t("chip.replies.title", { name: t(name) })}
        onClick={() => togglePop("replies")}
      >
        {Icon.reply}
        <b>{t(name)}</b>
      </button>
      {open ? (
        <Pop name="replies" label={t("replies.head")}>
          <p className="lm-pop__sub">{t("replies.sub")}</p>
          {REPLY_PLACEMENTS.map((v) => (
            <button
              key={v}
              type="button"
              className="lm-opt"
              aria-pressed={v === reply}
              onClick={() => {
                set("reply", v);
                closePop();
              }}
            >
              <span className="lm-ri" data-v={v} aria-hidden="true">
                <i />
              </span>
              <span>
                <b>{t(REPLY_WORDS[v][0])}</b>
                <small>{t(REPLY_WORDS[v][1])}</small>
              </span>
            </button>
          ))}
        </Pop>
      ) : null}
    </span>
  );
}

function Look({ palette }: { palette: Palette }) {
  const open = usePop((s) => s.open === "look");
  const set = useLocalPrefs((s) => s.set);
  const locale = useLocale();
  return (
    <span className="lm-popwrap">
      <button
        type="button"
        className="lm-chip lm-chip--look"
        aria-expanded={open}
        aria-label={t("chip.look.label", { name: t(PALETTE_INFO[palette].name) })}
        title={t("chip.look.title", { name: t(PALETTE_INFO[palette].name) })}
        onClick={() => togglePop("look")}
      >
        <span className="lm-sw" data-v={palette} aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <b>{t(PALETTE_INFO[palette].name)}</b>
      </button>
      {open ? (
        <Pop name="look" label={t("look.head")}>
          <p className="lm-pop__sub">{t("look.sub")}</p>
          {PALETTES.map((v) => (
            <button
              key={v}
              type="button"
              className="lm-opt"
              aria-pressed={v === palette}
              onClick={() => {
                void inOtherLight(() => set("palette", v));
                closePop();
              }}
            >
              <span className="lm-lki" data-v={v} aria-hidden="true">
                <i />
                <i />
              </span>
              <span>
                <b>
                  {t(PALETTE_INFO[v].name)}
                  {PALETTE_INFO[v].native && locale !== "ar" ? (
                    <span className="lm-native" lang="ar" dir="rtl">
                      {PALETTE_INFO[v].native}
                    </span>
                  ) : null}
                </b>
                <small>{t(PALETTE_INFO[v].sub)}</small>
              </span>
            </button>
          ))}
          <Languages locale={locale} />
        </Pop>
      ) : null}
    </span>
  );
}

const LANGUAGE_WORDS: Record<Locale, [MessageKey, MessageKey]> = {
  en: ["locale.en", "locale.en.sub"],
  ar: ["locale.ar", "locale.ar.sub"],
};

/**
 * The language, under the looks (ADR 0089): kept with the settings, and the whole window follows. A
 * language is named in its own script; Arabic says it is a draft waiting for a native speaker's review.
 */
function Languages({ locale }: { locale: Locale }) {
  const set = useLocalPrefs((s) => s.set);
  return (
    <div className="lm-pop__group" role="group" aria-label={t("locale.head")}>
      <h5>{t("locale.head")}</h5>
      <p className="lm-pop__sub">{t("locale.sub")}</p>
      {LOCALES.map((v) => (
        <button
          key={v}
          type="button"
          className="lm-opt lm-opt--lang"
          aria-pressed={v === locale}
          onClick={() => {
            set("locale", v);
            closePop();
          }}
        >
          <span className="lm-lang" aria-hidden="true">
            {v.toUpperCase()}
          </span>
          <span>
            <b>
              {/* the name in its own language and direction, isolated so the row keeps the page's side */}
              <bdi lang={v} dir={dirOf(v)}>
                {t(LANGUAGE_WORDS[v][0])}
              </bdi>
            </b>
            <small>{t(LANGUAGE_WORDS[v][1])}</small>
            {v === "ar" ? <small className="lm-draft">{t("locale.ar.draft")}</small> : null}
          </span>
        </button>
      ))}
    </div>
  );
}

/** The pages beyond a project (ADR 0099): Think lab, the twins, devices and Settings, each a place in Lumen. */
function Pages() {
  const open = usePop((s) => s.open === "pages");
  const navigate = useMain((s) => s.navigate);
  const pages: [MessageKey, Route][] = [
    ["lab.title", { view: "lab" }],
    ["pages.twins", { view: "twins" }],
    ["pages.devices", { view: "settings", item: "devices" }],
    ["pages.settings", { view: "settings", item: null }],
  ];
  return (
    <span className="lm-popwrap">
      <button type="button" className="lm-chip lm-chip--pages" aria-expanded={open} title={t("chip.pages.title")} onClick={() => togglePop("pages")}>
        {Icon.pages}
        <span>{t("chip.pages")}</span>
      </button>
      {open ? (
        <Pop name="pages" label={t("pages.head")}>
          <p className="lm-pop__sub">{t("pages.sub")}</p>
          {pages.map(([key, route]) => (
            <button
              key={key}
              type="button"
              className="lm-popitem"
              onClick={() => {
                closePop();
                navigate(route);
              }}
            >
              <b>{t(key)}</b>
            </button>
          ))}
        </Pop>
      ) : null}
    </span>
  );
}

/** Today and the time, in the reader's locale; it gives way first when the bar is narrow. */
function Clock() {
  const locale = useLocale();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(id);
  }, []);
  const day = dateFormat({ weekday: "short", day: "numeric", month: "short" }, locale).format(now);
  const time = dateFormat({ hour: "2-digit", minute: "2-digit" }, locale).format(now);
  return (
    <span className="lm-clock" aria-hidden="true">
      {t("bar.clock", { day, time })}
    </span>
  );
}
