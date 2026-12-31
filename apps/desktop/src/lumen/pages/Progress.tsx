// While Athena writes a project's page and goes through it: what is happening, how long it still takes, Stop, and at the
// end what the person should know, in a few plain sentences. A line above the plain view; once a page of hers stands there
// it takes no room from it and is a notice (ADR 0227).

import { useState, type FC } from "react";
import type { PageFinding, PageRun, PageView } from "../../lib/contract";
import { andList } from "../locale/format";
import { refusal, said as inWords } from "../locale/said";
import { t, type MessageKey } from "../locale/t";
import { useNotice, type Notice } from "../notices/store";
import { keep, keepTold, kept, wasTold } from "../notices/told";
import { untried } from "./frame/checks/Checking";

export interface ProgressProps {
  view: PageView;
  /** What they said is being put in just now: the one Stop here ends that too. */
  filling?: boolean;
  /** A page of hers stands there: it is told as a notice. */
  over?: boolean;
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

/** One way on: its words, what it does, and whether it is the main one. */
type Way = { words: string; does: () => Promise<void>; main?: boolean };

export const Progress: FC<ProgressProps> = ({ view, filling, over, onStop, onGo, onReady, onUndo }) => {
  const { run, version } = view;
  const [busy, setBusy] = useState(false), [why, setWhy] = useState(""), [read, setRead] = useState(() => kept(READ));
  const press = (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setWhy("");
    work().catch((e: unknown) => setWhy(refusal(e, t("frame.not_kept.other")))).finally(() => setBusy(false));
  };
  const way = (words: string, does: () => Promise<void>, main = false): Way => ({ words, does, main });
  // an end that was told on another visit is no news any more: it stands under Versions
  const [old] = useState(() => !!over && run?.step === "done" && !run.ready && wasTold(aboutOf(run)) ? aboutOf(run) : "");
  /** `end`: once it is closed it does not come again. */
  const line = (step: string, words: string, ways: Way[], { under = [], end }: { under?: string[]; end?: string } = {}) => {
    if (over && run)
      return <Told space={view.space_id} about={aboutOf(run)} step={step} words={words} under={under} ways={ways} onEnd={end && step === "done" ? () => close(end) : undefined} onClose={end ? () => close(end) : undefined} />;
    return (
      <div className="lm-making" data-step={step}>
        <p role="status">
          <span dir="auto">{words}</span>
          {under.map((u) => <small key={u}>{u}</small>)}
        </p>
        {why ? <p role="alert">{why}</p> : null}
        <span className="lm-making__does">
          {ways.map((w) => <button key={w.words} type="button" className="lm-btn" data-primary={w.main ? "" : undefined} disabled={busy} onClick={() => press(w.does)}>{w.words}</button>)}
          {end ? <button type="button" className="lm-btn" onClick={() => close(end)}>{t("pages.making.close")}</button> : null}
        </span>
      </div>
    );
  };
  if (!run) return version ? null : line("none", t("pages.making.none"), [way(t("pages.making.write"), onGo, true)]);

  const ready = run.ready ? [way(t("pages.making.open"), () => onReady(run.ready!), true)] : [];
  if (run.step === "failed" || run.step === "stopped") {
    const said = run.step === "stopped" ? t(version ? "pages.making.stopped.shown" : "pages.making.stopped") : `${inWords(view.reason ?? "", view.reason_code) ?? ""} ${t(version ? "pages.making.stays" : "pages.making.kept")}`;
    const id = `${run.id} ${run.step}`;
    if (version && read.includes(id)) return null;
    return line(run.step, said, [...ready, way(t(run.step === "stopped" ? "pages.making.on" : "pages.making.again"), onGo, !ready.length)], version ? { end: id } : {});
  }
  if (run.step === "done") {
    const mine = version && run.line && version.by !== "back" ? run.line : 0, id = `${run.id} ${run.line ?? 0}`;
    if (ready.length) return line("done", t(version ? "pages.making.better" : "pages.making.ready"), ready);
    if (!version || version.by === "back" || read.includes(id) || old === aboutOf(run)) return null;
    // what they wished for says itself, and what she found on the way in the words they know it by
    const untrue = mine && run.absent?.length ? ` ${t("pages.making.absent", { what: andList(run.absent) })}` : "";
    const said = mine && version.asked ? `${t("pages.making.wished", { what: short(version.asked) })}${untrue}` : [mine ? t("pages.making.changed") : "", mine && !toKnow(version.found).length ? "" : atEnd(version.found)].filter(Boolean).join(" ");
    return line("done", said, mine ? [way(t("frame.own.undo"), () => onUndo(mine))] : [], { end: id });
  }
  const mended = version && run.line && version.by !== "back" ? run.line : 0;
  const words = ready.length ? t(version ? "pages.making.better" : "pages.making.ready")
    : run.waits ? t(version ? "pages.making.waits.shown" : "pages.making.waits")
    : version ? t(run.step === "waiting" || run.step === "writing" ? "pages.making.anew" : mended ? "pages.making.changed.still" : "pages.making.shown")
    : t(`pages.making.${run.step === "trying" ? "trying" : run.step === "mending" ? "mending" : run.step === "waiting" ? "waiting" : "writing"}`);
  const under = [...(run.minutes && !ready.length ? [t("pages.making.minutes", { n: run.minutes })] : []), ...(run.simulated ? [t("pages.making.simulated")] : [])];
  return line(run.step, words, [...ready, ...(mended && !ready.length ? [way(t("frame.own.undo"), () => onUndo(mended))] : []), way(t(filling ? "pages.making.stop.fill" : "pages.making.stop"), onStop)], { under });

  function close(id: string) {
    const all = [...read, id];
    setRead(all);
    keep(READ, all);
  }
};

/** What one telling is about: the work under way is one, however many steps it has. */
const aboutOf = (run: PageRun): string => `${run.id} ${run.ready ? "ready" : ["done", "failed", "stopped"].includes(run.step) ? run.step : "going"} ${run.ready ?? run.line ?? 0}`;

interface ToldProps {
  space: string;
  about: string;
  step: string;
  words: string;
  under: string[];
  ways: Way[];
  /** One of its ways was taken, and that is the end of it. */
  onEnd?: () => void;
  onClose?: () => void;
}

/** The same over a page of hers. What was told on another visit waits in the bar and comes over the page no more. */
const Told: FC<ToldProps> = ({ space, about, step, words, under, ways, onEnd, onClose }) => {
  const [known] = useState(() => wasTold(about) ? about : "");
  const acts = ways.slice(0, 2).map((w) => ({ label: () => w.words, run: w.does })) as Notice["acts"] | [];
  const ends = ["done", "failed", "stopped"].includes(step);
  useNotice({
    id: `page ${space}`,
    about,
    kind: ends ? "news" : "work",
    urgency: known === about ? "quiet" : "soon",
    words: () => words,
    ...(under.length ? { detail: () => under.join(" ") } : {}),
    ...(acts?.length ? { acts: acts as Notice["acts"] } : {}),
    whenTold: () => keepTold(about),
    whenGone: (why) => {
      if (why !== "withdrawn") keepTold(about);
      if (why === "dismissed") onClose?.();
      if (why === "acted") onEnd?.();
    },
  });
  return null;
};
