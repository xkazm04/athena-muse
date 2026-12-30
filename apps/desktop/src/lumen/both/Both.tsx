// "Also on your other computers", in a project's own settings (ADR 0206): each connected computer with how the project
// stands there, who does the nights and routines, and the earlier versions of what was changed on two computers at once.

import { useEffect, useRef, useState } from "react";
import * as api from "../../lib/api";
import type { BothCandidate, BothDevice, BothKept, BothView, SpaceSummary } from "../../lib/contract";
import { reasonOf } from "../../main/store";
import { said } from "../locale/said";
import { t, type MessageKey } from "../locale/t";
import { ago, stamp, useRead } from "../places/load";
import { Go, Refusal } from "../places/parts";
import { CopyButton } from "../settings/parts";
import { focusPanel } from "../shell/state";
import type { PanelDef } from "../shell/types";
import { hears, useBoth, useStay } from "./read";
import "./both.css";

const ID = "both";

/** Null while this version of the daemon does not know of it: nothing is offered then. */
export function useBothPanel(project: SpaceSummary): PanelDef | null {
  const { load, reload, put } = useBoth(project.id);
  if (load.state === "none") return null;
  const view = load.state === "ready" ? load.data : null;
  const kept = view?.kept ?? 0;
  return {
    id: ID,
    title: t("both.title"),
    span: 6,
    rows: 2,
    focusable: kept > 0,
    ...(load.state === "reading"
      ? { state: "loading", wait: t("both.reading") }
      : load.state === "problem"
        ? { state: "error", problem: load.reason, retry: reload }
        : { state: "ready" }),
    body: load.state === "ready" ? view ? <Computers view={view} put={put} reload={reload} /> : <Nobody /> : undefined,
    more: kept ? () => <Earlier space={project.id} n={kept} /> : undefined,
  };
}

function Nobody() {
  return (
    <div className="lm-pl-stack">
      <p className="lm-pl-line">{t("both.nobody")}</p>
      <div className="lm-pl-actions">
        <Go to={{ view: "settings", item: "devices" }} label={t("both.connect")} />
      </div>
    </div>
  );
}

function Computers({ view, put, reload }: { view: BothView; put: (view: BothView) => void; reload: () => void }) {
  const stay = useStay<HTMLDivElement>();
  const [busy, setBusy] = useState("");
  const [refused, setRefused] = useState<{ at: string; why: string } | null>(null);
  const [asks, setAsks] = useState(false);
  const [takes, setTakes] = useState(false);
  const [tookFrom, setTookFrom] = useState<string | null>(null);

  const act = async (at: string, doing: () => Promise<BothView>): Promise<boolean> => {
    setBusy(at);
    setRefused(null);
    try {
      put(await doing());
      return true;
    } catch (e) {
      setRefused({ at, why: reasonOf(e, t("both.refused")) });
      return false;
    } finally {
      setBusy("");
      reload();
    }
  };
  const why = (at: string) => <Refusal text={refused?.at === at ? refused.why : ""} />;

  const offer = (c: BothCandidate) =>
    view.reason ? null : c.reason ? (
      <small dir="auto">{said(c.reason, c.reason_code)}</small>
    ) : (
      <button type="button" className="lm-btn" disabled={!!busy} onClick={() => void act(c.device, () => api.offerBoth(view.space_id, c.device))}>
        {t("both.put", { name: c.name })}
      </button>
    );
  const others = view.others.filter((c) => !view.devices.some((d) => d.device === c.device));
  if (!view.on && !view.reason && !view.others.length && !view.devices.length) return <Nobody />;

  const there = view.charge !== undefined && view.charge !== view.here ? view.charge : null;
  const stateOf = (id: string | null) => view.devices.find((d) => d.device === id);
  // a computer that is away has not heard yet that this one took over
  const behind = stateOf(there ?? tookFrom);
  return (
    <div {...stay} className="lm-pl-stack bo-box">
      {view.on ? null : (
        <p className="lm-pl-line" dir={view.reason ? "auto" : undefined}>
          {view.reason ? said(view.reason, view.reason_code) : t("both.about")}
        </p>
      )}
      <ul className="lm-pl-list" aria-label={t("both.title")}>
        {view.devices.map((d) => {
          const again = view.others.find((c) => c.device === d.device);
          return (
            <li key={d.device} className="bo-row" data-named="">
              <span role="status">
                <b>
                  <bdi>{d.name}</bdi>
                </b>
                <Stands device={d} />
              </span>
              {again ? offer(again) : null}
              {why(d.device)}
            </li>
          );
        })}
        {view.reason
          ? null
          : others.map((c) => (
              <li key={c.device} className="bo-row" data-named={c.reason ? "" : undefined}>
                {c.reason ? (
                  <b>
                    <bdi>{c.name}</bdi>
                  </b>
                ) : null}
                {offer(c)}
                {why(c.device)}
              </li>
            ))}
      </ul>
      {view.on && view.charge !== undefined ? (
        <div className="lm-pl-stack bo-charge">
          <p className="lm-pl-line" role="status">
            {there ? t("both.charge", { name: view.charge_name ?? "" }) : t("both.charge.here")}
          </p>
          <p className="lm-pl-meta">{t("both.charge.own")}</p>
          {behind && !hears(behind.state) ? <p className="lm-pl-meta">{t("both.charge.away", { name: behind.name })}</p> : null}
          {there && !takes ? (
            <div className="lm-pl-actions">
              <button type="button" className="lm-btn" disabled={!!busy} onClick={() => setTakes(true)}>
                {t("both.charge.take")}
              </button>
            </div>
          ) : null}
          {there && takes ? (
            <div className="lm-pl-stack" role="group" aria-label={t("both.charge.ask")}>
              <p className="lm-pl-line">{t("both.charge.waits", { name: view.charge_name ?? "" })}</p>
              <div className="lm-pl-actions">
                <button
                  type="button"
                  className="lm-btn"
                  disabled={!!busy}
                  onClick={() =>
                    void act("charge", () => api.takeCharge(view.space_id)).then((ok) => {
                      if (!ok) return;
                      setTookFrom(there);
                      setTakes(false);
                    })
                  }
                >
                  {t("both.charge.take")}
                </button>
                <button type="button" className="lm-btn" onClick={() => setTakes(false)}>
                  {t("both.stop.cancel")}
                </button>
              </div>
            </div>
          ) : null}
          {why("charge")}
        </div>
      ) : null}
      {view.kept || (view.on && !asks) ? (
        <div className="lm-pl-actions">
          {view.kept ? (
            <button type="button" className="lm-link" onClick={() => focusPanel(ID)}>
              {t("both.kept", { n: view.kept })}
            </button>
          ) : null}
          {view.on && !asks ? (
            <button type="button" className="lm-link" onClick={() => setAsks(true)}>
              {t("both.stop")}
            </button>
          ) : null}
        </div>
      ) : null}
      {view.on && asks ? (
        <div className="lm-pl-stack" role="group" aria-label={t("both.stop.ask")}>
          <p className="lm-pl-line">{t("both.stop.says")}</p>
          <div className="lm-pl-actions">
            <button type="button" className="lm-btn" disabled={!!busy} onClick={() => void act("stop", () => api.stopBoth(view.space_id)).then((ok) => ok && setAsks(false))}>
              {t("both.stop")}
            </button>
            <button type="button" className="lm-btn" onClick={() => setAsks(false)}>
              {t("both.stop.cancel")}
            </button>
          </div>
          {why("stop")}
        </div>
      ) : null}
    </div>
  );
}

function Stands({ device: d }: { device: BothDevice }) {
  return (
    <>
      <small>{t(`both.is.${d.state}`)}</small>
      {/* while both have the same that moment is now, and moves without a word to the window */}
      {d.heard && d.state !== "in_step" ? <small title={stamp(d.heard)}>{t("both.heard", { when: ago(d.heard) })}</small> : null}
    </>
  );
}

const WHAT: Readonly<Record<string, MessageKey>> = {
  goal: "both.what.goal",
  priority: "both.what.priority",
  record: "both.what.record",
  memory: "both.what.memory",
  space: "both.what.space",
};

/** What gave way, to read and copy. */
function Earlier({ space, n }: { space: string; n: number }) {
  const [load, reload] = useRead<BothKept[]>(() => api.bothKept(space).then((r) => r.kept), space, t("both.kept.problem"));
  // one more was kept while the list is open
  const seen = useRef(n);
  useEffect(() => {
    if (seen.current === n) return;
    seen.current = n;
    reload();
  }, [n, reload]);
  if (load.state === "reading")
    return (
      <p className="lm-wait" role="status">
        {t("both.kept.reading")}
      </p>
    );
  if (load.state === "problem")
    return (
      <div className="lm-problem" role="alert">
        <p dir="auto">{load.reason}</p>
        <button type="button" className="lm-btn" onClick={reload}>
          {t("panel.retry")}
        </button>
      </div>
    );
  if (!load.data.length) return <p className="lm-pl-line">{t("both.kept.none")}</p>;
  return (
    <div className="lm-pl-stack">
      <p className="lm-lead">{t("both.kept.about")}</p>
      <ul className="lm-pl-list" aria-label={t("both.kept.title")}>
        {load.data.map((k) => (
          <li key={k.id} className="bo-kept">
            {k.title ? <b dir="auto">{k.title}</b> : null}
            <small>
              {t(WHAT[k.what] ?? "both.what.other")} · {t("both.kept.from", { name: k.device_name })} · {stamp(k.at)}
            </small>
            {k.text && k.text !== k.title ? <p dir="auto">{k.text}</p> : null}
            <CopyButton text={[...new Set([k.title, k.text])].filter(Boolean).join("\n")} label={t("both.kept.copy")} />
          </li>
        ))}
      </ul>
    </div>
  );
}
