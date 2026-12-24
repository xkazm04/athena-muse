// The question kinds every phase shares: a choice, a matrix (provider by how you pay), and the trusted
// frame's signature. An option previews into the blueprint while it is hovered or focused; a locked one
// shows its rule and a planned one its reason, and picking either answers with that reason. A digit picks the
// option shown with it.

import { useEffect, type ReactNode } from "react";
import { stampOf } from "../locale/format";
import { t } from "../locale/t";
import { Icon } from "../shell/parts";
import { lm, useRun } from "./run";
import { Mark } from "./marks";
import type { KindProps, Matrix, Opt } from "./types";
import type { Json } from "./walk";
import type { SignItem } from "../shell/types";
import { useWalk } from "./walk";

export function OptButton({ o, n, on, rec, onPick, preview }: { o: Opt; n?: number; on: boolean; rec: boolean; onPick: () => void; preview: (v: Json | undefined) => void }) {
  const closed = !!(o.lock || o.later);
  return (
    <button
      type="button"
      className="lm-su-opt"
      data-on={on ? "" : undefined}
      data-sug={rec ? "" : undefined}
      data-locked={o.lock ? "" : undefined}
      data-later={o.later ? "" : undefined}
      data-opt=""
      aria-disabled={closed || undefined}
      aria-pressed={on}
      title={o.lock ?? o.later ?? (o.sub ? `${o.label} · ${o.sub}` : o.label)}
      onClick={() => (closed ? useRun.setState({ problem: (o.lock ?? o.later)! }) : onPick())}
      onMouseEnter={() => !closed && preview(o.v)}
      onMouseLeave={() => preview(undefined)}
      onFocus={() => !closed && preview(o.v)}
      onBlur={() => preview(undefined)}
    >
      {n !== undefined ? (
        <span className="lm-su-k" aria-hidden="true">
          {n + 1}
        </span>
      ) : null}
      {o.mark ? (
        <span className="lm-su-oi">
          <Mark id={o.mark} />
        </span>
      ) : null}
      <span className="lm-su-ot">
        <b>{o.label}</b>
        {o.sub ? <small>{o.sub}</small> : null}
        {o.later || o.lock || o.note ? <small className="lm-su-why">{o.later ?? o.lock ?? o.note}</small> : null}
      </span>
      {o.lock ? (
        <span className="lm-su-lk">{Icon.lock}</span>
      ) : o.later ? (
        <em className="lm-su-tag">{t("setup.tag.later")}</em>
      ) : o.tag ? (
        <em className="lm-su-tag">{o.tag}</em>
      ) : rec ? (
        <em className="lm-su-tag" data-sug="">
          {t("setup.tag.suggested")}
        </em>
      ) : null}
    </button>
  );
}

export function ChoiceKind({ s, cur, rec, pick, preview }: KindProps) {
  const opts = s.opts ?? [];
  return (
    <div className="lm-su-opts" data-cols={s.cols ? "" : undefined} data-n={opts.length}>
      {opts.map((o, i) => (
        <OptButton key={String(o.v)} o={o} n={i} on={cur === o.v} rec={rec === o.v} onPick={() => pick(o.v)} preview={preview} />
      ))}
    </div>
  );
}

export function MatrixKind({ s, cur, rec, pick, preview }: KindProps) {
  const m = s.matrix as Matrix;
  let n = 0;
  return (
    <div className="lm-su-mx" style={{ ["--lm-su-cols" as string]: m.cols.length }}>
      <span />
      {m.cols.map((c) => (
        <span key={c.id} className="lm-su-mxh">
          <b>{c.label}</b>
          {c.sub ? <small>{c.sub}</small> : null}
        </span>
      ))}
      {m.rows.map((r) => (
        <MatrixRow key={r.id} r={r}>
          {m.cols.map((c) => {
            const o = m.cells[`${r.id}:${c.id}`];
            if (!o) return <span key={c.id} />;
            const i = n++;
            return <OptButton key={c.id} o={o} n={i} on={cur === o.v} rec={rec === o.v} onPick={() => pick(o.v)} preview={preview} />;
          })}
        </MatrixRow>
      ))}
      {m.wide ? (
        <>
          <span className="lm-su-mxr" data-wide="">
            <span>
              <b>{m.wide.label}</b>
            </span>
          </span>
          <div className="lm-su-mxw" style={{ gridColumn: `span ${m.cols.length}` }}>
            <OptButton o={m.wide.opt} n={n} on={cur === m.wide.opt.v} rec={rec === m.wide.opt.v} onPick={() => pick(m.wide!.opt.v)} preview={preview} />
          </div>
        </>
      ) : null}
    </div>
  );
}

function MatrixRow({ r, children }: { r: Matrix["rows"][number]; children: ReactNode }) {
  return (
    <>
      <span className="lm-su-mxr">
        {r.mark ? <Mark id={r.mark} /> : null}
        <span>
          <b>{r.label}</b>
          {r.sub ? <small>{r.sub}</small> : null}
        </span>
      </span>
      {children}
    </>
  );
}

/** The trusted frame: anything that stores a credential or lets Athena write as the person waits for a signature. */
export function SignKind({ item, phase, cur, show = 4, button, already, pick }: { item: SignItem; phase: KindProps["phase"]; cur: Json | undefined; show?: number; button?: string; /** Why nothing is left to sign, when what would be signed is already so. */ already?: string; pick: (v: Json) => void }) {
  const signed = useWalk((s) => s.walk.signed[phase]);
  const done = cur !== undefined && (!!signed || !!already);
  useEffect(() => {
    if (done) return;
    lm().sign(item);
  }, [item, done]);
  if (done)
    return (
      <div className="lm-su-sign">
        <p className="lm-su-status" data-s="ok">
          {signed ? t("setup.sign.done", { at: stampOf(signed) }) : already}
        </p>
        <div className="lm-su-row">
          <button type="button" className="lm-su-btn" data-primary="" data-enter="" onClick={() => pick(cur)}>
            {t("setup.sign.keep")}
          </button>
          <span className="lm-su-hint">{t("setup.sign.again")}</span>
        </div>
      </div>
    );
  return (
    <div className="lm-su-sign">
      <dl className="lm-su-dl">
        {(item.fields ?? []).slice(0, show).map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <div className="lm-su-row">
        <button type="button" className="lm-su-btn" data-primary="" data-enter="" onClick={() => lm().openSheet(item.id)}>
          {Icon.lock}
          <span>{button ?? t("setup.sign.review")}</span>
        </button>
        <span className="lm-su-hint">{t("setup.sign.frame")}</span>
      </div>
    </div>
  );
}
