// The line over a project's page while Athena writes it and goes through it: what is happening, how long it still takes,
// Stop, and at the end what the person should know, in a few plain sentences.

import { useState, type FC, type ReactNode } from "react";
import type { PageFinding, PageView } from "../../lib/contract";
import { andList } from "../locale/format";
import { refusal, said as inWords } from "../locale/said";
import { t, type MessageKey } from "../locale/t";
import { Folded, keep, kept, wasUnfolded } from "./Folded";
import { untried } from "./frame/checks/Checking";

export interface ProgressProps {
  view: PageView;
  /** What they said is being put in just now: the one Stop here ends that too. */
  filling?: boolean;
  /** A page of hers stands there: the line takes no room from it. It is one word in the corner, and unfolds under that. */
  over?: boolean;
  /** Something else has the corner just now. */
  waits?: boolean;
  /** Over a page there is no room in the corner for all its words: "Versions" stands in here while this does. */
  onVersions?: () => void;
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
const KNOW_MAX = 2, UNTRIED_MAX = 2;
/** So much of a wish stands in the line; the whole of it stands under Versions. */
const WISH_MAX = 90;

const short = (words: string) => (words.length > WISH_MAX ? `${words.slice(0, WISH_MAX).replace(/\s+\S*$/, "")}…` : words);

/** At most three sentences on one version: two of what was found, one of what nobody tried. */
export function toKnow(found: readonly PageFinding[]): string[] {
  const no = new Set(found.flatMap((f) => (f.ok === "no" ? [f.check] : [])));
  const left = untried(found);
  return [
    ...KNOW.filter(([, checks]) => checks.some((c) => no.has(c))).slice(0, KNOW_MAX).map(([name]) => t(`pages.know.${name}` as MessageKey)),
    ...(left.length ? [left.length > UNTRIED_MAX ? t("pages.know.untried.more", { what: andList(left.slice(0, UNTRIED_MAX)) }) : t("frame.checks.left", { what: andList(left) })] : []),
  ];
}

/** What a person can do with the page at the end of it, in one calm sentence: the rest stands under Versions. What may
 *  tell somebody a secret is said here, for they are about to send it. */
const atEnd = (found: readonly PageFinding[]): string =>
  t(found.some((f) => f.ok === "no" && (KNOW[0][1] as readonly string[]).includes(f.check)) ? "pages.making.use.leaves" : toKnow(found).length ? "pages.making.use" : "pages.making.tried");

/** The ends the person has read, here on this computer. */
const READ = "athena.pages.read";

const WORD = { none: "pages.making.word.work", ready: "pages.making.word.ready", done: "pages.making.word.news", failed: "pages.making.word.news", stopped: "pages.making.word.news" } as const satisfies Record<string, MessageKey>;

export const Progress: FC<ProgressProps> = ({ view, filling, over, waits, onVersions, onStop, onGo, onReady, onUndo }) => {
  const { run, version } = view;
  const [busy, setBusy] = useState(false), [why, setWhy] = useState(""), [read, setRead] = useState(() => kept(READ));
  const press = (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setWhy("");
    work().catch((e: unknown) => setWhy(refusal(e, t("frame.not_kept.other")))).finally(() => setBusy(false));
  };
  const button = (words: string, work: () => Promise<void>, main = false) => (
    <button type="button" className="lm-btn" data-primary={main ? "" : undefined} disabled={busy} onClick={() => press(work)}>{words}</button>
  );
  const idOf = (step: string) => `${run?.id} ${step} ${run?.ready ?? run?.line ?? 0}`;
  // an end that was told on another visit is no news any more: it stands under Versions
  const [old] = useState(() => !!over && run?.step === "done" && !run.ready && wasUnfolded(idOf("done")) ? idOf("done") : "");
  const line = (step: string, words: ReactNode, does: ReactNode) => {
    const says = (
      <div className="lm-making" data-step={step}>
        <p role="status">{words}</p>
        {why ? <p role="alert">{why}</p> : null}
        <span className="lm-making__does">{does}{over && onVersions ? <button type="button" className="lm-btn" onClick={onVersions}>{t("pages.versions.name")}</button> : null}</span>
      </div>
    );
    const now = run?.ready ? "ready" : step;
    return over ? <Folded id={idOf(now)} step={now} word={t(now in WORD ? WORD[now as keyof typeof WORD] : WORD.none)} waits={waits}>{says}</Folded> : says;
  };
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
    if (!version || version.by === "back" || read.includes(id) || old === idOf("done")) return null;
    // what they wished for says itself, and what she found on the way in the words they know it by
    const untrue = mine && run.absent?.length ? ` ${t("pages.making.absent", { what: andList(run.absent) })}` : "";
    const said = mine && version.asked ? <span dir="auto">{t("pages.making.wished", { what: short(version.asked) })}{untrue}</span> : [mine ? t("pages.making.changed") : "", mine && !toKnow(version.found).length ? "" : atEnd(version.found)].filter(Boolean).join(" ");
    return line("done", said, <>{mine ? button(t("frame.own.undo"), () => onUndo(mine)) : null}{close(id)}</>);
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
  ), <>{ready}{mended && !ready ? button(t("frame.own.undo"), () => onUndo(mended)) : null}{button(t(filling ? "pages.making.stop.fill" : "pages.making.stop"), onStop)}</>);

  function close(id: string) {
    const all = [...read, id];
    return <button type="button" className="lm-btn" onClick={() => (setRead(all), keep(READ, all))}>{t("pages.making.close")}</button>;
  }
};
