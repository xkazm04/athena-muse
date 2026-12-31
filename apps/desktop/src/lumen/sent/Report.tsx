// A report somebody sent, open over the page (ADR 0221). Its versions are beads on a line, the newest first in sight.
// Its parts are drawn as the project's own page draws them, read only. Opened from the people it has them at its side,
// and two versions can lie beside each other.

import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import type { SentReport, SentReportView } from "../../lib/contract";
import { useMain } from "../../main/store";
import { useNow } from "../home/now";
import { t } from "../locale/t";
import { openProject } from "../places/parts";
import { useRegistry } from "../shell/registry";
import { useSheet } from "../shell/state";
import { bringStage } from "../stages";
import { partPanel } from "../use/panel";
import { closeSent, keyOf, type Letter, lettersOf, openSent, type Open, readSent, useSent } from "./store";
import { cameWord, letterOf } from "./words";

export function Reading({ open }: { open: Open }) {
  const { items, seen } = useSent();
  const now = useNow();
  const letters = useMemo(() => lettersOf(items, seen), [items, seen]);
  const letter = letters.find((x) => x.share === open.share);
  const [beside, setBeside] = useState(false);
  const box = useRef<HTMLElement>(null);
  // the project's own page knows how its parts are drawn
  useEffect(() => void bringStage("use"), []);
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    box.current?.focus({ preventScroll: true });
    return () => from?.focus?.({ preventScroll: true });
  }, []);
  const versions = useMemo(() => (letter ? [...letter.versions].reverse() : []), [letter]);
  const at = versions.findIndex((v) => v.version === open.version);
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.defaultPrevented || useSheet.getState().open) return;
      if (e.key === "Escape") {
        // before the page under it goes a step back
        e.preventDefault();
        e.stopImmediatePropagation();
        return closeSent();
      }
      const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      const next = by && versions[at + by * (getComputedStyle(document.documentElement).direction === "rtl" ? -1 : 1)];
      if (!next) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      openSent(open.share, next.version, open.people);
    };
    addEventListener("keydown", down, true);
    return () => removeEventListener("keydown", down, true);
  }, [versions, at, open]);
  const is = versions[at];
  const before = versions[at - 1];
  if (!letter || !is) return null;
  const compares = beside && !!before;
  return (
    <section ref={box} className="lm-sent" tabIndex={-1} role="dialog" aria-label={is.title} data-people={open.people ? "" : undefined}>
      {open.people ? <People letters={letters} is={open} now={now} /> : null}
      <div className="lm-sent__letter">
        <header>
          <p className="lm-sent__from">
            <i aria-hidden="true">{letterOf(letter.from)}</i>
            <span>{t("sent.from", { name: letter.from, when: cameWord(is.received, now) })}</span>
            <button type="button" onClick={closeSent}>
              {t("sent.close")}
            </button>
          </p>
          <h2 dir="auto">{is.title}</h2>
          <p className="lm-sent__of">
            <ToProject letter={letter} />
            {open.people && before ? (
              <button type="button" aria-pressed={compares} onClick={() => setBeside(!beside)}>
                {t("sent.compare")}
              </button>
            ) : null}
          </p>
          {versions.length > 1 ? <Versions letter={letter} versions={versions} is={open} now={now} /> : null}
        </header>
        <div className="lm-sent__pages" data-two={compares ? "" : undefined}>
          {compares ? <Sheet report={before} now={now} other={is} /> : null}
          <Sheet report={is} now={now} other={compares ? before : undefined} newer={compares} />
        </div>
      </div>
    </section>
  );
}

function ToProject({ letter }: { letter: Letter }) {
  const space = useMain((s) => s.spaces.find((x) => x.id === letter.space_id));
  if (!space) return <span dir="auto">{letter.project}</span>;
  return (
    <button
      type="button"
      onClick={() => {
        closeSent();
        openProject(space);
      }}
    >
      <bdi>{letter.project}</bdi>
    </button>
  );
}

/** The versions along a line, by when they came: far apart where much time lay between them. */
function Versions({ letter, versions, is, now }: { letter: Letter; versions: readonly SentReport[]; is: Open; now: number }) {
  return (
    <ol className="lm-sent__line" aria-label={t("sent.versions")}>
      {versions.map((v, i) => {
        const gap = i ? Math.log2(1 + (Date.parse(v.received) - Date.parse(versions[i - 1]!.received)) / 86_400_000) : 0;
        return (
          <li key={v.version} style={{ "--lm-gap": Math.max(0.6, Math.min(4, gap)).toFixed(2) } as CSSProperties}>
            <button type="button" aria-current={v.version === is.version || undefined} title={v.title} onClick={() => openSent(letter.share, v.version, is.people)}>
              <i aria-hidden="true" />
              <span>{cameWord(v.received, now)}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

const useView = (r: SentReport | undefined): SentReportView | { problem: string } | undefined => useSent((s) => (r ? s.views[keyOf(r.share_id, r.version)] : undefined));

function Sheet({ report, now, other, newer }: { report: SentReport; now: number; other?: SentReport; newer?: boolean }) {
  const view = useView(report);
  const theirs = useView(other);
  const renderers = useRegistry((s) => s.blocks);
  const { share_id: share, version } = report;
  const read = !!view;
  useEffect(() => {
    if (!read) void readSent(share, version);
  }, [share, version, read]);
  if (!view)
    return (
      <p className="lm-sent__none" role="status">
        {t("sent.reading")}
      </p>
    );
  if ("problem" in view)
    return (
      <p className="lm-sent__none" role="alert">
        {view.problem}{" "}
        <button type="button" onClick={() => void readSent(share, version)}>
          {t("home.again")}
        </button>
      </p>
    );
  const { spec, values, dropped } = view.view;
  const had = theirs && !("problem" in theirs) ? new Set(theirs.view.spec.blocks.map((b) => b.title)) : null;
  return (
    <article className="lm-sent__sheet" aria-label={report.title}>
      {other ? (
        <p className="lm-sent__when">
          {cameWord(report.received, now)} <b dir="auto">{report.title}</b>
        </p>
      ) : null}
      {view.view.default ? (
        <p className="lm-sent__none">{t("sent.empty")}</p>
      ) : (
        <div className="lm-sent__parts">
          {spec.blocks.map((b) => {
            const part = partPanel(b, values[b.id], renderers[b.kind], { spaceId: report.space_id, on: "reply", view: view.view, panelId: `sent-${version}-${b.id}`, reload: () => void readSent(share, version) });
            return (
              <section key={b.id} data-kind={b.kind} style={{ "--lm-span": b.span } as CSSProperties} aria-label={b.title}>
                <h3 dir="auto">
                  {b.title} {had && !had.has(b.title) ? <em>{t(newer ? "sent.came" : "sent.went")}</em> : null}
                </h3>
                <div>{part.state === "empty" ? <p>{part.empty}</p> : part.state === "partial" ? <p>{part.partial}</p> : part.body}</div>
              </section>
            );
          })}
        </div>
      )}
      <p className="lm-sent__how">
        {t("sent.figures")} {dropped ? t("sent.dropped", { n: dropped }) : null}
      </p>
    </article>
  );
}

/** Who sent something, each with the reports of their projects. */
function People({ letters, is, now }: { letters: readonly Letter[]; is: Open; now: number }) {
  const people = useMemo(() => {
    const by = new Map<string, Letter[]>();
    for (const x of letters) by.set(x.from, [...(by.get(x.from) ?? []), x]);
    return [...by];
  }, [letters]);
  return (
    <nav className="lm-sent__people" aria-label={t("sent.people")}>
      {people.map(([name, theirs]) => (
        <section key={name}>
          <h3>
            <i aria-hidden="true">{letterOf(name)}</i> <bdi>{name}</bdi>
          </h3>
          {theirs.map((x) => (
            <button key={x.share} type="button" aria-current={x.share === is.share || undefined} data-fresh={x.fresh ? "" : undefined} onClick={() => openSent(x.share, x.newest.version, true)}>
              <b dir="auto">{x.project}</b>
              <span dir="auto">{x.newest.title}</span>
              <small>{[cameWord(x.newest.received, now), x.versions.length > 1 ? t("sent.count", { n: x.versions.length }) : ""].filter(Boolean).join(" · ")}</small>
            </button>
          ))}
        </section>
      ))}
    </nav>
  );
}
