// The way in and the way out of a folder's onboarding: the form among the other ways to begin that points her at a
// folder (POST /adopt), the summary when nothing is left to ask, and the one signature, which says what
// runs, when, by whom and how contained. The questions between are the build-up's (journey/Stage.tsx).

import { useEffect, useState, type FormEvent } from "react";
import * as api from "../../lib/api";
import type { AccessSignature, BuildUp, BuildUpSigned, SignedPriority } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { reasonOf, useMain } from "../../main/store";
import { useAppEvents } from "../../ui";
import { refreshBuildUp } from "../journey/session";
import { signId } from "../journey/sign";
import { comma } from "../locale/format";
import { t, type MessageKey } from "../locale/t";
import type { SignItem } from "../shell/types";
import { openSheet } from "../shell/state";
import { ChooseFolder } from "./choose";
import "./openwork.css";

/** The folder field among the other ways to begin (interview/Others.tsx). The path is chosen, typed or pasted. */
export function AdoptStart({ full }: { full: boolean }) {
  const navigate = useMain((s) => s.navigate);
  const [path, setPath] = useState("");
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState("");
  const go = async (e: FormEvent) => {
    e.preventDefault();
    if (!path.trim() || busy || full) return;
    setBusy(true);
    setRefusal("");
    try {
      const made = await api.adoptFolder({ path: path.trim() });
      setPath("");
      navigate({ view: "buildup", id: made.buildup_id });
    } catch (err) {
      setRefusal(reasonOf(err, t("openwork.adopt.problem")));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="ow-adopt" onSubmit={(e) => void go(e)}>
      <label className="lm-pl-label" htmlFor="ow-folder">
        {t("openwork.adopt.label")}
      </label>
      <div className="ow-form">
        <input
          id="ow-folder"
          className="lm-pl-input"
          dir="ltr"
          value={path}
          maxLength={1000}
          autoComplete="off"
          spellCheck={false}
          disabled={busy || full}
          placeholder={t("openwork.adopt.placeholder")}
          onChange={(e) => setPath(e.target.value)}
        />
        <ChooseFolder ask={t("openwork.adopt.label")} disabled={busy || full} onPick={setPath} />
      </div>
      <button type="submit" className="lm-btn" disabled={busy || full || !path.trim()}>
        {busy ? t("openwork.adopt.going") : t("openwork.adopt.go")}
      </button>
      {full ? <p className="ow-warn">{t("openwork.adopt.full")}</p> : null}
      {refusal ? (
        <p className="ow-warn" role="alert" dir="auto">
          {refusal}
        </p>
      ) : null}
      <p className="ow-meta">
        {t("openwork.adopt.promise")} {t("openwork.adopt.sent")}
      </p>
    </form>
  );
}

export const chosen = (b: BuildUp, question: string): string[] => b.answers.find((a) => a.question === question)?.values ?? [];

/** The options chosen for a question, by their labels; "none" is no choice. */
export function labels(b: BuildUp, question: string): string[] {
  const q = b.plan?.questions.find((x) => x.id === question);
  return chosen(b, question)
    .filter((v) => v !== "none")
    .map((v) => q?.options.find((o) => o.value === v)?.label ?? v);
}

/** What the program that builds can reach, in her words: it runs as the person, unless a sandbox was picked. */
export const reachWords = (b: BuildUp): string => t(chosen(b, "containment").includes("sandbox") ? "openwork.sign.sandboxNote" : "openwork.say.reach");

/** Unsandboxed runs are on only by the person's own pick (the daemon holds the same rule). */
export const unsandboxedOn = (b: BuildUp): boolean => b.answers.some((a) => a.question === "consent" && a.source === "you" && a.values.includes("agree"));

/** Nothing left to ask: what the roadmap starts with, and the way to the signature. */
export function AdoptReady({ b, wide }: { b: BuildUp; wide: boolean }) {
  const features = labels(b, "features");
  const built = b.state === "signed";
  // the goals are drafted from the answers in the background: the project says when they are there
  useAppEvents((e) => {
    if (e.type === "space_changed" && e.space_id === b.adopts) void refreshBuildUp();
  }, !!b.drafting);
  return (
    <div className="jr-qcard jr-ready">
      <div className="jr-qhead">
        <div className="jr-qn">
          <span>{built ? t("openwork.ready.built") : t("openwork.ready.title")}</span>
        </div>
        <h3>{t("openwork.ready.priorities", { n: b.signature?.work?.length ?? features.length })}</h3>
        {built ? null : <p className="jr-why">{wide ? t("openwork.ready.changeAbove") : t("openwork.ready.change")}</p>}
      </div>
      {b.carry.length ? (
        <ul className="jr-carry" aria-label={t("journey.ready.carry")}>
          {b.carry.map((c) => (
            <li key={c.question} dir="auto">
              {c.line}
            </li>
          ))}
        </ul>
      ) : null}
      {built ? null : (
        <div className="jr-yn">
          <button type="button" className="jr-go" disabled={!b.signature} onClick={() => openSheet(signId(b))}>
            {b.signature ? t("openwork.ready.review") : b.drafting ? t("openwork.ready.drafting") : t("openwork.ready.preparing")}
          </button>
        </div>
      )}
    </div>
  );
}

/** One priority on the signature: its title, why, and each goal with what counts as done, one to a line. */
const workText = (p: SignedPriority) =>
  [
    p.title,
    ...(p.why ? [t("openwork.sign.why", { why: p.why })] : []),
    ...p.goals.flatMap((g) => [t("openwork.sign.goal", { title: g.title }), t("openwork.sign.doneWhen", { done: g.done_when })]),
  ].join("\n");

/** The goals on the signature, as a run is told them: the night host may start one unasked. */
export const workRows = (sig: AccessSignature) => (sig.work ?? []).map((p, i): [string, string] => [t("openwork.sign.priority", { n: i + 1 }), workText(p)]);

/** Where the goals came from, when an engine read the answers: drafted (`drafted` says from what), or by rule. */
export const goalsFrom = (b: BuildUp, drafted: MessageKey) =>
  b.simulated || !b.goals ? [] : [b.goals === "drafted" ? { text: t(drafted) } : { text: t("openwork.sign.goalsByRule"), warn: true }];

/** Signs the revision that was read; when it moved meanwhile nothing is made, and it is read again. */
export const signs = (b: BuildUp, rev: number, done: string, onSigned: (s: BuildUpSigned) => void, onStale: () => void) => async () => {
  try {
    onSigned(await api.signBuildUp(b.id, rev));
    return done;
  } catch (e) {
    if (e instanceof DaemonError && e.error === "review_stale") {
      onStale();
      throw new DaemonError(e.status, e.error, t("openwork.sign.stale"));
    }
    throw e;
  }
};

/** The signature of a folder's onboarding, as the trusted frame shows it. */
export function adoptItem(b: BuildUp, folder: string, onSigned: (s: BuildUpSigned) => void, onStale: () => void, project?: string): SignItem | null {
  const sig = b.signature;
  if (!sig || b.state === "signed") return null;
  // the commands whole, one to a line: what runs on their computer is never cut in what they sign
  const checks = sig.commands ?? labels(b, "checks");
  const setup = sig.setup ?? [];
  const sandbox = chosen(b, "containment").includes("sandbox");
  const full = !sandbox && unsandboxedOn(b);
  return {
    id: signId(b),
    title: t("openwork.sign.title"),
    meta: t("openwork.sign.meta"),
    fields: [
      [t("openwork.sign.project"), project ?? b.plan?.title ?? b.sentence],
      ...(folder ? ([[t("openwork.sign.folder"), folder]] as [string, string][]) : []),
      ...workRows(sig),
      ...(setup.length ? ([[t("openwork.sign.setup"), setup.join("\n")]] as [string, string][]) : []),
      [t("openwork.sign.checks"), checks.join("\n") || t("openwork.sign.noChecks")],
      [t("openwork.sign.night"), labels(b, "autonomy").join(comma())],
      [t("openwork.sign.agents"), labels(b, "agents").join(comma())],
      [t("openwork.sign.containment"), sandbox ? t("openwork.sign.sandbox") : t("openwork.sign.none")],
    ],
    checks: [
      { text: t("openwork.sign.nothingWritten") },
      { text: t("openwork.sign.noPush") },
      ...(setup.length ? [{ text: t("openwork.sign.freshCopy") }] : checks.length ? [{ text: t("openwork.sign.noSetup"), warn: true }] : []),
      ...(setup.length && sandbox ? [{ text: t("openwork.sign.sandboxSetup"), warn: true }] : []),
      { text: b.simulated ? t("openwork.sign.byRule") : t("openwork.sign.readBy") },
      ...goalsFrom(b, "openwork.sign.goalsDrafted"),
      sandbox ? { text: t("openwork.sign.sandboxNote"), warn: true } : { text: full ? t("openwork.sign.fullRights") : t("openwork.sign.notAgreed"), warn: true },
      ...sig.assumptions.map((a) => ({ text: t("journey.sign.assumed", { line: a.line }), warn: true })),
    ],
    action: t("openwork.sign.action"),
    simulated: b.simulated,
    onSign: signs(b, sig.rev, t("openwork.sign.done"), onSigned, onStale),
  };
}

/** The folder an onboarding reads, for its signature; "" until it is known. */
export function useFolder(spaceId: string | undefined): string {
  const [folder, setFolder] = useState("");
  useEffect(() => {
    if (!spaceId) return;
    let live = true;
    Promise.resolve()
      .then(() => api.roadmap(spaceId))
      .then(
        (plan) => live && setFolder(plan.folder ?? ""),
        () => live && setFolder(""),
      );
    return () => {
      live = false;
    };
  }, [spaceId]);
  return folder;
}
