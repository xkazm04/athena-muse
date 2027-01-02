// Another computer of the person wants to have a project here too (ADR 0206): answered in its notice like a device that asks
// to be let in (settings/devices/Waiting.tsx) and by the same rules. It says which folder is meant here. How runs work there
// lies folded under it: those are commands, each is shown whole there, and nothing of it is taken over until the person ticks
// it (ADR 0233).

import { useEffect, useId, useState, type ReactNode } from "react";
import type { BothOffer, BothWay } from "../../lib/contract";
import { comma } from "../locale/format";
import { t } from "../locale/t";
import { MayRunRow } from "../openwork/mayrun";
import { Refusal } from "../places/parts";
import { isArmed } from "../settings/devices/store";
import { choose, declineOffer, folderOf, keyOf, lookAt, NEW, showOffer, takeOffer, useOffers, type Draft, type RefusedAt, type Where } from "./offers";
import { useStay } from "./read";
import "./both.css";

export const offerWords = (o: BothOffer): string => t("both.offer", { name: o.device_name, project: o.name });

export function OfferCard({ offer, now }: { offer: BothOffer; now: number }) {
  const key = keyOf(offer);
  const draft = useOffers((s) => s.drafts[key]) ?? NEW;
  const stay = useStay<HTMLDivElement>();
  const [more, setMore] = useState(false);
  const { look } = draft;
  const read = look?.state === "ready" ? look.data : null;
  const armed = isArmed(draft.seenAt, now);
  const refused = (at: RefusedAt) => <Refusal text={draft.refused?.at === at ? draft.refused.why : ""} />;

  useEffect(() => {
    if (read) showOffer(key);
  }, [read, key]);

  return (
    <div {...stay} className="lm-dv-card bo-box" data-armed={armed ? "" : undefined}>
      <p className="lm-dv-ask">{offerWords(offer)}</p>
      {offer.brief ? (
        <p className="lm-st-hint bo-brief" dir="auto">
          {offer.brief}
        </p>
      ) : null}
      {look?.state === "reading" ? (
        <p className="lm-st-hint" role="status">
          {t("both.offer.reading")}
        </p>
      ) : null}
      {look?.state === "problem" ? (
        <>
          <Refusal text={look.reason} />
          <button type="button" className="lm-link bo-start" onClick={() => void lookAt(offer)}>
            {t("panel.retry")}
          </button>
        </>
      ) : null}
      {read && (read.repo !== undefined || read.way) ? (
        <details className="bo-more" open={more || draft.refused?.at === "folder" || draft.refused?.at === "way"} onToggle={(e) => setMore(e.currentTarget.open)}>
          <summary>
            <b>{t("both.offer.more")}</b> <Meant draft={draft} way={!!read.way} />
          </summary>
          {read.repo !== undefined ? (
            <Folder found={read.found ?? []} draft={draft} set={(change) => choose(key, change)}>
              {refused("folder")}
            </Folder>
          ) : null}
          {read.way ? (
            <Way way={read.way} name={offer.device_name} same={draft.same} set={(same) => choose(key, { same })}>
              {refused("way")}
            </Way>
          ) : null}
        </details>
      ) : null}
      <div className="lm-st-acts">
        <button type="button" className="lm-btn lm-st-mini" data-primary="" disabled={!read || !armed || draft.busy || !folderOf(draft)} onClick={() => void takeOffer(offer)}>
          {t("both.offer.yes")}
        </button>
        <button type="button" className="lm-btn lm-st-mini" disabled={draft.busy} onClick={() => void declineOffer(offer)}>
          {t("both.offer.no")}
        </button>
        {read && !armed ? <span className="lm-st-hint">{t("both.offer.wait")}</span> : null}
        {read && draft.busy ? (
          <span className="lm-st-hint" role="status">
            {t("both.offer.taking")}
          </span>
        ) : null}
      </div>
      {refused("answer")}
      {read?.repo === undefined ? refused("folder") : null}
      {read && !read.way ? refused("way") : null}
    </div>
  );
}

/** What a yes means as it is chosen now, told while the choices are folded: the folder, and that commands were agreed to. */
function Meant({ draft, way }: { draft: Draft; way: boolean }) {
  const { where, typed } = draft;
  const path = where.is === "found" ? where.path : where.is === "typed" ? typed.trim() : "";
  return (
    <span>
      {path ? <bdi dir="ltr">{path}</bdi> : t("both.offer.folder.later")}
      {way ? ` · ${t(draft.same ? "both.offer.way.same" : "both.offer.way.not")}` : ""}
    </span>
  );
}

function Folder({ found, draft, set, children }: { found: string[]; draft: Draft; set: (change: Partial<Pick<Draft, "where" | "typed">>) => void; children: ReactNode }) {
  const name = useId();
  const pick = (where: Where, on: boolean, words: ReactNode) => (
    <label className="bo-pick">
      <input type="radio" name={name} checked={on} onChange={() => set({ where })} />
      {words}
    </label>
  );
  const { where } = draft;
  return (
    <fieldset className="bo-set">
      <legend>{t("both.offer.folder")}</legend>
      {found.length ? null : <p className="lm-st-hint">{t("both.offer.folder.none")}</p>}
      {found.map((path) => (
        <div key={path}>
          {pick(
            { is: "found", path },
            where.is === "found" && where.path === path,
            <bdi dir="ltr" className="bo-code">
              {path}
            </bdi>,
          )}
        </div>
      ))}
      {pick({ is: "typed" }, where.is === "typed", <span>{t("both.offer.folder.other")}</span>)}
      {where.is === "typed" ? (
        <input
          className="lm-st-input"
          dir="ltr"
          aria-label={t("both.offer.folder.path")}
          placeholder={t("both.offer.folder.path")}
          value={draft.typed}
          onChange={(e) => set({ typed: e.target.value })}
        />
      ) : null}
      {pick({ is: "later" }, where.is === "later", <span>{t("both.offer.folder.later")}</span>)}
      {children}
    </fieldset>
  );
}

function Way({ way, name, same, set, children }: { way: BothWay; name: string; same: boolean; set: (same: boolean) => void; children: ReactNode }) {
  const signs = useId();
  const commands = (title: string, list: string[]) =>
    list.length ? (
      <div>
        <h4>{title}</h4>
        <ol className="bo-commands" aria-label={title}>
          {list.map((c) => (
            <li key={c} dir="ltr" className="bo-code">
              {c}
            </li>
          ))}
        </ol>
      </div>
    ) : null;
  return (
    <fieldset className="bo-set">
      <legend>{t("both.offer.way", { name })}</legend>
      {commands(t("both.offer.way.setup"), way.setup)}
      {commands(t("both.offer.way.checks"), way.checks)}
      {way.may_run?.length ? (
        <div>
          <h4>{t("both.offer.way.may")}</h4>
          <ol className="bo-commands" aria-label={t("both.offer.way.may")}>
            {way.may_run.map((one) => (
              <li key={one.command}>
                <MayRunRow one={one} />
              </li>
            ))}
          </ol>
        </div>
      ) : null}
      {way.setup.length || way.checks.length || way.may_run?.length ? null : <p className="lm-st-hint">{t("both.offer.way.no")}</p>}
      <p className="lm-st-hint">
        {[
          `${t("openwork.how.night")}: ${t(`openwork.how.night.${way.autonomy}`)}`,
          `${t("openwork.how.containment")}: ${t(way.containment === "none" ? "openwork.how.none" : "openwork.how.sandbox")}`,
          `${t("openwork.how.agents")}: ${way.agents.length ? way.agents.map((a) => t(`openwork.agent.${a}`)).join(comma()) : t("openwork.how.agents.none")}`,
        ].join(" · ")}
      </p>
      <label className="bo-pick">
        <input type="checkbox" checked={same} aria-describedby={signs} onChange={(e) => set(e.target.checked)} />
        <span>{t("both.offer.way.same")}</span>
      </label>
      <p id={signs} className="lm-st-hint">
        {t("both.offer.way.signs")}
      </p>
      {way.containment === "none" ? <p className="lm-st-hint">{t("both.offer.way.bare")}</p> : null}
      {children}
    </fieldset>
  );
}
