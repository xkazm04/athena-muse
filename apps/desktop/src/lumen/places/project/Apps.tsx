// A project's apps by kind (ADR 0025): each with what the last look found and, for a program, its tools
// and its copies on paired computers (ADR 0026). One layer down: look again, the tools, remove (held),
// a paired computer's copy attached or detached, and the add form, kind first; an added app is looked at
// once and the screen says what was found. Changes arrive as `app` events.

import { useEffect, useState } from "react";
import * as api from "../../../lib/api";
import { APPS_MAX, type App, type AppKind, type AppRemote, type OfferedApp, type SpaceSummary } from "../../../lib/contract";
import type { PeerView } from "../../../lib/fleet";
import { reasonOf, useMain } from "../../../main/store";
import { t } from "../../locale/t";
import { drill } from "../../shell/state";
import type { PanelDef } from "../../shell/types";
import { ago } from "../load";
import { Hold, Refusal } from "../parts";
import { EMPTY_APP, KIND, KIND_ORDER, appBody, appReady, isProcess, statusOf, toolsOf, type AppForm } from "./appWords";

type Read = { at: "reading" } | { at: "ready"; apps: App[] } | { at: "problem"; reason: string };

/** A project's apps, read now and again on its `app` event; an older answer never lands over a newer one. */
function useApps(spaceId: string) {
  const [read, setRead] = useState<Read>({ at: "reading" });
  const [stale, setStale] = useState("");
  const [n, setN] = useState(0);
  const stamp = useMain((s) => (s.appsChanged.space === spaceId ? s.appsChanged.n : 0));
  useEffect(() => {
    let live = true;
    api.spaceApps(spaceId).then(
      (apps) => {
        if (!live) return;
        setRead({ at: "ready", apps: Array.isArray(apps) ? apps : [] });
        setStale("");
      },
      (e: unknown) => {
        if (!live) return;
        const reason = reasonOf(e, t("places.apps.problem"));
        setRead((r) => (r.at === "ready" ? r : { at: "problem", reason }));
        setStale(reason);
      },
    );
    return () => {
      live = false;
    };
  }, [spaceId, stamp, n]);
  const apps = read.at === "ready" ? read.apps : [];
  const put = (app: App) =>
    setRead((r) => {
      const list = r.at === "ready" ? r.apps : [];
      return { at: "ready", apps: list.some((a) => a.app_id === app.app_id) ? list.map((a) => (a.app_id === app.app_id ? app : a)) : [...list, app] };
    });
  const drop = (id: string) => setRead((r) => (r.at === "ready" ? { at: "ready", apps: r.apps.filter((a) => a.app_id !== id) } : r));
  return { read, apps, stale, put, drop, retry: () => setN((x) => x + 1) };
}

/** The paired computers (never a phone): the ones whose copy of an app may be attached. */
function usePairedPcs(wanted: boolean): PeerView[] {
  const [pcs, setPcs] = useState<PeerView[]>([]);
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    api.devices().then(
      (view) => {
        if (live) setPcs((view?.peers ?? []).filter((p) => p.kind === "pc"));
      },
      () => undefined, // no devices to offer: the control is simply not shown
    );
    return () => {
      live = false;
    };
  }, [wanted]);
  return pcs;
}

export function useAppsPanel(project: SpaceSummary): PanelDef {
  const loadSites = useMain((s) => s.loadSites);
  const { read, apps, stale, put, drop, retry } = useApps(project.id);
  const pcs = usePairedPcs(apps.some((a) => isProcess(a.kind)));
  // Wiring a page on this computer writes its site (ADR 0025).
  const touched = (app: App) => {
    if (app.kind === "local_page") void loadSites(project.id).catch(() => undefined);
  };
  const full = apps.length >= APPS_MAX;
  const open = (app: App) =>
    drill(
      app.label,
      <AppDetail
        spaceId={project.id}
        app={app}
        pcs={pcs}
        onChanged={put}
        onRemoved={() => {
          drop(app.app_id);
          touched(app);
        }}
      />,
      "apps",
    );

  return {
    id: "apps",
    title: t("places.apps"),
    sub: apps.length ? t("places.apps.n", { n: apps.length }) : undefined,
    span: 6,
    rows: 2,
    state: read.at === "reading" ? "loading" : read.at === "problem" ? "error" : apps.length ? (stale ? "partial" : "ready") : "empty",
    wait: t("places.apps.reading"),
    problem: read.at === "problem" ? read.reason : undefined,
    partial: stale,
    retry,
    empty: t("places.apps.none"),
    body: (
      <div className="lm-pl-stack">
        {apps.length ? (
          <div className="lm-rows">
            {apps.map((a) => {
              const st = statusOf(a.status);
              return (
                <button key={a.app_id} type="button" className="lm-row" data-ref={a.label} onClick={() => open(a)}>
                  <span>
                    <b dir="auto">{a.label}</b>
                    <small>{[t(KIND[a.kind].name), toolsOf(a), a.remotes.length ? t("places.apps.copies", { n: a.remotes.length }) : ""].filter(Boolean).join(" · ")}</small>
                  </span>
                  <span className="lm-pl-state" data-tone={st.tone}>
                    {st.words}
                  </span>
                </button>
              );
            })}
          </div>
        ) : null}
        <AddApp
          spaceId={project.id}
          full={full}
          onAdded={(app) => {
            put(app);
            touched(app);
          }}
        />
        {full ? <p className="lm-pl-meta">{t("places.apps.full", { n: APPS_MAX })}</p> : null}
      </div>
    ),
  };
}

function AppDetail({ spaceId, app: first, pcs, onChanged, onRemoved }: { spaceId: string; app: App; pcs: PeerView[]; onChanged: (a: App) => void; onRemoved: () => void }) {
  const [app, setApp] = useState(first);
  const [looking, setLooking] = useState(false);
  const [removed, setRemoved] = useState(false);
  const [refusal, setRefusal] = useState("");
  const st = statusOf(app.status);
  const changed = (a: App) => {
    setApp(a);
    onChanged(a);
  };

  const look = async () => {
    setLooking(true);
    setRefusal("");
    try {
      changed(await api.probeSpaceApp(spaceId, app.app_id));
    } catch (e) {
      setRefusal(reasonOf(e, t("places.apps.look.problem")));
    }
    setLooking(false);
  };
  const remove = async () => {
    setRefusal("");
    try {
      await api.removeSpaceApp(spaceId, app.app_id);
      setRemoved(true);
      onRemoved();
    } catch (e) {
      setRefusal(reasonOf(e, t("places.apps.remove.problem")));
    }
  };

  if (removed) return <p>{t("places.apps.removed", { name: app.label })}</p>;
  return (
    <div className="lm-pl-stack">
      <dl className="lm-fields">
        <div>
          <dt>{t("places.apps.f.kind")}</dt>
          <dd>{t(KIND[app.kind].name)}</dd>
        </div>
        <div>
          <dt>{t("places.apps.f.where")}</dt>
          <dd>{app.kind === "mcp_stdio" ? (app.argv ?? []).join(" ") : app.address}</dd>
        </div>
        <div>
          <dt>{t("places.apps.f.found")}</dt>
          <dd>
            {st.words}
            {app.checked_at ? ` · ${ago(app.checked_at)}` : ""}
            {app.reason ? <> · <bdi>{app.reason}</bdi></> : null}
          </dd>
        </div>
      </dl>
      {isProcess(app.kind) ? (
        app.tools.length ? (
          <ul className="lm-pl-list">
            {app.tools.map((tool) => (
              <li key={tool.name}>
                {tool.name}
                <small>
                  {tool.access === "gated" ? t("places.apps.asks") : t("places.apps.own")}
                  {tool.description ? ` · ${tool.description}` : ""}
                </small>
              </li>
            ))}
          </ul>
        ) : (
          <p>{t("places.apps.tools.none")}</p>
        )
      ) : null}
      {isProcess(app.kind) && (app.remotes.length || pcs.length) ? (
        <div className="lm-pl-stack">
          <b>{t("places.apps.copies.head")}</b>
          {app.remotes.map((r) => (
            <Remote key={r.peer_id} spaceId={spaceId} app={app} remote={r} onChanged={changed} />
          ))}
          {pcs
            .filter((pc) => !app.remotes.some((r) => r.peer_id === pc.peer_id))
            .map((pc) => (
              <Attach key={pc.peer_id} spaceId={spaceId} app={app} pc={pc} onChanged={changed} />
            ))}
        </div>
      ) : null}
      <div className="lm-pl-actions">
        <button type="button" className="lm-btn" disabled={looking} onClick={() => void look()}>
          {looking ? t("places.apps.looking") : t("places.apps.look")}
        </button>
        <Hold label={t("places.apps.remove", { name: app.label })} onDone={() => void remove()} />
      </div>
      <Refusal text={refusal} />
    </div>
  );
}

function Remote({ spaceId, app, remote, onChanged }: { spaceId: string; app: App; remote: AppRemote; onChanged: (a: App) => void }) {
  const [refusal, setRefusal] = useState("");
  const st = statusOf(remote.status);
  const detach = async () => {
    setRefusal("");
    try {
      const apps = await api.detachRemote(spaceId, app.app_id, remote.peer_id);
      onChanged((apps ?? []).find((a) => a.app_id === app.app_id) ?? { ...app, remotes: app.remotes.filter((r) => r.peer_id !== remote.peer_id) });
    } catch (e) {
      setRefusal(reasonOf(e, t("places.apps.detach.problem", { device: remote.device })));
    }
  };
  return (
    <div className="lm-pl-copy">
      <span>
        {t("places.apps.on", { device: remote.device })}
        <small>
          {st.words} · {t("places.apps.tools", { n: remote.tools.length })}
          {remote.reason ? <> · <bdi>{remote.reason}</bdi></> : null}
        </small>
      </span>
      <Hold label={t("places.apps.detach")} onDone={() => void detach()} />
      <Refusal text={refusal} />
    </div>
  );
}

type Offers = { at: "closed" } | { at: "asking" } | { at: "open"; offered: OfferedApp[] };

/** "Add <device>'s copy": ask that computer what it offers, and attach the one the person picks. */
function Attach({ spaceId, app, pc, onChanged }: { spaceId: string; app: App; pc: PeerView; onChanged: (a: App) => void }) {
  const [offers, setOffers] = useState<Offers>({ at: "closed" });
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState("");
  const ask = async () => {
    setRefusal("");
    setOffers({ at: "asking" });
    try {
      setOffers({ at: "open", offered: (await api.peerOffers(pc.peer_id)) ?? [] });
    } catch (e) {
      setRefusal(reasonOf(e, t("places.apps.offers.problem", { device: pc.name })));
      setOffers({ at: "closed" });
    }
  };
  const attach = async (offer: OfferedApp) => {
    setBusy(true);
    setRefusal("");
    try {
      onChanged(await api.attachRemote(spaceId, app.app_id, { peer_id: pc.peer_id, remote_app_id: offer.app_id }));
      setOffers({ at: "closed" });
    } catch (e) {
      setRefusal(reasonOf(e, t("places.apps.attach.problem", { device: pc.name })));
    }
    setBusy(false);
  };
  return (
    <div className="lm-pl-stack">
      {offers.at === "open" ? (
        offers.offered.length ? (
          <>
            <p>{t("places.apps.offers.which", { device: pc.name, name: app.label })}</p>
            <div className="lm-rows">
              {offers.offered.map((o) => (
                <button key={o.app_id} type="button" className="lm-row" disabled={busy} onClick={() => void attach(o)}>
                  <span>
                    <b>{o.label}</b>
                    <small>
                      {t(KIND[o.kind].name)} · {t("places.apps.tools", { n: o.tools.length })}
                    </small>
                  </span>
                  <span className="lm-pl-meta">{t("places.apps.offers.use")}</span>
                </button>
              ))}
            </div>
          </>
        ) : (
          <p>{t("places.apps.offers.none", { device: pc.name })}</p>
        )
      ) : (
        <div className="lm-pl-actions">
          <button type="button" className="lm-btn" disabled={offers.at === "asking"} onClick={() => void ask()}>
            {offers.at === "asking" ? t("places.apps.offers.asking", { device: pc.name }) : t("places.apps.offers.add", { device: pc.name })}
          </button>
        </div>
      )}
      <Refusal text={refusal} />
    </div>
  );
}

type Adding = { at: "closed" } | { at: "choosing" } | { at: "form"; kind: AppKind } | { at: "adding"; kind: AppKind };

/** Adding an app, kind first; on submit it is wired, then looked at once, and the screen says what was found. */
function AddApp({ spaceId, full, onAdded }: { spaceId: string; full: boolean; onAdded: (app: App) => void }) {
  const [phase, setPhase] = useState<Adding>({ at: "closed" });
  const [form, setForm] = useState<AppForm>(EMPTY_APP);
  const [refusal, setRefusal] = useState("");
  const [found, setFound] = useState<{ app: App; problem: string; looking: boolean } | null>(null);

  const reset = () => {
    setPhase({ at: "closed" });
    setForm(EMPTY_APP);
    setRefusal("");
  };
  const submit = async (kind: AppKind) => {
    setRefusal("");
    setPhase({ at: "adding", kind });
    let app: App;
    try {
      app = await api.addSpaceApp(spaceId, appBody(kind, form));
    } catch (e) {
      setRefusal(reasonOf(e, t("places.apps.add.problem")));
      setPhase({ at: "form", kind });
      return;
    }
    onAdded(app);
    reset();
    setFound({ app, problem: "", looking: true });
    try {
      const looked = await api.probeSpaceApp(spaceId, app.app_id);
      onAdded(looked);
      setFound({ app: looked, problem: "", looking: false });
    } catch (e) {
      setFound({ app, problem: reasonOf(e, t("places.apps.look.problem")), looking: false });
    }
  };

  if (found)
    return (
      <div className="lm-pl-found" role="status">
        <p>
          {found.looking
            ? t("places.apps.found.looking", { name: found.app.label })
            : found.problem
              ? t("places.apps.found.problem", { name: found.app.label, why: found.problem })
              : t("places.apps.found", { name: found.app.label, what: statusOf(found.app.status).words })}
        </p>
        {!found.looking ? (
          <button type="button" className="lm-link" onClick={() => setFound(null)}>
            {t("places.done")}
          </button>
        ) : null}
      </div>
    );

  if (phase.at === "closed")
    return (
      <div className="lm-pl-actions">
        <button type="button" className="lm-btn" disabled={full} onClick={() => setPhase({ at: "choosing" })}>
          {t("places.apps.add")}
        </button>
      </div>
    );

  if (phase.at === "choosing")
    return (
      <div className="lm-pl-stack" role="group" aria-label={t("places.apps.add.which")}>
        <p className="lm-pl-line">{t("places.apps.add.which")}</p>
        <div className="lm-rows">
          {KIND_ORDER.map((k) => (
            <button key={k} type="button" className="lm-row" onClick={() => setPhase({ at: "form", kind: k })}>
              <span>
                <b>{t(KIND[k].name)}</b>
                <small>{t(KIND[k].hint)}</small>
              </span>
            </button>
          ))}
        </div>
        <div className="lm-pl-actions">
          <button type="button" className="lm-btn" onClick={reset}>
            {t("places.cancel")}
          </button>
        </div>
      </div>
    );

  const kind = phase.kind;
  const busy = phase.at === "adding";
  const set = (patch: Partial<AppForm>) => setForm((f) => ({ ...f, ...patch }));
  return (
    <form
      className="lm-pl-form"
      aria-label={t(KIND[kind].name)}
      onSubmit={(e) => {
        e.preventDefault();
        if (appReady(kind, form) && !busy) void submit(kind);
      }}
    >
      <b>{t(KIND[kind].name)}</b>
      {kind === "mcp_stdio" ? (
        <label className="lm-pl-field">
          <span className="lm-pl-label">{t("places.apps.f.command")}</span>
          <textarea className="lm-pl-input" rows={2} value={form.command} disabled={busy} onChange={(e) => set({ command: e.target.value })} />
        </label>
      ) : (
        <label className="lm-pl-field">
          <span className="lm-pl-label">{t("places.apps.f.address")}</span>
          <input className="lm-pl-input" type="url" value={form.address} disabled={busy} onChange={(e) => set({ address: e.target.value })} />
        </label>
      )}
      {kind === "mcp_http" ? (
        <label className="lm-pl-field">
          <span className="lm-pl-label">{t("places.apps.f.key")}</span>
          <input className="lm-pl-input" type="password" autoComplete="off" value={form.key} disabled={busy} onChange={(e) => set({ key: e.target.value })} />
        </label>
      ) : null}
      {isProcess(kind) ? (
        <label className="lm-pl-field">
          <span className="lm-pl-label">{t("places.apps.f.name")}</span>
          <input className="lm-pl-input" value={form.label} disabled={busy} onChange={(e) => set({ label: e.target.value })} />
        </label>
      ) : null}
      <div className="lm-pl-actions">
        <button type="submit" className="lm-btn" data-primary="" disabled={busy || !appReady(kind, form)}>
          {busy ? t("places.apps.adding") : t("places.apps.add.do")}
        </button>
        <button type="button" className="lm-btn" disabled={busy} onClick={reset}>
          {t("places.cancel")}
        </button>
      </div>
      <Refusal text={refusal} />
    </form>
  );
}
