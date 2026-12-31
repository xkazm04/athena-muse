// Reports people sent, as letters that hang into Home beside her (ADR 0221): one for each project, the newest version
// on it, and how many there were. A new one is sealed in amber until it is opened.

import { type CSSProperties, useMemo, useState } from "react";
import { t } from "../locale/t";
import { type Letter, lettersOf, openSent, useSent } from "./store";
import { cameWord, letterOf } from "./words";

/** So many hang there at once. */
const HANG = 3;

export function Letters({ now }: { now: number }) {
  const { items, seen } = useSent();
  const [from, setFrom] = useState(0);
  const letters = useMemo(() => lettersOf(items, seen), [items, seen]);
  if (!letters.length) return null;
  // fewer may be left than when it was turned
  const at = from < letters.length ? from : 0;
  const here = letters.slice(at, at + HANG);
  const others = letters.filter((x) => !here.includes(x));
  return (
    <ul className="lm-letters" aria-label={t("sent.all")}>
      {here.map((x, i) => (
        <One key={x.share} letter={x} now={now} n={i} />
      ))}
      {others.length ? (
        <li className="lm-letters__more" style={{ "--lm-letter": here.length } as CSSProperties} data-fresh={others.some((x) => x.fresh) ? "" : undefined}>
          <button type="button" onClick={() => setFrom(at + HANG < letters.length ? at + HANG : 0)}>
            {t("sent.more", { n: others.length })}
          </button>
        </li>
      ) : null}
    </ul>
  );
}

function One({ letter: { share, newest, from, project, versions, fresh }, now, n }: { letter: Letter; now: number; n: number }) {
  return (
    <li style={{ "--lm-letter": n } as CSSProperties} data-fresh={fresh ? "" : undefined}>
      <button type="button" onClick={() => openSent(share, newest.version)}>
        <span className="lm-letters__from">
          <i aria-hidden="true">{letterOf(from)}</i>
          <span>
            <b dir="auto">{from}</b>
            <time dateTime={newest.received}>{cameWord(newest.received, now)}</time>
          </span>
        </span>
        <strong dir="auto">{newest.title}</strong>
        <span className="lm-letters__of" dir="auto">
          {project}
        </span>
        <span className="lm-letters__foot">
          {fresh ? t("sent.new") : t("sent.read")}
          {versions.length > 1 ? ` · ${t("sent.version", { n: newest.version })}` : null}
        </span>
      </button>
    </li>
  );
}
