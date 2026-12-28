// One subscription, key or model whole (ADR NEXT-sp): how it stands and what can be done on top, how it was used and
// where that leads on the line, and under the line where it is used, for what, and what happens when it runs low.

import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import type { UsageAcross, UsageWay } from "../../../lib/contract";
import { useMain } from "../../../main/store";
import { hereOn, shareOf, timeOf } from "../../around/model";
import { limitName, nameOf, noteOf } from "../../around/words";
import { money } from "../../locale/cost";
import { dateFormat, wholeUsdOf } from "../../locale/format";
import { t } from "../../locale/t";
import { Chart } from "./Chart";
import { accountOf, callsOf, holdable, monthSpan, type Span, sourceOf, spansOf, tally } from "./model";
import { Door, signIn, switchTo, Told, useDeed, WayMark } from "./parts";
import { Budget, Flag, Row, Stepper, Watched } from "./sets";
import { loadReadings, reaches, readingsOf, useWatch } from "./store";
import { useViews } from "./view";
import { heardWord, readWord, shareWord, stateWords, surfaceWord } from "./words";
import { VesselFigure } from "./Vessel";

/** So many windows back are drawn, and so many projects and kinds of work are named. */
const WINDOWS = 5;
const NAMED = 4;

export function Back() {
  const back = useViews((s) => s.back);
  const me = useRef<HTMLButtonElement>(null);
  useEffect(() => me.current?.focus({ preventScroll: true }), []);
  return (
    <button ref={me} type="button" className="lm-pp-monitoring__back" onClick={() => back()}>
      <i aria-hidden="true" />
      {t("pp.monitoring.back")}
    </button>
  );
}

export function Group({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="lm-pp-monitoring__group">
      <h3>{title}</h3>
      {children}
      {note ? <p className="lm-pp-monitoring__note">{note}</p> : null}
    </section>
  );
}

export function Whole({ id, computer, across, now, mirror, face }: { id: string; computer?: string; across: UsageAcross; now: number; mirror: boolean; face: string }) {
  const way = across.ways.find((w) => w.id === id);
  const back = useViews((s) => s.back);
  useEffect(() => {
    if (!way) back(); // its computer was taken out meanwhile
  }, [way, back]);
  return way ? <Way way={way} computer={computer} ways={across.ways} now={now} mirror={mirror} face={face} /> : null;
}

function Way({ way, computer, ways, now, mirror, face }: { way: UsageWay; computer?: string; ways: UsageWay[]; now: number; mirror: boolean; face: string }) {
  const deed = useDeed();
  const [chosen, setChosen] = useState(way.first ?? way.windows[way.windows.length - 1]?.id);
  const { ledger, readings, accounts, usage } = useWatch();
  const source = sourceOf(way);
  const limit = way.windows.find((w) => w.id === chosen) ?? way.windows[0];
  const [asked, read] = [limit?.id, limit?.read_at];
  useEffect(() => {
    if (source && asked) void loadReadings(source, asked);
  }, [source, asked, read]);
  const known = readingsOf(readings, source, limit?.id);
  const spans = useMemo<Span[]>(() => {
    if (way.kind === "key") {
      const from = way.spent ? timeOf(`${way.spent.month}-01T00:00:00Z`)! : 0;
      const calls = ledger && hereOn(way) && reaches(ledger, from) ? ledger.rows.filter((r) => r.engine === way.engine && Date.parse(r.ts) >= from).map((r) => ({ at: Date.parse(r.ts), usd: r.cost_usd ?? 0 })).reverse() : null;
      const span = monthSpan(way, calls, now);
      return span ? [span] : [];
    }
    return limit ? spansOf(limit, known ?? [], now).slice(-WINDOWS) : [];
  }, [way, limit, known, ledger, now]);

  const here = hereOn(way);
  const mine = accountOf(way);
  const canSwitch = mine !== null && here !== undefined && !here.in_use && way.state !== "signed_out" && accounts?.some((a) => a.id === mine && !a.active);
  const first = spans[0];
  const alone = !source && way.kind === "plan" && way.on[0]?.peer_id !== undefined;
  const real = usage?.keys.find((k) => k.provider === way.provider && way.kind === "key" && here)?.real;
  return (
    <article className="lm-pp-monitoring__whole" data-kind={way.kind} data-room={way.room}>
      <header>
        <Back />
        <div className="lm-pp-monitoring__name">
          <h2 dir="auto">
            <WayMark way={way} />
            {nameOf(way)}
          </h2>
          <p>
            {t(`pp.monitoring.whole.kind.${way.kind}`)}
            {way.kind === "plan" ? ` · ${readWord(way, now) || t("pp.monitoring.chart.unread")}` : ""}
          </p>
        </div>
        <p className="lm-pp-monitoring__state">{stateWords(way, now)}</p>
        <div className="lm-pp-monitoring__deeds">
          {deed.told || deed.refused ? <Told deed={deed} /> : null}
          {canSwitch && !deed.told ? (
            <button type="button" className="lm-pp-monitoring__pill" data-yours={way.room === "ok" ? "" : undefined} disabled={deed.busy !== null} onClick={() => switchTo(deed, mine, way)}>
              {t("pp.monitoring.do.switch", { way: nameOf(way) })}
            </button>
          ) : null}
          {way.state === "signed_out" && mine && here && !deed.told ? (
            <button type="button" className="lm-pp-monitoring__pill" data-yours="" disabled={deed.busy !== null} onClick={() => signIn(deed, mine)}>
              {t("pp.monitoring.do.sign_in")}
            </button>
          ) : null}
          {!canSwitch && !here?.in_use && way.state !== "signed_out" ? (
            <a className="lm-pp-monitoring__pill" href="#settings/engine">
              {t("pp.monitoring.do.engine")}
            </a>
          ) : null}
        </div>
      </header>

      <div className="lm-pp-monitoring__course" data-figure={face === "vessels" || !spans.length ? "" : undefined}>
        {face === "vessels" || !spans.length ? <VesselFigure way={way} now={now} /> : null}
        {spans.length && first ? (
          <div className="lm-pp-monitoring__drawn">
            {way.windows.length > 1 ? (
              <div className="lm-pp-monitoring__limits" role="group" aria-label={t("pp.monitoring.whole.limits")}>
                {way.windows.map((w) => {
                  const share = shareOf(w);
                  return (
                    <button key={w.id} type="button" className="lm-pp-monitoring__pick" aria-pressed={w.id === limit?.id} onClick={() => setChosen(w.id)}>
                      {t("pp.monitoring.whole.limit", { name: limitName(w), used: share ? t("pp.monitoring.chart.used", { share: shareWord(share.used) }) : t("pp.monitoring.unknown") })}
                    </button>
                  );
                })}
              </div>
            ) : null}
            <Chart spans={spans} now={now} mirror={mirror} label={t("pp.monitoring.chart", { name: limit ? limitName(limit) : t("pp.monitoring.set.budget"), way: nameOf(way) })} top={way.spent?.budget_usd ? t("pp.monitoring.chart.budget", { budget: wholeUsdOf(way.spent.budget_usd) }) : t("pp.monitoring.chart.top")} out={way.room === "out" && (way.kind === "key" || limit?.id === way.first)} />
          </div>
        ) : (
          <p className="lm-pp-monitoring__none">{noneWords(way)}</p>
        )}
      </div>

      <div className="lm-pp-monitoring__groups">
        <Computers way={way} computer={computer} now={now} />
        <Uses way={way} ways={ways} now={now} />
        <Group
          title={t("pp.monitoring.set")}
          note={
            alone
              ? t("pp.monitoring.chart.elsewhere", { name: way.on[0]!.name })
              : [way.spent?.unpriced_calls ? t("pp.monitoring.unpriced", { n: way.spent.unpriced_calls }) : "", real?.usd !== undefined ? t("pp.monitoring.real", { sum: money(real.usd), when: real.refreshed ? whenDay(real.refreshed) : "" }) : ""].filter(Boolean).join(" ") || undefined
          }
        >
          <Settings way={way} />
        </Group>
      </div>
    </article>
  );
}

const whenDay = (stamp: string) => dateFormat({ day: "numeric", month: "long" }).format(Date.parse(stamp));

/** Why there is no picture of its use. */
function noneWords(way: UsageWay): string {
  if (way.kind === "local") return t("pp.monitoring.chart.local");
  if (way.spent) {
    const sum = money(way.spent.spent_usd + way.spent.held_usd);
    return way.spent.forecast_usd !== undefined ? t("pp.monitoring.chart.nobudget.ahead", { sum, ahead: money(way.spent.forecast_usd) }) : t("pp.monitoring.chart.nobudget", { sum });
  }
  if (way.engine === "muse_code") return t("pp.monitoring.chart.untold");
  return noteOf(way, Date.now()) || t("pp.monitoring.chart.none");
}

function Computers({ way, computer, now }: { way: UsageWay; computer?: string; now: number }) {
  return (
    <Group title={t("pp.monitoring.who")}>
      <ul className="lm-pp-monitoring__rows">
        {way.on.map((o) => (
          <li key={o.peer_id ?? ""} data-lit={o.in_use && o.online ? "" : undefined} data-asked={computer !== undefined && computer === (o.peer_id ?? "") ? "" : undefined}>
            <i className="lm-pp-monitoring__dot" data-lit={o.in_use && o.online ? "" : undefined} aria-hidden="true" />
            <b dir="auto">{o.name}</b>
            <span dir="auto">{!o.online ? heardWord(o.said, now) : o.in_use ? (o.model ? t("pp.monitoring.who.uses", { model: o.model }) : t("pp.monitoring.who.uses.plain")) : t("pp.monitoring.who.can")}</span>
          </li>
        ))}
      </ul>
    </Group>
  );
}

/** Rows with how much of the whole each is, the most first. */
export function Shares({ rows, whole }: { rows: { key: string; name: string; n: number; words: string }[]; whole: number }) {
  return (
    <ul className="lm-pp-monitoring__shares">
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

function Uses({ way, ways, now }: { way: UsageWay; ways: UsageWay[]; now: number }) {
  const ledger = useWatch((s) => s.ledger);
  const spaces = useMain((s) => s.spaces);
  const { rows, shared } = useMemo(() => callsOf(way, ways, ledger?.rows ?? []), [way, ways, ledger]);
  const there = !hereOn(way) ? way.on[0] : undefined;
  if (there) return <Group title={t("pp.monitoring.what")} note={t("pp.monitoring.what.there", { name: there.name })}>{null}</Group>;
  if (!rows.length) return <Group title={t("pp.monitoring.what")} note={t("pp.monitoring.what.none")}>{null}</Group>;
  const name = (id: string) => (id === "core" ? t("pp.monitoring.went.core") : (spaces.find((s) => s.id === id)?.name ?? t("settings.costs.noProject")));
  const places = tally(rows, (r) => r.space_id);
  const shown = places.slice(0, NAMED).map((p) => ({ key: p.key, name: name(p.key), n: p.calls, words: t("pp.monitoring.what.calls", { n: p.calls }) }));
  const kinds = tally(rows, (r) => r.surface).slice(0, 3);
  const oldest = ledger!.rows[ledger!.rows.length - 1]!;
  const sample = t("pp.monitoring.what.sample", { n: ledger!.rows.length, when: whenPast(Date.parse(oldest.ts), now) });
  return (
    <Group title={t("pp.monitoring.what")} note={[sample + ".", shared ? t("pp.monitoring.what.shared") : ""].filter(Boolean).join(" ")}>
      <Shares rows={shown} whole={places[0]!.calls} />
      <p className="lm-pp-monitoring__kinds">{kinds.map((k) => surfaceWord(k.key)).join(" · ")}</p>
    </Group>
  );
}

export const whenPast = (at: number, now: number): string => dateFormat(now - at < 6 * 86_400_000 ? { weekday: "long" } : { day: "numeric", month: "long" }).format(at);

/** What the person can set about it, on this computer. */
function Settings({ way }: { way: UsageWay }) {
  const routines = useWatch((s) => s.routines);
  const accounts = useWatch((s) => s.accounts);
  if (!hereOn(way)) return <p className="lm-pp-monitoring__plain">{t("pp.monitoring.set.elsewhere", { name: way.on[0]?.name ?? "" })}</p>;
  if (way.kind === "local") return <p className="lm-pp-monitoring__plain">{t("pp.monitoring.chart.local")}</p>;
  const n = holdable(routines ?? []).filter((r) => r.can_wait).length;
  const waits = routines ? (
    <Row says={n ? t("pp.monitoring.set.waits", { n }) : t("pp.monitoring.set.waits.none")}>
      <Door to={{ kind: "waits" }} door="waits" className="lm-pp-monitoring__pick" data-yours="">
        {t("pp.monitoring.waits")}
      </Door>
    </Row>
  ) : null;
  if (way.kind === "key" && way.provider)
    return (
      <>
        <Budget provider={way.provider} />
        <Stepper of="notify_budget_pct" says={t("pp.monitoring.set.near")} />
        {waits}
      </>
    );
  return (
    <>
      <Stepper of="hold_at_pct" says={t("pp.monitoring.set.hold")} />
      {accountOf(way) && (accounts?.length ?? 0) > 1 ? <Flag of="auto_switch" says={t("pp.monitoring.set.auto")} /> : <Stepper of="notify_early_h" says={t("pp.monitoring.set.early")} />}
      {way.engine === "claude_code" || way.engine === "codex" ? <Watched of={`watch.${way.engine}`} /> : null}
      {waits}
    </>
  );
}

