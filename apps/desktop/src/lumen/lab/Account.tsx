// What a point knows (facts.ts), as a small account: its figures, what its sum is worked out from and comes to, how that
// stands to its limit, and what is still missing in it. The same on a point's page and on its card on the map.

import type { ReactNode } from "react";
import type { Lab, LabPoint } from "../../lib/contract";
import { t } from "../locale/t";
import { figuresOf, sumOf } from "./facts";

export function Facts({ lab, point }: { lab: Lab; point: LabPoint }): ReactNode {
  const figures = figuresOf(point);
  const sum = sumOf(lab, point);
  if (!figures.length && !sum) return null;
  return (
    <dl className="lm-lab-facts">
      {figures.map((f) => (
        <div key={f.key}>
          <dt dir="auto">{f.key.charAt(0).toLocaleUpperCase() + f.key.slice(1)}</dt>
          <dd data-none={f.value === null ? "" : undefined}>{f.value === null ? t("lab.figure.unknown") : <b>{f.value}</b>}</dd>
        </div>
      ))}
      {sum ? (
        <>
          <div>
            <dt>{t("lab.sum.is")}</dt>
            <dd data-none={sum.comes === null ? "" : undefined}>
              {sum.comes === null ? t("lab.sum.none") : <b>{sum.comes}</b>}
              {sum.comes !== null && sum.missing.length ? <small>{t("lab.sum.part")}</small> : null}
            </dd>
          </div>
          {sum.limits.map((l) => (
            <div key={l.is}>
              <dt>{t(`lab.sum.${l.is}`)}</dt>
              <dd>
                {l.value ? <b>{l.value}</b> : null}
                {l.stands ? <b data-past={l.breaks ? "" : undefined}>{l.stands}</b> : null}
                {l.from ? <small>{l.from}</small> : null}
              </dd>
            </div>
          ))}
          {sum.missing.length ? (
            <div>
              <dt>{t("lab.sum.missing")}</dt>
              <dd>
                <ul role="list">
                  {sum.missing.map((m) => (
                    <li key={m} dir="auto">
                      {m}
                    </li>
                  ))}
                </ul>
              </dd>
            </div>
          ) : null}
          <div>
            <dt>{t("lab.sum.from")}</dt>
            <dd>
              <small>{sum.from}</small>
            </dd>
          </div>
        </>
      ) : null}
    </dl>
  );
}
