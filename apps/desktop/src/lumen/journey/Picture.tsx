// Athena's picture (DESIGN.md "Athena's picture"): at L0 one strip (how well she understands, the need in
// a sentence, five facets and what just changed); at L1, beside the blueprint opened whole, all of it:
// the need, what you get and when, what she does and what you decide, behind the scenes, your notes, and
// how she read your request, which you can correct.

import { useState } from "react";
import type { BudgetTermName, BuildUp, Profile, ProfileEvidence, QuestionOption } from "../../lib/contract";
import { comma } from "../locale/format";
import { t, type MessageKey } from "../locale/t";
import { answersOf, diffOf, questionsNow, understanding, type Shown } from "./rules";
import { readBuildUp, useSession } from "./session";

export type FacetKey = "get" | "done" | "does" | "decide" | "behind";

const FACETS: [FacetKey, MessageKey][] = [
  ["get", "journey.pic.get"],
  ["done", "journey.pic.done"],
  ["does", "journey.pic.does"],
  ["decide", "journey.pic.decide"],
  ["behind", "journey.pic.behind"],
];

/** What each facet lists: the picture's own lists, the plan's "done", and what you get from the blueprint. */
function facetItems(b: BuildUp, shown: Shown): Record<FacetKey, string[]> {
  const outs = shown.parts.filter((p) => p.role === "output" && p.pv !== "add");
  return {
    get: b.picture?.get.length ? b.picture.get : outs.map((p) => p.label),
    done: b.plan?.done ?? [],
    does: b.picture?.does ?? [],
    decide: b.picture?.decide ?? [],
    behind: b.picture?.behind ?? [],
  };
}

function Ring({ pct }: { pct: number }) {
  const c = 2 * Math.PI * 21;
  return (
    <div className="jr-ring" title={t("journey.pic.understandTitle", { n: pct })}>
      <svg viewBox="0 0 50 50" aria-hidden="true">
        <circle className="jr-ring__t" cx="25" cy="25" r="21" />
        <circle className="jr-ring__v" cx="25" cy="25" r="21" strokeDasharray={`${((c * pct) / 100).toFixed(1)} ${c.toFixed(1)}`} transform="rotate(-90 25 25)" />
      </svg>
      <b className="jr-num">
        {pct}
        <small>%</small>
      </b>
    </div>
  );
}

/** L0: what she understands, in one strip. A facet opens the full picture at its section. */
export function Understanding({ b, shown, onOpen, option }: { b: BuildUp; shown: Shown; onOpen: (at?: FacetKey) => void; option: QuestionOption | null }) {
  const pct = understanding(b);
  const items = facetItems(b, shown);
  const d = diffOf(shown);
  const addOut = d.add.filter((p) => p.role === "output").length;
  const delOut = d.del.filter((p) => p.role === "output").length;
  const need = b.picture?.need || b.plan?.request || b.sentence;
  return (
    <section className="jr-under" aria-label={t("journey.pic.under")} data-previewing={shown.preview ? "" : undefined}>
      <div className="jr-under__top">
        <Ring pct={pct} />
        <div className="jr-under__t">
          <small>{t("journey.pic.iUnderstand")}</small>
          <p className="jr-needl" title={need} dir="auto">
            {shown.preview && option?.says ? option.says : need}
          </p>
        </div>
      </div>
      <div className="jr-facets">
        {FACETS.map(([k, label]) => {
          const n = items[k].length;
          const ch = k === "get" && (addOut || delOut);
          return (
            <button key={k} type="button" className="jr-facet" data-ch={ch ? "" : undefined} title={`${t(label)}: ${items[k].join(" · ")}`} onClick={() => onOpen(k)}>
              <b className="jr-num">{n}</b>
              <span>{t(label)}</span>
              {ch ? (
                <i>
                  {addOut ? `+${addOut}` : ""}
                  {addOut && delOut ? " " : ""}
                  {delOut ? `−${delOut}` : ""}
                </i>
              ) : null}
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** L1: the whole picture, the column beside the blueprint opened whole. */
export function PictureColumn({ b, shown, option }: { b: BuildUp; shown: Shown; option: QuestionOption | null }) {
  const plan = b.plan;
  const pct = understanding(b);
  const items = facetItems(b, shown);
  const qs = plan ? questionsNow(plan, answersOf(b)) : [];
  const left = qs.filter((q) => !b.answers.some((a) => a.question === q.id)).length;
  const assumed = b.answers.filter((a) => a.source === "assumed").length;
  const d = diffOf(shown);
  const outs = [
    ...shown.parts
      .filter((p) => p.role === "output")
      .map((p) => ({ label: p.label, gate: !!p.gate || p.state === "needs_signature", st: p.pv === "add" ? "add" : p.pv === "del" ? "del" : "" })),
  ];
  const notes = b.answers.filter((a) => a.note);
  return (
    <div className="jr-picl">
      <h5>{t("journey.pic.title")}</h5>
      <div className="jr-meter">
        <div className="jr-meter__t">
          <b className="jr-num">{pct}%</b>
          <span>{t("journey.pic.understand")}</span>
        </div>
        <div className="jr-bar" aria-hidden="true">
          <i style={{ inlineSize: `${pct}%` }} />
        </div>
        <small>
          {left ? t("journey.pic.toGo", { n: left }) : t("journey.pic.nothingLeft")}
          {assumed ? ` · ${t("journey.pic.assumed", { n: assumed })}` : ""} · {t("journey.pic.fromSentence")}
        </small>
      </div>
      {shown.preview && option ? (
        <section className="jr-pic__pv" data-k="preview">
          <h6>{t("journey.pic.ifChosen", { name: option.short || option.label })}</h6>
          {option.says ? <p>{option.says}</p> : null}
          {d.add.length || d.del.length || d.chg.length ? (
            <ul className="jr-dl">
              {d.add.map((p) => (
                <li key={`a${p.id}`} data-st="add">
                  {t("journey.pic.adds", { name: p.label })}
                </li>
              ))}
              {d.del.map((p) => (
                <li key={`d${p.id}`} data-st="del">
                  {t("journey.pic.drops", { name: p.label })}
                </li>
              ))}
              {d.chg.map((p) => (
                <li key={`c${p.id}`} data-st="chg">
                  {t("journey.pic.changes", { name: p.label })}
                </li>
              ))}
            </ul>
          ) : (
            <p className="jr-muted">{t("journey.pic.noChange")}</p>
          )}
        </section>
      ) : null}
      <section data-k="need">
        <h6>{t("journey.pic.need")}</h6>
        <p className="jr-need" dir="auto">{b.picture?.need || plan?.request || b.sentence}</p>
      </section>
      <section data-k="get">
        <h6>{t("journey.pic.get")}</h6>
        <ul className="jr-dl">
          {outs.map((o) => (
            <li key={o.label} data-st={o.st || undefined}>
              <bdi>{o.label}</bdi>
              {o.gate ? ` · ${t("journey.pic.needsSignature")}` : ""}
            </li>
          ))}
        </ul>
        {b.picture?.when ? <p className="jr-when">{t("journey.pic.when", { when: b.picture.when })}</p> : null}
      </section>
      <section data-k="done">
        <h6>{t("journey.pic.done")}</h6>
        <ul className="jr-dl jr-done">
          {items.done.map((x) => (
            <li key={x}>
                <bdi>{x}</bdi>
              </li>
          ))}
        </ul>
      </section>
      <section className="jr-split">
        <div data-k="does">
          <h6>{t("journey.pic.does")}</h6>
          <ul className="jr-dl">
            {items.does.map((x) => (
              <li key={x}>
                <bdi>{x}</bdi>
              </li>
            ))}
          </ul>
        </div>
        <div data-k="decide">
          <h6>{t("journey.pic.decide")}</h6>
          <ul className="jr-dl">
            {items.decide.map((x) => (
              <li key={x}>
                <bdi>{x}</bdi>
              </li>
            ))}
          </ul>
        </div>
      </section>
      <section data-k="behind">
        <h6>{t("journey.pic.behind")}</h6>
        <ul className="jr-dl">
          {items.behind.map((x) => (
            <li key={x}>
                <bdi>{x}</bdi>
              </li>
          ))}
        </ul>
      </section>
      {notes.length ? (
        <section data-k="notes">
          <h6>{t("journey.pic.notes")}</h6>
          <ul className="jr-dl">
            {notes.map((a) => (
              <li key={a.question}>
                <b>{plan?.questions.find((q) => q.id === a.question)?.short ?? a.question} · </b>
                {a.note}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {plan ? <ProfileSection b={b} /> : null}
    </div>
  );
}

// ---------- how she read the request ----------

type Dim = "stakes" | "reversibility" | "unknowns" | "parties" | "sensitivity" | "recurrence" | "horizon" | "expertise";

const SCALES: Record<Dim, readonly (number | string)[]> = {
  stakes: [0, 1, 2, 3],
  reversibility: [0, 1, 2],
  unknowns: [0, 1, 2],
  parties: [0, 1, 2, 3],
  sensitivity: [0, 1, 2],
  recurrence: ["one_off", "recurring", "ongoing"],
  horizon: ["hours", "weeks", "months"],
  expertise: ["novice", "practitioner", "expert"],
};

const DIMS = Object.keys(SCALES) as Dim[];

const dimName = (d: Dim) => t(`journey.profile.${d}` as MessageKey);
const valueName = (d: Dim, v: number | string) => t(`journey.profile.${d}.${v}` as MessageKey);
const evidenceName = (e: ProfileEvidence) => t(`journey.profile.evidence.${e}` as MessageKey);
const termName = (n: BudgetTermName) => t(`journey.budget.${n}` as MessageKey);

/** "How I read your request": the profile, each dimension correctable, and the budget it gives. */
function ProfileSection({ b }: { b: BuildUp }) {
  const plan = b.plan!;
  const [open, setOpen] = useState<Dim | null>(null);
  const reading = useSession((s) => s.reading);
  const profile: Profile = plan.profile;
  // A correction re-plans: the profile goes to the daemon as read, her line says what changed.
  const correct = (d: Dim, v: number | string) => {
    setOpen(null);
    const text = t("journey.profile.correction", { dim: dimName(d), value: valueName(d, v) });
    void readBuildUp({ profile: { ...profile, [d]: v } as Profile }, text);
  };
  return (
    <section data-k="profile" className="jr-profile">
      <h6>{t("journey.profile.title")}</h6>
      <p className="jr-muted">{t("journey.profile.lead")}</p>
      <dl>
        {DIMS.map((d) => {
          const v = profile[d];
          return (
            <div key={d} className="jr-dim" data-open={open === d ? "" : undefined}>
              <dt>{dimName(d)}</dt>
              <dd>
                <span>{valueName(d, v)}</span>
                <button
                  type="button"
                  className="jr-mini"
                  disabled={reading}
                  aria-expanded={open === d}
                  aria-label={t("journey.profile.correctLabel", { dim: dimName(d) })}
                  onClick={() => setOpen(open === d ? null : d)}
                >
                  {t("journey.profile.correct")}
                </button>
              </dd>
              {open === d ? (
                <div className="jr-dim__opts" role="radiogroup" aria-label={dimName(d)}>
                  {SCALES[d].map((x) => (
                    <button key={String(x)} type="button" role="radio" aria-checked={x === v} disabled={x === v} onClick={() => correct(d, x)}>
                      {valueName(d, x)}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          );
        })}
        <div className="jr-dim">
          <dt>{t("journey.profile.evidence")}</dt>
          <dd>
            <span>{profile.evidence.map(evidenceName).join(comma())}</span>
          </dd>
        </div>
      </dl>
      <p className="jr-budget">
        <b>{t("journey.budget.ceiling", { n: plan.budget.ceiling })}</b>{" "}
        {plan.budget.terms.map((x) => `${termName(x.term)} ${x.value}`).join(" + ")}
        {plan.budget.raw !== plan.budget.ceiling ? ` = ${plan.budget.raw} · ${t("journey.budget.capped")}` : ""}
      </p>
      <p className="jr-muted">{t("journey.profile.intake", { intake: t(`journey.intake.${plan.intake}` as MessageKey), archetype: t(`journey.archetype.${plan.archetype}` as MessageKey) })}</p>
    </section>
  );
}
