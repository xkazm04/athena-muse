// The versions of the project's folder (ADR NEXT-vs): number, day, what each brought and by whom; Look and
// Go back; what the person changed by hand since; and the pieces they left out, to pick up again.

import { useState } from "react";
import * as api from "../../lib/api";
import type { OwnChange, Version, Versions, VersionsBody } from "../../lib/contract";
import { reasonOf } from "../../main/store";
import { comma } from "../locale/format";
import { said } from "../locale/said";
import { isolated, t } from "../locale/t";
import { ago, stamp } from "../places/load";
import { drill } from "../shell/state";
import { HowItWas, WhatChanged } from "./look";

/** The panel these stand in. */
export const VERSIONS = "versions";

const names = (files: readonly string[]) => files.map(isolated).join(comma());

/** What a version brought, in one sentence. */
export function broughtBy(v: Version): string {
  if (v.kind === "first") return t("openwork.versions.first");
  if (v.kind === "back") return v.back_to ? t("openwork.versions.back", { n: v.back_to }) : v.back_to_at ? t("openwork.versions.backDay", { day: stamp(v.back_to_at) }) : t("openwork.versions.backGone");
  if (v.kind === "kept") return v.more_files ? t("openwork.versions.keptMore", { files: names(v.files ?? []), n: v.more_files }) : t("openwork.versions.keptFiles", { files: names(v.files ?? []) });
  return v.title ?? "";
}

/** "version 12", or its day where versions have no number. */
export const nameOf = (v: Version): string => (v.n ? t("openwork.versions.n", { n: v.n }) : stamp(v.at));

export const ownWords = (own: OwnChange, newest: Version | undefined): string => {
  const files = names(own.files) + (own.n > own.files.length ? " …" : "");
  return newest?.n ? t("openwork.versions.ownN", { files, version: newest.n }) : t("openwork.versions.own", { files });
};

export function VersionList({ space, data, closed, onDone }: { space: string; data: Versions; closed: boolean; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [told, setTold] = useState<{ words: string; bad?: boolean } | null>(null);
  const act = (doing: () => Promise<string>) => {
    setBusy(true);
    setTold(null);
    doing()
      .then(
        (words) => setTold({ words }),
        (e: unknown) => setTold({ words: reasonOf(e, t("openwork.versions.problem")), bad: true }),
      )
      .finally(() => {
        setBusy(false);
        onDone();
      });
  };
  const change = (body: VersionsBody) =>
    act(async () => {
      const { told: answer } = await api.changeVersions(space, body);
      return answer ? said(answer.said, answer.said_code) : "";
    });
  const newest = data.versions[0];
  const off = busy || closed || data.apart !== undefined;
  return (
    <div className="ow-stack">
      {told?.words ? (
        <p className={told.bad ? "ow-warn" : "ow-line"} role={told.bad ? "alert" : "status"} dir="auto">
          {told.words}
        </p>
      ) : null}
      {data.apart === "state" ? (
        <div className="ow-offer">
          <p>{t("openwork.versions.apart")}</p>
          {closed ? null : (
            <button type="button" className="ow-mini" disabled={busy} onClick={() => change({ act: "show" })}>
              {t("openwork.versions.show")}
            </button>
          )}
        </div>
      ) : data.apart === "busy" ? (
        <p className="ow-warn">{t("openwork.versions.busy")}</p>
      ) : null}
      {data.own ? (
        <div className="ow-offer">
          <p dir="auto">{ownWords(data.own, newest)}</p>
          <span className="ow-acts">
            {closed ? null : (
              <button type="button" className="ow-mini" disabled={off} onClick={() => change({ act: "keep" })}>
                {t("openwork.versions.keep")}
              </button>
            )}
            <button type="button" className="ow-mini" onClick={() => drill(t("openwork.versions.changed"), <WhatChanged space={space} version="own" />, VERSIONS)}>
              {t("openwork.versions.see")}
            </button>
          </span>
        </div>
      ) : null}
      <ol className="ow-versions">
        {data.versions.map((v, i) => (
          <li key={v.id} data-kind={v.kind}>
            <b className="ow-versions__n" title={v.n ? t("openwork.versions.n", { n: v.n }) : undefined}>
              {v.n ?? ""}
            </b>
            <span className="ow-versions__what">
              <span dir="auto">{broughtBy(v)}</span>
              <small>
                {ago(v.at)} · {t(`openwork.versions.by.${v.by}`)}
                {i === 0 && data.apart !== "state" ? ` · ${t("openwork.versions.now")}` : ""}
              </small>
            </span>
            <span className="ow-acts">
              <button
                type="button"
                className="ow-mini"
                aria-label={t("openwork.versions.look.label", { name: nameOf(v) })}
                onClick={() =>
                  drill(
                    nameOf(v),
                    <div className="ow-stack">
                      <HowItWas space={space} version={v.id} />
                      <details className="ow-details">
                        <summary>{t("openwork.versions.changedIn", { name: nameOf(v) })}</summary>
                        <WhatChanged space={space} version={v.id} />
                      </details>
                    </div>,
                    VERSIONS,
                  )
                }
              >
                {t("openwork.versions.look")}
              </button>
              {i > 0 && !closed ? (
                <button type="button" className="ow-mini" disabled={off} aria-label={t("openwork.versions.goBack.label", { name: nameOf(v) })} onClick={() => change({ act: "back", to: v.id })}>
                  {t("openwork.versions.goBack")}
                </button>
              ) : null}
            </span>
          </li>
        ))}
      </ol>
      {data.more ? <p className="ow-meta">{t("openwork.versions.more")}</p> : null}
      {data.left_out.length ? (
        <>
          <h4>{t("openwork.versions.leftOut")}</h4>
          <ul className="ow-versions">
            {data.left_out.map((one) => (
              <li key={one.run}>
                <b className="ow-versions__n" />
                <span className="ow-versions__what">
                  <span dir="auto">{one.title}</span>
                  <small>{ago(one.at)}</small>
                </span>
                <span className="ow-acts">
                  {closed ? null : (
                    <button
                      type="button"
                      className="ow-mini"
                      disabled={busy}
                      aria-label={t("openwork.versions.pickUp.label", { name: one.title })}
                      onClick={() => act(() => api.runWay(one.run, "pick_up").then((a) => said(a.said, a.said_code)))}
                    >
                      {t("openwork.versions.pickUp")}
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {data.versions.length > 1 ? <p className="ow-meta">{t("openwork.versions.goBack.says")}</p> : null}
      {data.never_kept?.length ? <p className="ow-meta">{t("openwork.versions.neverKept", { files: names(data.never_kept) })}</p> : null}
    </div>
  );
}
