// What stands beside the question: what this will be, and what the last answer changed there, large enough to be read
// in passing. It is no small copy of the page. Everything they told is one press away, as a view of its own.

import type { Ref } from "react";
import type { BuildUp } from "../../lib/contract";
import { t } from "../locale/t";

/** So many things that changed are seen at one glance; the rest is counted. */
const SHOWN = 3;
/** The parts of the page that are named. */
const PARTS = 4;

interface Changed {
  key: string;
  name?: string;
  value: string;
}

/** What came with the last answer: the facts in it, or how it was settled. */
export function changedBy(b: BuildUp): Changed[] {
  const at = b.last?.question ?? "";
  const facts: Changed[] = (b.heard ?? []).filter((h) => h.question === at).map((h) => ({ key: `h:${h.what}`, name: h.what, value: h.value }));
  if (!at) return facts;
  const line = b.carry.find((c) => c.question === at)?.line;
  return facts.length || !line ? facts : [{ key: `a:${at}`, value: line }];
}

/** What the page will show, as many as can be read at once: what the last answer brought or changed is among them. */
export function shownOf(b: BuildUp): { id: string; label: string; fresh: boolean }[] {
  const all = b.blueprint.parts.filter((p) => p.role === "tile").map((p) => ({ id: p.id, label: p.label, fresh: !!b.last && [...b.last.added, ...b.last.changed].includes(p.id) }));
  const kept = new Set([...all.filter((p) => p.fresh), ...all.filter((p) => !p.fresh)].slice(0, PARTS));
  return all.filter((p) => kept.has(p));
}

/** `understood`: where the talk says what it took the last answer for. */
export function Beside({ b, onAll, understood }: { b: BuildUp; onAll: () => void; understood?: Ref<HTMLDivElement> }) {
  const changed = changedBy(b);
  const parts = shownOf(b);
  const told = (b.heard?.length ?? 0) + b.answers.length;
  return (
    <>
      <header>
        <small>{b.plan ? t("interview.beside.page") : t("interview.beside.said")}</small>
        <h1 dir="auto">{b.plan?.title ?? b.sentence}</h1>
      </header>
      {changed.length ? (
        <section className="lm-iv__changed" aria-live="polite" key={b.last?.question ?? "first"}>
          <h2>{t(b.last ? "interview.beside.changed" : "interview.beside.first")}</h2>
          <dl>
            {changed.slice(0, SHOWN).map((c) => (
              <div key={c.key}>
                {c.name ? <dt dir="auto">{c.name}</dt> : null}
                <dd dir="auto">{c.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}
      <div className="lm-iv__understood" ref={understood} />
      {parts.length ? (
        <section className="lm-iv__parts">
          <h2>{t("interview.beside.shows")}</h2>
          <ul>
            {parts.map((p) => (
              <li key={p.id} dir="auto" data-new={p.fresh ? "" : undefined}>
                {p.label}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {told ? (
        <button type="button" className="lm-iv__all" onClick={onAll}>
          {t("interview.beside.all")}
        </button>
      ) : null}
    </>
  );
}
