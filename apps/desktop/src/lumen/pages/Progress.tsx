// The line over a project's page while Athena writes it and goes through it: what is happening, how long it still takes,
// Stop, and at the end what the person should know, in a few plain sentences.

import { useState, type FC, type ReactNode } from "react";
import type { PageFinding, PageView } from "../../lib/contract";
import { andList } from "../locale/format";
import { refusal, said as inWords } from "../locale/said";
import { t, type MessageKey } from "../locale/t";
import { untried } from "./frame/checks/Checking";

export interface ProgressProps {
  view: PageView;
  onStop: () => Promise<void>;
  /** Goes on where it stopped, or begins. */
  onGo: () => Promise<void>;
  /** Shows the version that is ready, though something is open. */
  onReady: (n: number) => Promise<void>;
  /** Takes the mended page back. */
  onUndo: (line: number) => Promise<void>;
}

/** What still stands on a page at the end, in the order of what matters most to the person, by the checks that found it. */
const KNOW = [
  ["leaves", ["kept_from", "leaves"]],
  ["breaks", ["errors", "hangs", "walk", "unpressed", "idle", "later", "code_outside", "code_promise"]],
  ["numbers", ["figures", "lists", "bare", "beside", "minus", "typed_in", "raw", "bad", "code_answer", "code_typed", "code_counts"]],
  ["entries", ["typing", "double", "entries", "second", "several", "dead"]],
  ["looks", ["small", "cut", "broken", "lying", "pale", "wide", "nameless", "keys", "veiled", "focus", "cover", "dragging", "turned", "markup", "unmarked"]],
] as const;
const KNOW_MAX = 2, UNTRIED_MAX = 3;

/** At most three sentences: two of what was found, one of what nobody tried. */
export function toKnow(found: readonly PageFinding[]): string[] {
  const no = new Set(found.flatMap((f) => (f.ok === "no" ? [f.check] : [])));
  const left = untried(found);
  return [
    ...KNOW.filter(([, checks]) => checks.some((c) => no.has(c))).slice(0, KNOW_MAX).map(([name]) => t(`pages.know.${name}` as MessageKey)),
    ...(left.length ? [left.length > UNTRIED_MAX ? t("pages.know.untried.more", { what: andList(left.slice(0, UNTRIED_MAX)), n: left.length - UNTRIED_MAX }) : t("frame.checks.left", { what: andList(left) })] : []),
  ];
}

/** The ends the person has read, here on this computer. */
const READ = "athena.pages.read";
const readOnes = (): string[] => {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(READ) ?? "[]");
    return Array.isArray(all) ? all.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
};

export const Progress: FC<ProgressProps> = ({ view, onStop, onGo, onReady, onUndo }) => {
  const { run, version } = view;
  const [busy, setBusy] = useState(false), [why, setWhy] = useState(""), [read, setRead] = useState(readOnes);
  const press = (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setWhy("");
    work().catch((e: unknown) => setWhy(refusal(e, t("frame.not_kept.other")))).finally(() => setBusy(false));
  };
  const button = (words: string, work: () => Promise<void>, main = false) => (
    <button type="button" className="lm-btn" data-primary={main ? "" : undefined} disabled={busy} onClick={() => press(work)}>{words}</button>
  );
  const line = (step: string, words: ReactNode, does: ReactNode) => (
    <div className="lm-making" data-step={step}>
      <p role="status">{words}</p>
      {why ? <p role="alert">{why}</p> : null}
      <span className="lm-making__does">{does}</span>
    </div>
  );
  if (!run) return version ? null : line("none", t("pages.making.none"), button(t("pages.making.write"), onGo, true));

  const ready = run.ready ? button(t("pages.making.open"), () => onReady(run.ready!), true) : null;
  if (run.step === "failed" || run.step === "stopped") {
    const said = run.step === "stopped" ? t(version ? "pages.making.stopped.shown" : "pages.making.stopped") : `${inWords(view.reason ?? "", view.reason_code) ?? ""} ${t(version ? "pages.making.stays" : "pages.making.kept")}`;
    const id = `${run.id} ${run.step}`;
    if (version && read.includes(id)) return null;
    return line(run.step, <span dir="auto">{said}</span>, <>{ready}{button(t(run.step === "stopped" ? "pages.making.on" : "pages.making.again"), onGo, !ready)}{version ? close(id) : null}</>);
  }
  if (run.step === "done") {
    const mine = version && run.line && version.by !== "back" ? run.line : 0, id = `${run.id} ${run.line ?? 0}`;
    if (ready) return line("done", t(version ? "pages.making.better" : "pages.making.ready"), ready);
    if (!version || version.by === "back" || read.includes(id)) return null;
    const know = toKnow(version.found);
    return line("done", [t(mine ? "pages.making.changed" : know.length ? "pages.making.through" : "pages.making.tried"), ...know].join(" "), <>{mine ? button(t("frame.own.undo"), () => onUndo(mine)) : null}{close(id)}</>);
  }
  const mended = version && run.line && version.by !== "back" ? run.line : 0;
  const words = ready ? t(version ? "pages.making.better" : "pages.making.ready")
    : run.waits ? t(version ? "pages.making.waits.shown" : "pages.making.waits")
    : version ? t(run.step === "waiting" || run.step === "writing" ? "pages.making.anew" : mended ? "pages.making.changed.still" : "pages.making.shown")
    : t(`pages.making.${run.step === "trying" ? "trying" : run.step === "mending" ? "mending" : run.step === "waiting" ? "waiting" : "writing"}`);
  return line(run.step, (
    <>
      {words}
      {run.minutes && !ready ? <small>{t("pages.making.minutes", { n: run.minutes })}</small> : null}
      {run.simulated ? <small>{t("pages.making.simulated")}</small> : null}
    </>
  ), <>{ready}{mended && !ready ? button(t("frame.own.undo"), () => onUndo(mended)) : null}{button(t("pages.making.stop"), onStop)}</>);

  function close(id: string) {
    const all = [...read.slice(-40), id];
    return <button type="button" className="lm-btn" onClick={() => {
      setRead(all);
      try {
        localStorage.setItem(READ, JSON.stringify(all));
      } catch {
        // it is said once more the next time
      }
    }}>{t("pages.making.close")}</button>;
  }
};
