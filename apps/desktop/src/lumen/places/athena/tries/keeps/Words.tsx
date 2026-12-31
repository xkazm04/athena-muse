// What she knows of the person, by what it is about (ADR 0228): the words that come back in it, as the index at the end of a
// book, each as large as there is much under it. Pressed, one leaves what has it, and the words that go with it stay
// bright: press another, and only what has both is left. A dozen facts or fewer need no index and are read as they are.

import { useMemo, useRef, useState } from "react";
import { CORE } from "../../../../../lib/contract";
import { t } from "../../../../locale/t";
import { useTyped } from "../../facts";
import { Teach, Waiting } from "../../kit";
import { Find, OfYou, SaidWith, Things } from "./acts";
import { sizeOf, subjectsOf } from "./model";
import { useBox, useEverything, useHolding } from "./read";

/** So much room a word has on the page, in px², with what is between it and the next. */
const WORD = 8200;

export function Words() {
  const all = useEverything("you");
  const [typed, words, setTyped] = useTyped();
  const everything = useMemo(() => all.data?.rows ?? [], [all.data]);
  const holding = useHolding(everything, words);
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [rest, setRest] = useState(false);
  const field = useRef<HTMLDivElement>(null);
  const { w, h } = useBox(field, { w: 760, h: 540 });
  const most = Math.max(12, Math.floor((w * h) / WORD));
  const subjects = useMemo(() => subjectsOf(everything, most), [everything, most]);
  const on = subjects.filter((s) => picked.includes(s.key));
  const covered = useMemo(() => new Set(subjects.flatMap((s) => [...s.ids])), [subjects]);
  const bare = holding.filter((f) => !covered.has(f.id));
  const shown = rest ? bare : holding.filter((f) => on.every((s) => s.ids.has(f.id)));
  const ids = new Set(shown.map((f) => f.id));
  const large = Math.max(...subjects.map((s) => s.ids.size), 2);
  const pick = (key: string) => (setRest(false), setPicked(picked.includes(key) ? picked.filter((k) => k !== key) : [...picked, key]));
  const few = !!all.data && !subjects.length;

  return (
    <div className="lm-keeps lm-keeps-words" data-few={few || undefined}>
      {few ? null : (
        <div className="lm-keeps-panel">
          <div ref={field} className="lm-keeps-field" role="group" aria-label={t("keeps.try.words")}>
            {subjects.map((s) => {
              const n = [...s.ids].filter((id) => ids.has(id)).length;
              return (
                <button key={s.key} type="button" data-size={sizeOf(s.ids.size, large)} data-name={s.name || undefined} data-gone={n ? undefined : ""} aria-pressed={picked.includes(s.key)} disabled={!n && !picked.includes(s.key)} onClick={() => pick(s.key)}>
                  <bdi>{s.word}</bdi>
                  <small>{n || null}</small>
                </button>
              );
            })}
            {bare.length ? (
              <button type="button" data-size={1} data-rest="" aria-pressed={rest} onClick={() => (setPicked([]), setRest(!rest))}>
                {t("keeps.rest", { n: bare.length })}
              </button>
            ) : null}
          </div>
        </div>
      )}
      <div className="lm-keeps-panel lm-keeps-side">
        <header>
          <Find typed={typed} onType={setTyped} label={t("athena.find")} space={CORE} />
          <span>{t("keeps.many", { n: shown.length })}</span>
          {on.length || rest ? (
            <button type="button" className="lm-ath-do" onClick={() => (setPicked([]), setRest(false))}>
              {t("keeps.everything")}
            </button>
          ) : null}
        </header>
        <div className="lm-keeps-scroll">
          <Waiting part={all} again={all.again} />
          {all.data && !shown.length ? (
            <p className="lm-ath-quiet" role="status">
              {t(words || on.length ? "athena.find.none" : "athena.you.none")}
            </p>
          ) : null}
          <Things key={picked.join() + words} facts={shown} label={t("athena.you")} />
          <SaidWith space={CORE} words={words} />
          {on.length || words ? null : <OfYou />}
        </div>
        <Teach />
      </div>
    </div>
  );
}
