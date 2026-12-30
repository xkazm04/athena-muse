// One exchange in the thread on Home: the person's words, then hers in the order they came, with what she did
// folded to a line, a card's own door, the one thing she offers to begin, and the lines she says first, each
// leading to its project. The same while the reply is written and once it is kept, so nothing on it moves.

import { memo, useState, type ReactNode } from "react";
import type { BeginPart, OpeningPart, SpaceSummary } from "../../lib/contract";
import { useMain } from "../../main/store";
import { Prose } from "../../ui/Prose";
import { said, titleOf } from "../locale/said";
import { t, wordsDir } from "../locale/t";
import { Named } from "../many/named";
import { stepOf } from "../places/steps";
import { day } from "../places/load";
import { Remembered } from "../places/Remembered";
import { Go, Hue, openProject, Refusal } from "../places/parts";
import { Icon } from "../shell/parts";
import { openSheet } from "../shell/state";
import { byPerson, runTurn } from "../shell/turn";
import { useThreadSpeaks } from "../shell/words";
import { TrialEnded } from "../trial/Ended";
import { endOf } from "../trial/words";
import { ReadControls } from "../voice/Mic";
import { About } from "./About";
import { useTalk, type TalkPart } from "./live";
import type { Said } from "./model";
import { begin, loadTalk, usePartner } from "./store";

const isStep = (p: TalkPart) => (p.kind === "tool" && !p.memory) || p.kind === "blocks" || p.kind === "unknown";

/** The parts with the steps that follow one another as one run. */
function runs(parts: readonly TalkPart[]): (TalkPart | TalkPart[])[] {
  const out: (TalkPart | TalkPart[])[] = [];
  for (const p of parts) {
    const last = out[out.length - 1];
    if (!isStep(p)) out.push(p);
    else if (Array.isArray(last)) last.push(p);
    else out.push([p]);
  }
  return out;
}

interface ExchangeProps {
  x: Said;
  /** The newest in the thread: what stopped can be asked again. */
  last: boolean;
  /** The first of its day: the day stands above it. */
  newDay: boolean;
}

/** What is kept is drawn once: only the exchange being written follows each word as it comes. */
const stands = (a: ExchangeProps, b: ExchangeProps): boolean =>
  !a.x.live && !b.x.live && a.x.reply === b.x.reply && a.x.asked === b.x.asked && a.x.moved === b.x.moved && a.last === b.last && a.newDay === b.newDay;

export const Exchange = memo(function Exchange({ x, last, newDay }: ExchangeProps) {
  const running = x.live?.running === true;
  const replyId = x.reply?.id ?? x.live?.turnId ?? null;
  const pieces = runs(x.parts);
  const spoke = x.parts.some((p) => p.kind === "text");
  return (
    <li className="lm-tk-x" data-first={x.asked === null ? "" : undefined} data-live={x.live ? "" : undefined}>
      {newDay ? <p className="lm-tk-day">{day(x.at)}</p> : null}
      {x.asked !== null ? (
        <p className="lm-tk-you">
          <span className="lm-announce">{x.app ? t("partner.app", { app: x.app }) : t("partner.you")}</span>
          {x.app ? <small dir="auto">{x.app}</small> : null}
          <span dir="auto">{x.asked}</span>
        </p>
      ) : null}
      <div className="lm-tk-her">
        <span className="lm-announce">{t("partner.her")}</span>
        {/* what it is about comes before her first words; with those and without it, she was not sure */}
        {x.asked !== null && x.app === undefined && (x.reply || x.focus || spoke) ? <About replyId={replyId} focus={x.focus} running={running} same={!x.moved} /> : null}
        {pieces.map((p, i) => (Array.isArray(p) ? <Steps key={i} steps={p} /> : <Piece key={i} part={p} replyId={replyId} writing={running && i === pieces.length - 1} running={running} />))}
        {running && !spoke ? <p className="lm-tk-note">{t("partner.writing")}</p> : null}
        <Ending x={x} last={last} />
      </div>
    </li>
  );
}, stands);

function Piece({ part, replyId, writing, running }: { part: TalkPart; replyId: string | null; writing: boolean; running: boolean }): ReactNode {
  switch (part.kind) {
    case "text":
      // her words read in their own direction, whatever language the window is in
      return part.text.trim() ? (
        <div dir="auto">
          <Named>
            <Prose text={part.text} live={writing} marks={part.marks} className="lm-tk-prose" />
          </Named>
        </div>
      ) : null;
    case "tool":
      return part.memory ? <Remembered memory={part.memory} /> : null; // other steps are drawn as runs
    case "card":
      return <CardLine id={part.id} />;
    case "begin":
      return replyId ? <Begin part={part} replyId={replyId} running={running} /> : null;
    case "opening":
      return <Opening part={part} />;
    case "nudge":
    case "handed":
      return <FirstLine line={said(part.line, part.line_code)} spaceId={part.space_id} />;
    default:
      return null; // steps are drawn as runs
  }
}

/** What she did, folded: the last step in words and how many more, all of them once it is opened. */
function Steps({ steps }: { steps: TalkPart[] }) {
  const [open, setOpen] = useState(false);
  // a step is never one of this conversation's own parts
  const words = steps.map((p) => (p.kind === "tool" || p.kind === "blocks" || p.kind === "unknown" ? stepOf(p, () => undefined) : ""));
  const now = words[words.length - 1]!;
  if (words.length === 1)
    return (
      <p className="lm-tk-did" dir={wordsDir(now)}>
        {now}
      </p>
    );
  return (
    <div className="lm-tk-did">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <i className="lm-chev" aria-hidden="true" />
        <span>{t("partner.did", { what: now, n: words.length - 1 })}</span>
      </button>
      {open ? (
        <ol>
          {words.map((w, i) => (
            <li key={i} dir={wordsDir(w)}>
              {w}
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

/** A card she filed in this reply: while it waits, the door to the frame where it is read and signed. */
function CardLine({ id }: { id: string }) {
  const card = useMain((s) => s.waiting.find((c) => c.id === id) ?? s.resolved.find((c) => c.id === id));
  const title = card ? titleOf(card) : "";
  if (card?.state !== "waiting")
    return (
      <p className="lm-tk-card" data-done="">
        {Icon.lock}
        <span>
          {title ? <b dir="auto">{title}</b> : null}
          <small>{card ? t(`partner.card.${card.state}`) : t("partner.card.gone")}</small>
        </span>
      </p>
    );
  return (
    <button type="button" className="lm-tk-card" onClick={() => openSheet(id)}>
      {Icon.lock}
      <span>
        <b dir="auto">{title}</b>
        <small>{t("partner.card.waiting")}</small>
      </span>
    </button>
  );
}

/** What she offers to begin. Nothing opens until it is pressed, and it is pressed once. */
function Begin({ part, replyId, running }: { part: BeginPart; replyId: string; running: boolean }) {
  const state = usePartner((s) => s.begun[replyId]);
  const refused = usePartner((s) => s.unbegun[replyId] ?? "");
  const still = running || state !== undefined;
  return (
    <div className="lm-tk-begin">
      <p dir="auto">{part.text}</p>
      <button type="button" className="lm-btn" data-primary="" aria-disabled={still || undefined} onClick={() => !still && void begin(replyId, part)}>
        {t(state === "begun" ? "partner.begin.done" : state === "starting" ? "partner.begin.starting" : part.what === "page" ? "partner.begin.page" : "partner.begin.project")}
      </button>
      <Refusal text={refused} />
    </div>
  );
}

const useProject = (id: string | undefined): SpaceSummary | undefined => useMain((s) => (id === undefined ? undefined : s.spaces.find((x) => x.id === id)));

/** One line she said first, about one project: the line, and the way there. */
function FirstLine({ line, spaceId }: { line: string; spaceId: string }) {
  const project = useProject(spaceId);
  return (
    <div className="lm-tk-first">
      {project ? <Hue hue={project.hue} /> : null}
      <p>
        <span dir={wordsDir(line)}>{line}</span>{" "}
        {project ? (
          <button type="button" className="lm-link" onClick={() => openProject(project)}>
            {t("partner.open", { name: project.name })}
          </button>
        ) : null}
      </p>
    </div>
  );
}

/** The day's opening: where the projects stand, each line the way to its own. */
function Opening({ part }: { part: OpeningPart }) {
  return (
    <section className="lm-tk-opening" aria-label={t("partner.opening")}>
      <small>{t("partner.opening")}</small>
      <ul>
        {part.lines.map((l, i) => (
          <OpeningLine key={i} line={said(l.line, l.line_code)} spaceId={l.space_id} />
        ))}
      </ul>
    </section>
  );
}

function OpeningLine({ line, spaceId }: { line: string; spaceId: string | undefined }) {
  const project = useProject(spaceId);
  return (
    <li>
      {project ? (
        <button type="button" title={t("partner.open", { name: project.name })} onClick={() => openProject(project)}>
          <Hue hue={project.hue} />
          <span dir={wordsDir(line)}>{line}</span>
        </button>
      ) : (
        <span dir={wordsDir(line)}>{line}</span>
      )}
    </li>
  );
}

/** What Settings can put right: no engine, no key, not signed in, or a model that is not there. */
const ENGINE = /^engines\.(no_key|not_installed|signed_out|codex_key|not_here|no_model)\b/;

/** How the reply ended, when it did not end well, and what can be done about it; and the controls of her
 *  voice while this is the reply it reads. */
function Ending({ x, last }: { x: Said; last: boolean }) {
  const { reply, live } = x;
  const speaks = useThreadSpeaks();
  // what this window heard of the turn is not in what the daemon keeps of it
  const mine = useTalk((s) => !!live || (!!reply && s.talk?.turnId === reply.id));
  const simulated = useTalk((s) => mine && s.talk?.simulated === true);
  const error = useTalk((s) => (mine ? s.talk?.error : undefined));
  const code = useTalk((s) => (mine ? s.talk?.code : undefined)) ?? reply?.stopped_code?.code;
  const why = live ? live.why : reply?.stopped ? said(reply.stopped, reply.stopped_code) : "";
  const byYou = live ? live.byYou : !!reply && byPerson(reply);
  const engine = error === "engine_unavailable" || ENGINE.test(reply?.stopped_code?.code ?? "");
  // the thread says it at its head already while the engine still cannot run
  const told = useMain((s) => !!s.engine?.blocked);
  const running = live?.running === true;
  const lost = live?.lost;
  const again = last && !running && !lost && x.asked !== null && x.app === undefined ? () => void runTurn(x.asked!) : undefined;
  // the free trial ended under it: only where it is the last thing said is there something to choose
  const end = again && why ? endOf(code) : null;
  if (!live && !reply) return <p className="lm-tk-note">{t("partner.unanswered")}</p>;
  return (
    <>
      {end ? (
        <TrialEnded end={end} again={again} />
      ) : why ? (
        <p className={byYou ? "lm-tk-note" : "lm-pl-refusal"} dir={wordsDir(why)}>
          {why}
        </p>
      ) : null}
      <div className="lm-tk-foot">
        {simulated ? <span className="lm-tag">{t("voice.simulated")}</span> : null}
        {mine && speaks ? <ReadControls /> : null}
        {lost ? (
          <button
            type="button"
            className="lm-btn"
            onClick={() => {
              lost();
              void loadTalk();
            }}
          >
            {t("ask.lost.retry")}
          </button>
        ) : null}
        {why && engine && !told && !end ? <Go to={{ view: "settings", item: "engine" }} label={t("partner.settings")} /> : null}
        {why && again && !end ? (
          <button type="button" className="lm-btn" onClick={again}>
            {t("partner.again")}
          </button>
        ) : null}
      </div>
    </>
  );
}
