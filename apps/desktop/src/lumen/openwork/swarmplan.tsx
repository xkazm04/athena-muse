// A swarm's plan before it is signed: its limits, the way one test file is run and the computers that may
// help, each to change, and the plan whole on the trusted frame, where it is signed. What is signed is what
// was read: a plan that moved meanwhile is shown again instead.

import { useEffect, useId, useState, type KeyboardEvent } from "react";
import * as api from "../../lib/api";
import type { Swarm, SwarmPiece, SwarmPlanBody, UsageSetting } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { comma, lengthOf, numberFormat } from "../locale/format";
import { said } from "../locale/said";
import { dirOf, getLocale, isolated, t } from "../locale/t";
import type { SignItem } from "../shell/types";
import { Commands } from "./panels";
import { looksUp, MILLION, pieceNamed, rangeOf, type LimitKey } from "./swarms";

/** Where the names of the test files go in a command (`Swarm.test_with`). */
export const FILES = "{files}";

const LIMITS: readonly LimitKey[] = ["workers", "tokens_max", "minutes_max", "tries_max"];

/** "1.2M", "300K": as short as a person reads it. */
export const tokenWords = (n: number): string => numberFormat({ notation: "compact", maximumFractionDigits: 1 }).format(n);

/** The names of the pieces it waits for, the ones that are still in the plan. */
export const afterNames = (s: Swarm, p: SwarmPiece): string[] => p.after.flatMap((id) => pieceNamed(s, id)?.title ?? []);

/** How many agents take a piece at once, and what becomes of what they bring. */
export const attemptWords = (p: SwarmPiece): string => t(p.kind === "look_up" ? "swarm.piece.attempts.lookUp" : "swarm.piece.attempts", { n: p.attempts });

/** What keeps an agent in, by what the plan has them do. */
export const boxWords = (s: Swarm): string => t(looksUp(s) ? "swarm.sandbox.lookUp" : "swarm.sandbox");

export type Change = (body: SwarmPlanBody) => Promise<boolean>;

/** A limit, saved when the field is left or Enter is pressed; one outside its range is not sent. */
function Limit({ name, value, min, max, busy, save }: { name: LimitKey; value: number; min: number; max: number; busy: boolean; save: (n: number) => Promise<boolean> }) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  // the plan moved under it (a piece went, the daemon answered): the field shows what stands
  useEffect(() => setDraft(null), [value]);
  const n = Number(draft);
  const whole = name === "tokens_max" || Number.isInteger(n);
  const wrong = draft !== null && (draft.trim() === "" || !Number.isFinite(n) || !whole || n < min || n > max);
  const range = { min: numberFormat().format(min), max: numberFormat().format(max) };
  const commit = () => {
    if (draft === null || wrong) return;
    if (n === value) return setDraft(null);
    void save(n).then(() => setDraft(null));
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Enter") commit();
    if (e.key !== "Escape" || draft === null) return;
    e.stopPropagation();
    setDraft(null);
  };
  return (
    <div className="ow-field ow-limit">
      <label htmlFor={id}>{t(`swarm.limit.${name}`)}</label>
      <input
        id={id}
        className="lm-pl-input"
        type="number"
        inputMode="decimal"
        min={min}
        max={max}
        step={name === "tokens_max" ? "any" : 1}
        disabled={busy}
        value={draft ?? String(value)}
        aria-invalid={wrong || undefined}
        aria-describedby={`${id}-r`}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={onKey}
      />
      <small id={`${id}-r`} className={wrong ? "ow-warn" : "ow-meta"} role={wrong ? "alert" : undefined}>
        {t(wrong ? "swarm.limit.outside" : "swarm.limit.range", range)}
      </small>
    </div>
  );
}

const valueOf = (s: Swarm, key: LimitKey): number => (key === "tokens_max" ? s.limits.tokens_max / MILLION : s.limits[key]);

const limitWords = (s: Swarm, key: LimitKey): string =>
  key === "minutes_max" ? lengthOf(s.limits.minutes_max) : key === "tokens_max" ? tokenWords(s.limits.tokens_max) : numberFormat().format(s.limits[key]);

/** The four limits. Without the settings nobody knows their ranges, so they are shown and not changed. */
export function Limits({ swarm, settings, fixed, busy, change }: { swarm: Swarm; settings: readonly UsageSetting[] | undefined; fixed: boolean; busy: boolean; change: Change }) {
  return (
    <section className="ow-stack">
      <h5>{t("swarm.limits")}</h5>
      <p className="ow-meta">{t("swarm.limits.about")}</p>
      <div className="ow-limits">
        {LIMITS.map((key) => {
          const range = fixed ? undefined : rangeOf(key, swarm, settings);
          if (!range)
            return (
              <p key={key} className="ow-meta">
                {t(`swarm.limit.${key}`)}: <b>{key === "tokens_max" ? numberFormat().format(valueOf(swarm, key)) : limitWords(swarm, key)}</b>
              </p>
            );
          const save = (n: number) => change({ limits: { ...swarm.limits, [key]: key === "tokens_max" ? Math.round(n * MILLION) : n } });
          return <Limit key={key} name={key} value={valueOf(swarm, key)} min={range.min} max={range.max} busy={busy} save={save} />;
        })}
      </div>
      <p className="ow-meta">{boxWords(swarm)}</p>
    </section>
  );
}

/** The ways to run a test file, each whole, to change as the checks of a run are. */
export function TestWays({ swarm, fixed, busy, change }: { swarm: Swarm; fixed: boolean; busy: boolean; change: Change }) {
  if (looksUp(swarm)) return null; // a question has no test to run
  return (
    <section className="ow-stack">
      <Commands
        legend={t("swarm.tests")}
        none={t("swarm.tests.none")}
        add={t("swarm.tests.add", { files: FILES })}
        commands={swarm.test_with}
        off={busy}
        closed={fixed}
        save={(test_with) => change({ test_with })}
      />
      <p className="ow-meta">{t("swarm.tests.about", { files: FILES })}</p>
    </section>
  );
}

/** The paired computers, each to take in or leave out, with why one cannot. */
export function Computers({ swarm, fixed, busy, change }: { swarm: Swarm; fixed: boolean; busy: boolean; change: Change }) {
  if (looksUp(swarm)) return null; // a paired computer takes no question
  const chosen = swarm.devices.filter((d) => d.chosen).map((d) => d.id);
  const toggle = (id: string) => void change({ devices: chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id] });
  return (
    <fieldset className="ow-field">
      <legend>{t("swarm.computers")}</legend>
      {swarm.devices.length ? null : <p className="ow-meta">{t("swarm.computers.none")}</p>}
      {swarm.devices.map((d) => (
        <div key={d.id} className="ow-computer">
          <label>
            {/* one that cannot help is not taken in; one that is in can always be left out */}
            <input type="checkbox" checked={d.chosen} disabled={fixed || busy || (!d.ready && !d.chosen)} onChange={() => toggle(d.id)} />
            <span dir="auto">{d.name}</span>
          </label>
          {d.ready ? <small className="ow-meta">{t("swarm.computers.workers", { n: d.workers })}</small> : <small className="ow-warn">{cannot(d.reason ? said(d.reason, d.reason_code) : "")}</small>}
        </div>
      ))}
      {swarm.devices.length ? <p className="ow-meta">{t("swarm.computers.sent")}</p> : null}
    </fieldset>
  );
}

const cannot = (why: string): string => (why ? t("swarm.computers.cannot", { why }) : t("swarm.computers.cannot.bare"));

// ---------- the signature ----------

/** The daemon's refusals of a plan that is not the one that was read. */
const STALE: ReadonlySet<string> = new Set(["swarms.changed", "swarms.not_open"]);

export const planSignId = (s: Swarm): string => `swarm:${s.id}`;

/** The frame takes a value's direction from its first letter. Lines of ours that begin with a name in another
 *  script would all turn around with it, so in a right-to-left language the value begins with a mark of its side. */
const ownSide = (text: string): string => (dirOf(getLocale()) === "rtl" ? `\u200f${text}` : text);

const pieceText = (s: Swarm, p: SwarmPiece): string => {
  const after = afterNames(s, p);
  return [
    t("swarm.sign.line", { kind: t(`swarm.kind.${p.kind}`), title: p.title }),
    t("swarm.sign.doneWhen", { done: p.done_when }),
    ...(p.area.length ? [t("swarm.sign.area", { files: p.area.map(isolated).join(comma()) })] : []),
    ...(after.length ? [t("swarm.sign.after", { names: after.map(isolated).join(comma()) })] : []),
    ...(p.attempts > 1 ? [attemptWords(p)] : []),
  ].join("\n");
};

/** The plan whole, as the trusted frame shows it; null once there is nothing to sign. */
export function planItem(s: Swarm, about: { project: string; goal?: string; simulated: boolean }, onSigned: (s: Swarm) => void, onStale: () => void): SignItem | null {
  if (s.status !== "to_sign") return null;
  const chaptered = s.chapters.map((c, i): [string, string] => [
    t("swarm.sign.chapter", { n: i + 1 }),
    [ownSide(isolated(c.title)), ...(c.what ? [isolated(c.what)] : []), ...s.pieces.filter((p) => p.chapter === c.id).map((p) => `\n${pieceText(s, p)}`)].join("\n"),
  ]);
  const rest = s.pieces.filter((p) => !s.chapters.some((c) => c.id === p.chapter));
  const agents = [t("swarm.sign.agents.here", { n: s.limits.workers }), ...s.devices.filter((d) => d.chosen).map((d) => t("swarm.sign.agents.there", { n: d.workers, name: d.name }))];
  const looks = looksUp(s);
  return {
    id: planSignId(s),
    title: t("swarm.sign.title", { title: s.title }),
    meta: t("swarm.sign.meta", { n: s.pieces.length }),
    fields: [
      [t("swarm.sign.project"), about.project],
      ...(about.goal ? ([[t("swarm.sign.goal"), about.goal]] as [string, string][]) : []),
      ...chaptered,
      ...(rest.length ? ([[t("swarm.chapter.rest"), ownSide(rest.map((p) => pieceText(s, p)).join("\n\n"))]] as [string, string][]) : []),
      [t("swarm.sign.agents"), agents.join("\n")],
      [t("swarm.sign.tokens"), t("swarm.sign.atMost", { n: numberFormat().format(s.limits.tokens_max) })],
      [t("swarm.sign.time"), t("swarm.sign.atMost", { n: lengthOf(s.limits.minutes_max) })],
      [t("swarm.sign.tries"), t("swarm.sign.atMost", { n: numberFormat().format(s.limits.tries_max) })],
      ...(looks ? [] : ([[t("swarm.sign.tests"), s.test_with.join("\n") || t("swarm.sign.tests.none")]] as [string, string][])),
    ],
    checks: [
      ...(s.alone ? [{ text: t("swarm.alone", { why: isolated(said(s.alone, s.alone_code)) }), warn: true }] : []),
      { text: boxWords(s) },
      { text: t(looks ? "swarm.sign.yours.lookUp" : "swarm.sign.yours") },
      { text: t(looks ? "swarm.sign.may.lookUp" : "swarm.sign.may") },
      { text: t(looks ? "swarm.sign.provider.lookUp" : "swarm.sign.provider"), warn: true },
      ...(s.devices.some((d) => d.chosen) ? [{ text: t("swarm.computers.sent"), warn: true }] : []),
      ...(about.simulated ? [{ text: t("swarm.sign.byRule") }] : []),
    ],
    action: t("swarm.sign.action"),
    simulated: about.simulated,
    onSign: async () => {
      try {
        onSigned((await api.signSwarm(s.id, { rev: s.rev })).swarm); // the plan that was read, and no other
      } catch (e) {
        if (!(e instanceof DaemonError) || !STALE.has(e.code?.code ?? "")) throw e;
        onStale();
        throw new DaemonError(409, "review_stale", t("swarm.sign.stale"));
      }
      return t("swarm.sign.done");
    },
  };
}
