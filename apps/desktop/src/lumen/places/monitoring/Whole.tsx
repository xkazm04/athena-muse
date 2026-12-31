// One subscription or key whole (ADR 0197): how it stands and what can be done on top, how it was used and
// where that leads on the line, and under the line where it is used, for what, and what happens when it runs low.

import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import type { UsageAcross, UsageWay } from "../../../lib/contract";
import { useMain } from "../../../main/store";
import { hereOn, shareOf } from "../../around/model";
import { limitName, nameOf, noteOf } from "../../around/words";
import { useNow } from "../../home/now";
import { money } from "../../locale/cost";
import { dateFormat, wholeUsdOf } from "../../locale/format";
import { t } from "../../locale/t";
import { addKey } from "../../shell/keys/store";
import { Accounts } from "./Accounts";
import { Chart } from "./Chart";
import { useMoment } from "./clock";
import { accountOf, callsOf, holdable, paidRows, sourceOf, tally, wholeOf } from "./model";
import { Door, Failed, signIn, switchTo, Told, useDeed, WayMark } from "./parts";
import { Budget, Flag, Row, Stepper, Watched } from "./sets";
import { chosenOf, readWhole, useSpans } from "./spans";
import { type PartKey, useWatch } from "./store";
import { useViews } from "./view";
import { heardWord, readWord, shareWord, stateWords, surfaceWord } from "./words";

/** So many windows back are drawn, and so many projects and kinds of work are named. */
const WINDOWS = 5;
const NAMED = 4;
/** So small a part of one window is less than a px of the picture. */
const UNSEEN = 400;
const MONTH_S = 30 * 86_400;
/** What it shows beside its use. */
const OF_WAY: readonly PartKey[] = ["usage", "accounts", "routines"];

export function Back() {
  const back = useViews((s) => s.back);
  const me = useRef<HTMLButtonElement>(null);
  useEffect(() => me.current?.focus({ preventScroll: true }), []);
  return (
    <button ref={me} type="button" className="lm-monitoring__back" onClick={() => back()}>
      <i aria-hidden="true" />
      {t("monitoring.back")}
    </button>
  );
}

export function Group({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="lm-monitoring__group">
      <h3>{title}</h3>
      {children}
      {note ? <p className="lm-monitoring__note">{note}</p> : null}
    </section>
  );
}

export function Whole({ id, across, mirror }: { id: string; across: UsageAcross; mirror: boolean }) {
  const way = across.ways.find((w) => w.id === id);
  const back = useViews((s) => s.back);
  useEffect(() => {
    if (!way) back(); // its computer was taken out meanwhile
  }, [way, back]);
  return way ? <Way way={way} mirror={mirror} /> : null;
}

function Way({ way, mirror }: { way: UsageWay; mirror: boolean }) {
  const now = useNow();
  const deed = useDeed();
  const [chosen, setChosen] = useState(chosenOf(way));
  const accounts = useWatch((s) => s.accounts);
  const usage = useWatch((s) => s.usage);
  const source = sourceOf(way);
  const limit = way.windows.find((w) => w.id === chosen) ?? way.windows[0];
  useEffect(() => readWhole(way, limit), [way, limit]);
  const drawnAt = useMoment(((limit?.length_s ?? MONTH_S) * 1000) / UNSEEN, way);
  const every = useSpans(way, limit, drawnAt);
  const spans = useMemo(() => every.slice(-WINDOWS), [every]);

  const here = hereOn(way);
  const mine = accountOf(way);
  const canSwitch = mine !== null && here !== undefined && !here.in_use && way.state !== "signed_out" && accounts?.some((a) => a.id === mine && !a.active);
  const first = spans[0];
  const alone = !source && way.kind === "plan" && way.on[0]?.peer_id !== undefined;
  const real = usage?.keys.find((k) => k.provider === way.provider && way.kind === "key" && here)?.real;
  return (
    <article className="lm-monitoring__whole" data-kind={way.kind} data-room={way.room}>
      <header>
        <Back />
        <div className="lm-monitoring__name">
          <h2 dir="auto">
            <WayMark way={way} />
            {nameOf(way)}
          </h2>
          <p>
            {t(`monitoring.whole.kind.${way.kind === "key" ? "key" : "plan"}`)}
            {way.kind === "plan" ? ` · ${readWord(way, now) || t("monitoring.chart.unread")}` : ""}
          </p>
        </div>
        <p className="lm-monitoring__state">{stateWords(way, now)}</p>
        <div className="lm-monitoring__deeds">
          {deed.told || deed.refused ? <Told deed={deed} /> : null}
          {canSwitch && !deed.told ? (
            <button type="button" className="lm-monitoring__pill" data-yours={way.room === "ok" ? "" : undefined} disabled={deed.busy !== null} onClick={() => switchTo(deed, mine, way)}>
              {t("monitoring.do.switch", { way: nameOf(way) })}
            </button>
          ) : null}
          {way.state === "signed_out" && mine && here && !deed.told ? (
            <button type="button" className="lm-monitoring__pill" data-yours="" disabled={deed.busy !== null} onClick={() => signIn(deed, mine)}>
              {t("monitoring.do.sign_in")}
            </button>
          ) : null}
          {!canSwitch && !here?.in_use && way.state !== "signed_out" ? (
            <a className="lm-monitoring__pill" href="#settings/engine">
              {t("monitoring.do.engine")}
            </a>
          ) : null}
        </div>
      </header>

      <div className="lm-monitoring__course">
        {spans.length && first ? (
          <div className="lm-monitoring__drawn">
            {way.windows.length > 1 ? (
              <div className="lm-monitoring__limits" role="group" aria-label={t("monitoring.whole.limits")}>
                {way.windows.map((w) => {
                  const share = shareOf(w);
                  return (
                    <button key={w.id} type="button" className="lm-monitoring__pick" aria-pressed={w.id === limit?.id} onClick={() => setChosen(w.id)}>
                      {t("monitoring.whole.limit", { name: limitName(w), left: share ? t("monitoring.chart.left", { share: shareWord(1 - share.used) }) : t("monitoring.unknown") })}
                    </button>
                  );
                })}
              </div>
            ) : null}
            <Chart spans={spans} now={now} mirror={mirror} half={way.kind === "key" ? "key" : "plan"} whole={wholeOf(way)} label={t("monitoring.chart", { name: limit ? limitName(limit) : t("monitoring.month"), way: nameOf(way) })} top={way.kind === "plan" ? t("monitoring.chart.top") : way.spent?.budget_usd ? t("monitoring.chart.budget", { budget: wholeUsdOf(way.spent.budget_usd) }) : ""} out={way.room === "out" && (way.kind === "key" || limit?.id === way.first)} />
          </div>
        ) : (
          <p className="lm-monitoring__none">{noneWords(way)}</p>
        )}
      </div>

      <div className="lm-monitoring__groups">
        <div className="lm-monitoring__stack">
          <Computers way={way} now={now} />
          {mine && here ? <Accounts /> : null}
        </div>
        <Uses way={way} now={now} />
        <Group
          title={t("monitoring.set")}
          note={
            alone
              ? t("monitoring.chart.elsewhere", { name: way.on[0]!.name })
              : [way.spent && here && way.spent.budget_usd === undefined ? t("monitoring.set.budget.why") : "", way.spent?.unpriced_calls ? t("monitoring.unpriced", { n: way.spent.unpriced_calls }) : "", real?.usd !== undefined ? t("monitoring.real", { sum: money(real.usd), when: real.refreshed ? whenDay(real.refreshed) : "" }) : ""].filter(Boolean).join(" ") || undefined
          }
        >
          <Settings way={way} />
          {real?.state === "no_key" && way.provider ? (
            <Row says={t("keys.org")}>
              <button type="button" className="lm-monitoring__pick" data-yours="" onClick={() => addKey(way.provider, "admin")}>
                {t("keys.org.add")}
              </button>
            </Row>
          ) : null}
          <Failed of={OF_WAY} />
        </Group>
      </div>
    </article>
  );
}

const whenDay = (stamp: string) => dateFormat({ day: "numeric", month: "long" }).format(Date.parse(stamp));

/** Why there is no picture of its use. */
function noneWords(way: UsageWay): string {
  if (way.engine === "muse_code") return t("monitoring.chart.untold");
  return noteOf(way, Date.now()) || t("monitoring.chart.none");
}

function Computers({ way, now }: { way: UsageWay; now: number }) {
  return (
    <Group title={t("monitoring.who")}>
      <ul className="lm-monitoring__rows">
        {way.on.map((o) => (
          <li key={o.peer_id ?? ""} data-lit={o.in_use && o.online ? "" : undefined}>
            <i className="lm-monitoring__dot" data-lit={o.in_use && o.online ? "" : undefined} aria-hidden="true" />
            <b dir="auto">{o.name}</b>
            <span dir="auto">{!o.online ? heardWord(o.said, now) : o.in_use ? (o.model ? t("monitoring.who.uses", { model: o.model }) : t("monitoring.who.uses.plain")) : t("monitoring.who.can")}</span>
          </li>
        ))}
      </ul>
    </Group>
  );
}

/** Rows with how much of the whole each is, the most first. */
export function Shares({ rows, whole }: { rows: { key: string; name: string; n: number; words: string }[]; whole: number }) {
  return (
    <ul className="lm-monitoring__shares">
      {rows.map((r) => (
        <li key={r.key}>
          <span dir="auto">{r.name}</span>
          <i aria-hidden="true">
            <i style={{ inlineSize: `${Math.max(1, (r.n / Math.max(whole, 1e-9)) * 100)}%` }} />
          </i>
          <b>{r.words}</b>
        </li>
      ))}
    </ul>
  );
}

function Uses({ way, now }: { way: UsageWay; now: number }) {
  const ledger = useWatch((s) => s.ledger);
  const spaces = useMain((s) => s.spaces);
  const newest = useMemo(() => paidRows(ledger?.rows ?? []), [ledger]);
  const { rows, unsaid } = useMemo(() => callsOf(way, newest), [way, newest]);
  const there = !hereOn(way) ? way.on[0] : undefined;
  if (there) return <Group title={t("monitoring.what")} note={t("monitoring.what.there", { name: there.name })}>{null}</Group>;
  const older = unsaid ? t("monitoring.what.unsaid", { n: unsaid }) : "";
  if (!rows.length) return <Group title={t("monitoring.what")} note={[t("monitoring.what.none"), older].filter(Boolean).join(" ")}>{null}</Group>;
  const name = (id: string) => (!id ? t("monitoring.went.core") : (spaces.find((s) => s.id === id)?.name ?? t("settings.costs.noProject")));
  const places = tally(rows, (r) => r.space_id);
  const shown = places.slice(0, NAMED).map((p) => ({ key: p.key, name: name(p.key), n: p.calls, words: t("monitoring.what.calls", { n: p.calls }) }));
  const kinds = tally(rows, (r) => r.surface).slice(0, 3);
  const oldest = newest[newest.length - 1]!;
  const sample = t("monitoring.what.sample", { n: newest.length, when: whenPast(Date.parse(oldest.ts), now) });
  return (
    <Group title={t("monitoring.what")} note={[sample + ".", older].filter(Boolean).join(" ")}>
      <Shares rows={shown} whole={places[0]!.calls} />
      <p className="lm-monitoring__kinds">{kinds.map((k) => surfaceWord(k.key)).join(" · ")}</p>
    </Group>
  );
}

export const whenPast = (at: number, now: number): string => dateFormat(now - at < 6 * 86_400_000 ? { weekday: "long" } : { day: "numeric", month: "long" }).format(at);

/** What the person can set about it, on this computer. */
function Settings({ way }: { way: UsageWay }) {
  const routines = useWatch((s) => s.routines);
  const accounts = useWatch((s) => s.accounts);
  if (!hereOn(way)) return <p className="lm-monitoring__plain">{t("monitoring.set.elsewhere", { name: way.on[0]?.name ?? "" })}</p>;
  const n = holdable(routines ?? []).filter((r) => r.can_wait).length;
  const waits = routines ? (
    <Row says={n ? t("monitoring.set.waits", { n }) : t("monitoring.set.waits.none")}>
      <Door to={{ kind: "waits" }} door="waits" className="lm-monitoring__pick" data-yours="">
        {t("monitoring.waits")}
      </Door>
    </Row>
  ) : null;
  if (way.kind === "key" && way.provider)
    return (
      <>
        <Budget provider={way.provider} />
        <Stepper of="notify_budget_pct" says={t("monitoring.set.near")} />
        {waits}
      </>
    );
  return (
    <>
      <Stepper of="hold_at_pct" says={t("monitoring.set.hold")} />
      {accountOf(way) && (accounts?.length ?? 0) > 1 ? <Flag of="auto_switch" says={t("monitoring.set.auto")} /> : <Stepper of="notify_early_h" says={t("monitoring.set.early")} />}
      {way.engine === "claude_code" || way.engine === "codex" ? <Watched of={`watch.${way.engine}`} /> : null}
      {waits}
    </>
  );
}

